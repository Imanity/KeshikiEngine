import { fromHorizontal } from '../astro/horizontal.ts';
import { type Mat3, rotate } from '../math/mat3.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { beamThroughClouds } from '../photometry/clouds.ts';
import { STARLIGHT, skyLuminance } from '../photometry/sky-brightness.ts';
import type { SkyState } from '../photometry/sky-state.ts';
import { type Skyline, skylineAltitude } from '../terrain/skyline.ts';
import { type ActiveShower, activeShowers } from './showers.ts';

/** 每隔多久采样一次天空；其间视为不变 */
export const SAMPLE_MS = 20 * 60_000;
/** 太阳高于此高度时，看不到流星 */
const HIGHEST_SUN = Math.sin(-4 * RAD);

/** 天空分格：10° 高、30° 宽，各格内亮度视为相同 */
const [ROWS, SECTORS] = [9, 12];
const CELL = { height: Math.PI / 2 / ROWS, width: (2 * Math.PI) / SECTORS };
const CELL_CENTERS = Array.from({ length: ROWS * SECTORS }, (_, i) =>
  fromHorizontal(((i % SECTORS) + 0.5) * CELL.width, (Math.floor(i / SECTORS) + 0.5) * CELL.height),
);

/** 辐射点已升起的流星雨 */
export interface Stream extends ActiveShower {
  /** 辐射点在地平坐标系中的方向 */
  overhead: Vec3;
}

export interface NightSample {
  timeMs: number;
  celestial: Mat3;
  /** 天顶方向的消光，星等 */
  extinction: number;
  /** 各格天空的亮度，云缝中的，含星光，cd/m² */
  luminance: number[];
  /** 低、中、高云的云量 */
  cover: Vec3 | null;
  streams: Stream[];
}

/** 天还亮着，或没有辐射点升起时为 null */
function sampleAt(
  timeMs: number,
  active: ActiveShower[],
  { celestial, sky, atmosphere, bodies }: SkyState,
): NightSample | null {
  if (bodies.Sun.apparent[2] > HIGHEST_SUN) return null;
  const streams = active
    .map((active): Stream => ({ ...active, overhead: rotate(celestial, active.radiant) }))
    .filter(({ overhead }) => overhead[2] > 0);
  if (streams.length === 0) return null;
  const clear = { ...sky, clouds: null };
  return {
    timeMs,
    celestial,
    extinction: atmosphere.extinction[1],
    luminance: CELL_CENTERS.map((direction) => skyLuminance(direction, clear)[1] + STARLIGHT),
    cover: sky.clouds?.cover ?? null,
    streams,
  };
}

/** 一段时间内能看到流星的各个时刻的观测条件。 */
export function sampleNight(startMs: number, hours: number, skyAt: (timeMs: number) => SkyState) {
  const count = Math.round((hours * 3_600_000) / SAMPLE_MS);
  return Array.from({ length: count }, (_, i) => startMs + (i + 0.5) * SAMPLE_MS).flatMap(
    (timeMs) => {
      const active = activeShowers(timeMs);
      return (active.length > 0 && sampleAt(timeMs, active, skyAt(timeMs))) || [];
    },
  );
}

/** 该方向上天空的亮度，以及流星不被云遮住的机会 */
export function lookThrough({ luminance, cover }: NightSample, azimuth: number, altitude: number) {
  const row = Math.min(ROWS - 1, Math.floor(altitude / CELL.height));
  const sector = Math.floor(azimuth / CELL.width) % SECTORS;
  return {
    luminance: luminance[row * SECTORS + sector],
    passed: cover ? beamThroughClouds(cover, Math.sin(altitude)) : 1,
  };
}

/** 按方位划分的扇区，与分格一致；floor 为山脊的高度 */
export const sectors = (skyline: Skyline | null) =>
  Array.from({ length: SECTORS }, (_, i) => {
    const azimuth = (i + 0.5) * CELL.width;
    return { azimuth, floor: skyline ? skylineAltitude(skyline, azimuth) : 0 };
  });
