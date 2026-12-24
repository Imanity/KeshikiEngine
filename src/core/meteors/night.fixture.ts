import type { Site } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import type { CameraSetup } from '../optics/camera.ts';
import { buildSkyglow, fromSqm } from '../photometry/light-pollution.ts';
import { skyStateAt } from '../photometry/sky-state.ts';
import type { Weather } from '../weather/forecast.ts';
import { sampleNight } from './night.ts';

/** 供测试使用：一段时间内的观测条件 */
export function nightOf(
  startMs: number,
  hours: number,
  site: Site,
  { sqm = null, weather = null }: { sqm?: number | null; weather?: Weather | null } = {},
) {
  const skyglow = sqm === null ? null : buildSkyglow(() => fromSqm(sqm), site);
  return sampleNight(startMs, hours, (timeMs) => skyStateAt(timeMs, site, skyglow, weather));
}

export const siteAt = (latitudeDeg: number, longitudeDeg: number, elevationM: number): Site => ({
  latitude: latitudeDeg * RAD,
  longitude: longitudeDeg * RAD,
  elevationM,
});

export const fullFrame = (
  focalLengthMm: number,
  portrait = false,
  megapixels = 24,
): CameraSetup => ({
  sensor: { widthMm: 36, heightMm: 24, megapixels },
  focalLengthMm,
  portrait,
});
