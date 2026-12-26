import { RAD } from '../core/math/vec3.ts';
import { type MapWindow, windowAxes } from '../core/terrain/mercator.ts';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import {
  addScene,
  alignSurvey,
  HIDDEN,
  type SnowSurvey,
  UNSEEN,
} from '../core/terrain/snow-survey.ts';
import { utmProjection } from '../core/terrain/utm.ts';
import { readRaster } from './geotiff.ts';
import { type Box, findScenes, type Scene } from './sentinel.ts';

/** 看清的部分达到这一比例便不再往前找 */
const ENOUGH = 0.9;
/** 最多使用多少个拍摄日，限制下载量 */
const MAX_DAYS = 8;
/** 影像能补上的部分不足这一比例时不下载 */
const WORTHWHILE = 0.01;

/** 图中某个经纬度范围内，还需要影像的格数 */
function countMissing({ size, ground }: SnowSurvey, wanted: Uint8Array, box: Box, axes: Axes) {
  const [west, south, east, north] = box.map((degrees) => degrees * RAD);
  let missing = 0;
  axes.latitudes.forEach((latitude, y) => {
    if (latitude < south || latitude > north) return;
    axes.longitudes.forEach((longitude, x) => {
      const i = y * size + x;
      if (longitude >= west && longitude <= east && wanted[i] && ground[i] === UNSEEN) missing++;
    });
  });
  return missing;
}

type Axes = ReturnType<typeof windowAxes>;
type Project = ReturnType<typeof utmProjection>;

/** 还需要影像的格子在影像投影中的位置 */
function* missingPlaces(
  { size, ground }: SnowSurvey,
  wanted: Uint8Array,
  { latitudes, longitudes }: Axes,
  project: Project,
) {
  for (let i = 0; i < ground.length; i++)
    if (wanted[i] && ground[i] === UNSEEN)
      yield project(latitudes[Math.floor(i / size)], longitudes[i % size]);
}

/** 由新到旧，同一天的归在一起 */
function byDay(scenes: Scene[]) {
  const days = new Map<number, Scene[]>();
  for (const scene of scenes) days.set(scene.dayMs, [...(days.get(scene.dayMs) ?? []), scene]);
  return days;
}

interface SurveyOptions {
  /** 附近已有的积雪图，在此基础上补齐 */
  former?: SnowSurvey;
  onProgress?(fraction: number): void;
}

/**
 * 拼出一幅积雪图：从 toMs 逐日往前，每格取最近一次看清时的状态。
 * wanted 标出需要的格子；影像的分辨率不粗于 spacingM。
 */
export async function surveySnow(
  window: MapWindow,
  wanted: Uint8Array,
  spacingM: number,
  [fromMs, toMs]: [fromMs: number, toMs: number],
  { former, onProgress }: SurveyOptions = {},
): Promise<SnowSurvey> {
  const { zoom, left, top, size } = window;
  const survey = {
    zoom,
    left,
    top,
    size,
    ...(former
      ? alignSurvey(former, window)
      : { ground: new Uint8Array(size * size), seenOn: new Uint16Array(size * size) }),
    fromMs: former?.fromMs ?? toMs,
    toMs: former?.toMs ?? fromMs,
  };
  const axes = windowAxes(window);
  const degrees = (values: Float64Array) => [values[0], values[size - 1]].map((v) => v / RAD);
  const [[west, east], [north, south]] = [degrees(axes.longitudes), degrees(axes.latitudes)];
  const needed = wanted.reduce((sum, value) => sum + value, 0);
  // 上次一直没看清的也算在内，不再重找
  let seen = wanted.reduce((sum, value, i) => sum + (survey.ground[i] === UNSEEN ? 0 : value), 0);
  const isEnough = () => {
    onProgress?.(Math.min(1, seen / (ENOUGH * needed || 1)));
    return seen >= ENOUGH * needed;
  };
  if (isEnough()) return survey;

  let days = 0;
  for (const [dayMs, scenes] of byDay(await findScenes([west, south, east, north], fromMs, toMs))) {
    const useful = scenes.filter(
      ({ bbox }) => countMissing(survey, wanted, bbox, axes) > WORTHWHILE * needed,
    );
    if (useful.length === 0) continue;
    const before = seen;
    const rasters = await Promise.all(
      useful.map(async ({ url, zone, south: isSouth }) => {
        const project = utmProjection(zone, isSouth);
        return {
          project,
          raster: await readRaster(url, spacingM, missingPlaces(survey, wanted, axes, project)),
        };
      }),
    );
    for (const { raster, project } of rasters)
      if (raster) seen += addScene(survey, wanted, raster, project, dayMs / DAY_MS);
    if (seen - before > WORTHWHILE * needed) {
      survey.fromMs = Math.min(survey.fromMs, dayMs);
      survey.toMs = Math.max(survey.toMs, dayMs);
    }
    if (isEnough() || ++days === MAX_DAYS) break;
  }
  survey.ground.forEach((state, i) => {
    if (wanted[i] && state === UNSEEN) survey.ground[i] = HIDDEN;
  });
  return survey;
}
