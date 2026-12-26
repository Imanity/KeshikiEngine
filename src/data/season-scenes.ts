import { RAD } from '../core/math/vec3.ts';
import { type MapWindow, windowAxes } from '../core/terrain/mercator.ts';
import {
  addColors,
  countClear,
  emptySample,
  type SeasonSample,
} from '../core/terrain/season-colors.ts';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import { utmProjection } from '../core/terrain/utm.ts';
import { readRaster } from './geotiff.ts';
import { type Box, findScenes, type Scene } from './sentinel.ts';

/** 影像取这一级，每景只有几块 */
const SPACING_M = 160;
/** 在日期前后这么多天里找；看清的不足 SCARCE 时，多半是被雪盖住，再往前找到下雪之前 */
const AROUND_DAYS = 30;
const LOOK_BACK_DAYS = 120;
const SCARCE = 0.35;
/** 先取这么多天互相校验；看清的不足 ENOUGH 时逐日增加，只补还没看清的地方 */
const FIRST_DAYS = 2;
const MOST_DAYS = 5;
const ENOUGH = 0.7;
/** 一景能多盖住的部分不足这一比例时不下载，由四周的颜色补上 */
const WORTHWHILE = 0.15;
/** 彩色图约为分类图的 15 倍大：能多看清的部分不足这一比例时，只看分类图 */
const WORTH_COLORS = 0.05;
/** 云每多 1%，抵得上日期远这么多天 */
const DAYS_PER_CLOUD = 0.5;

/** 一幅窗口，与其中需要的格子 */
export interface Area {
  window: MapWindow;
  wanted: Uint8Array;
}

/** 某一天的颜色，samples 与各窗口对应 */
export interface DayColors {
  dayMs: number;
  samples: SeasonSample[];
}

/** 挑选影像时，每这么多个需要的格子看一个就够 */
const EVERY = 16;

/** 抽取的格子的中心，弧度 */
function* placesIn({ window, wanted }: Area) {
  const { latitudes, longitudes } = windowAxes(window);
  let count = 0;
  for (let i = 0; i < wanted.length; i++)
    if (wanted[i] && count++ % EVERY === 0)
      yield [latitudes[Math.floor(i / window.size)], longitudes[i % window.size]] as const;
}

const isWithin = ([west, south, east, north]: Box, [latitude, longitude]: readonly number[]) =>
  longitude >= west * RAD &&
  longitude <= east * RAD &&
  latitude >= south * RAD &&
  latitude <= north * RAD;

/** 一天的影像中，合起来盖住 places 的几景，每景至少多盖住 least 处：相邻两景重叠很多 */
function covering(scenes: Scene[], places: (readonly number[])[], least: number) {
  const chosen: Scene[] = [];
  for (let left = places; ; ) {
    const [best] = scenes
      .map((scene) => ({ scene, count: left.filter((at) => isWithin(scene.bbox, at)).length }))
      .sort((a, b) => b.count - a.count);
    if (!best || best.count === 0 || best.count < least) return chosen;
    chosen.push(best.scene);
    left = left.filter((at) => !isWithin(best.scene.bbox, at));
  }
}

/** 离所求的日期越近、云越少的越靠前 */
function rankDays(scenes: Scene[], dateMs: number) {
  const costOf = ([dayMs, sameDay]: [number, Scene[]]) =>
    Math.abs(dayMs - dateMs) / DAY_MS +
    (DAYS_PER_CLOUD * sameDay.reduce((sum, { cloudPercent }) => sum + cloudPercent, 0)) /
      sameDay.length;
  const days = Map.groupBy(scenes, ({ dayMs }) => dayMs);
  return [...days].sort((a, b) => costOf(a) - costOf(b));
}

/** 某一天 areas 中的颜色；all 为一共抽取了多少格，据此判断值不值得下载 */
async function sampleDay(
  [dayMs, scenes]: [dayMs: number, scenes: Scene[]],
  areas: Area[],
  all: number,
  dateMs: number,
): Promise<DayColors> {
  const samples = areas.map(() => emptySample(Math.abs(dayMs - dateMs) / DAY_MS));
  const places = areas.flatMap((area) => [...placesIn(area)]);
  await Promise.all(
    covering(scenes, places, WORTHWHILE * all).map(async ({ url, colorUrl, zone, south }) => {
      const project = utmProjection(zone, south);
      const projected = places.map((at) => project(...at));
      const kinds = await readRaster(url, SPACING_M, projected);
      if (!kinds || countClear(kinds, projected) < WORTH_COLORS * all) return;
      const colors = await readRaster(colorUrl, SPACING_M, projected);
      if (!colors) return;
      areas.forEach(({ window, wanted }, i) => {
        addColors(samples[i], window, wanted, { colors, kinds }, project);
      });
    }),
  );
  return { dayMs, samples };
}

/** 各天都没看清的格子 */
const unseenIn = (areas: Area[], days: DayColors[]): Area[] =>
  areas.map(({ window, wanted }, area) => ({
    window,
    wanted: wanted.map((value, i) =>
      days.some(({ samples }) => samples[area].pixels[4 * i + 3]) ? 0 : value,
    ),
  }));

const countWanted = (areas: Area[]) =>
  areas.reduce((sum, { wanted }) => sum + wanted.reduce((count, value) => count + value, 0), 0);

/** dateMs 前后各窗口中的颜色，可能一天也没有；areas 由近到远 */
export async function collectColors(
  areas: Area[],
  dateMs: number,
  onProgress: (fraction: number) => void,
) {
  const places = areas.flatMap((area) => [...placesIn(area)]);
  const [latitudes, longitudes] = [0, 1].map((axis) => places.map((at) => at[axis] / RAD));
  const box: Box = [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
  const wanted = countWanted(areas);
  const collected: DayColors[] = [];
  let unseen = areas;
  let seen = 0;
  for (const { from, to, enough } of [
    { from: -AROUND_DAYS, to: AROUND_DAYS, enough: ENOUGH },
    { from: -LOOK_BACK_DAYS, to: -AROUND_DAYS, enough: SCARCE },
  ]) {
    if (seen >= enough) break;
    const span = [from, to].map((days) => Math.min(Date.now(), dateMs + days * DAY_MS));
    const days = rankDays(await findScenes(box, span[0], span[1]), dateMs).slice(0, MOST_DAYS);
    while (days.length > 0 && seen < ENOUGH) {
      const batch = days.splice(0, seen === 0 ? FIRST_DAYS : 1);
      const added = await Promise.all(
        batch.map((day) => sampleDay(day, unseen, places.length, dateMs)),
      );
      collected.push(...added);
      unseen = unseenIn(unseen, added);
      seen = 1 - countWanted(unseen) / wanted;
      onProgress(Math.min(1, seen / ENOUGH));
    }
  }
  return collected;
}
