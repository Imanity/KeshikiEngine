import { toHorizontal } from '../astro/horizontal.ts';
import { angleBetween, dot, type Vec3 } from '../math/vec3.ts';
import type { CameraSetup } from '../optics/camera.ts';
import { ndcToDirection, type ViewFrame } from '../optics/projection.ts';
import type { CameraSettings } from '../photometry/exposure.ts';
import { illuminanceToMagnitude } from '../photometry/units.ts';
import { thresholdIlluminance } from '../photometry/vision.ts';
import { type Skyline, skylineAltitude } from '../terrain/skyline.ts';
import { cameraLimit } from './camera-limit.ts';
import {
  BELTS,
  beltAreas,
  dimming,
  fluxDensity,
  layerAt,
  REFERENCE_LIMIT,
  standardArea,
} from './flux.ts';
import { lookThrough, type NightSample, SAMPLE_MS, type Stream, sectors } from './night.ts';
import type { Shower } from './showers.ts';

export const eyeLimit = (luminance: number) =>
  illuminanceToMagnitude(thresholdIlluminance(luminance));

/** 正对辐射点的流星几乎不动；角速度不低于此值，弧度每秒 */
const SLOWEST = 0.02;

/** 流星划过天空的角速度，弧度每秒；离辐射点越近越慢 */
export const angularSpeed = ({ speed }: Shower, direction: Vec3, radiant: Vec3, distance: number) =>
  Math.max(SLOWEST, (speed * Math.sin(angleBetween(direction, radiant))) / distance);

/**
 * 一名观测者每小时看到的数量：ZHR·sin h·r^(lm − 6.5)，对各处不同的极限星等取平均，
 * 并扣除山与云遮住的部分。
 */
export function eyeRate(
  sample: NightSample,
  { shower, zhr, overhead }: Stream,
  skyline: Skyline | null,
) {
  const areas = beltAreas(shower, sample.extinction);
  const around = sectors(skyline);
  let total = 0;
  BELTS.forEach(({ altitude }, i) => {
    for (const { azimuth, floor } of around) {
      if (altitude < floor) continue;
      const { luminance, passed } = lookThrough(sample, azimuth, altitude);
      total +=
        (areas[i] / around.length) * passed * shower.r ** (eyeLimit(luminance) - REFERENCE_LIMIT);
    }
  });
  return (zhr * overhead[2] * total) / standardArea(shower);
}

/** 画面划分的格数，横与竖 */
const GRID = [12, 8];

/** 画面各处的方向及其立体角，不含地平线与山脊以下，以及鱼眼的像圈以外 */
export function skyCells(view: ViewFrame, skyline: Skyline | null) {
  const [columns, rows] = GRID;
  const { k, forward, halfExtent } = view;
  const planeArea = (4 * halfExtent[0] * halfExtent[1]) / (columns * rows);
  return Array.from({ length: columns * rows }, (_, i) => {
    const u = (((i % columns) + 0.5) / columns) * 2 - 1;
    const v = ((Math.floor(i / columns) + 0.5) / rows) * 2 - 1;
    const direction = ndcToDirection(u, v, view);
    const [azimuth, altitude] = toHorizontal(direction);
    const cosine = dot(direction, forward);
    // 由平面半径 r = sinθ / (k + cosθ) 求导，得面元对应的立体角 dΩ = dA·(k + cosθ)³ / (1 + k·cosθ)
    const solidAngle = (planeArea * (k + cosine) ** 3) / (1 + k * cosine);
    return { direction, azimuth, altitude, solidAngle, cosine, ...layerAt(direction[2]) };
  }).filter(
    ({ azimuth, altitude, cosine }) =>
      cosine >= 0 && altitude > (skyline ? skylineAltitude(skyline, azimuth) : 0),
  );
}

/** 一台相机持续拍摄，每小时记录到的数量。cells 为画面中的天空 */
export function cameraRate(
  sample: NightSample,
  { shower, zhr, overhead }: Stream,
  camera: CameraSetup,
  settings: CameraSettings,
  cells: ReturnType<typeof skyCells>,
) {
  let total = 0;
  for (const { direction, azimuth, altitude, solidAngle, distance, area } of cells) {
    const { luminance, passed } = lookThrough(sample, azimuth, altitude);
    const speed = angularSpeed(shower, direction, overhead, distance);
    const faintest =
      cameraLimit(camera, settings, luminance, speed) -
      dimming(direction[2], distance, sample.extinction);
    total += solidAngle * area * passed * shower.r ** (faintest - REFERENCE_LIMIT);
  }
  return fluxDensity(shower, zhr) * overhead[2] * total;
}

/** 某一时刻的流星率，颗每小时 */
export interface Rate {
  timeMs: number;
  perHour: number;
}

/** 各时刻所有流星雨之和 */
export const totalRates = (
  samples: NightSample[],
  rateOf: (sample: NightSample, stream: Stream) => number,
) =>
  samples.map(
    (sample): Rate => ({
      timeMs: sample.timeMs,
      perHour: sample.streams.reduce((sum, stream) => sum + rateOf(sample, stream), 0),
    }),
  );

const HOUR_MS = 3_600_000;

/** 整段时间的数量 */
export const countOf = (rates: Rate[]) =>
  rates.reduce((sum, { perHour }) => sum + perHour * (SAMPLE_MS / HOUR_MS), 0);

/** 其中一段时间内的数量；各采样代表其前后各半个间隔 */
export const countDuring = (rates: Rate[], from: number, to: number) =>
  rates.reduce((sum, { timeMs, perHour }) => {
    const [start, end] = [timeMs - SAMPLE_MS / 2, timeMs + SAMPLE_MS / 2];
    return sum + (perHour * Math.max(0, Math.min(to, end) - Math.max(from, start))) / HOUR_MS;
  }, 0);

/** 数量最多的时刻；没有流星时为 null */
export const busiest = (rates: Rate[]) =>
  rates.reduce<Rate | null>(
    (best, rate) => (rate.perHour > (best?.perHour ?? 0) ? rate : best),
    null,
  );
