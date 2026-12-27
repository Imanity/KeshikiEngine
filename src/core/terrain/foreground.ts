import { metersPerPixel, toMercator, worldSize } from './mercator.ts';
import { NEAREST_M, type Viewpoint } from './skyline.ts';

/** 以实测高程铺过的一块，墨卡托地图上的位置（0–1） */
export interface SurveyedPatch {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 同上，改为相对机位的西、南、东、北四边，米 */
export type NearbyPatch = [west: number, south: number, east: number, north: number];

/** 由平坡过渡到实测高程的宽度，米 */
export const PATCH_FADE_M = 20;

/** 墨卡托地图的边长在此处折合多少米；0 级整张地图宽 worldSize(0) 像素 */
const worldAt = (latitude: number) => metersPerPixel(latitude, 0) * worldSize(0);

/** 眼前 NEAREST_M 以内最近的一块；没有时为 null */
export function patchAround(
  patches: SurveyedPatch[] | undefined,
  { latitude, longitude }: Pick<Viewpoint, 'latitude' | 'longitude'>,
): NearbyPatch | null {
  const [x, y] = toMercator(latitude, longitude);
  const worldM = worldAt(latitude);
  let [found, closest]: [NearbyPatch | null, number] = [null, NEAREST_M];
  for (const { left, right, top, bottom } of patches ?? []) {
    const patch: NearbyPatch = [left - x, y - bottom, right - x, y - top];
    const [west, south, east, north] = patch.map((edge) => edge * worldM);
    const awayM = Math.hypot(Math.max(0, west, -east), Math.max(0, south, -north));
    if (awayM < closest) [found, closest] = [[west, south, east, north], awayM];
  }
  return found;
}

/**
 * 眼前 NEAREST_M 以内画出来的地面，海拔。全球高程分不清脚边的起伏，还可能混着楼高，
 * 因此当作从脚下连到 NEAREST_M 处的平坡；以实测高程铺过的一块照实画出，边缘渐变。
 * 与 shaders/terrain.glsl 的 groundHeight 一致。elevationAt 的坐标为墨卡托地图上的位置（0–1）。
 */
export function foregroundOver(
  elevationAt: (x: number, y: number) => number,
  { latitude, longitude, elevationM }: Pick<Viewpoint, 'latitude' | 'longitude' | 'elevationM'>,
  patch: NearbyPatch | null,
) {
  const [x, y] = toMercator(latitude, longitude);
  const worldM = worldAt(latitude);
  const terrainAt = (eastM: number, northM: number) =>
    elevationAt(x + eastM / worldM, y - northM / worldM);
  return (eastM: number, northM: number) => {
    const awayM = Math.max(1e-3, Math.hypot(eastM, northM));
    const stretch = NEAREST_M / awayM;
    const slope = (terrainAt(eastM * stretch, northM * stretch) - elevationM) / NEAREST_M;
    const plain = elevationM + slope * awayM;
    if (!patch) return plain;
    const [west, south, east, north] = patch;
    const insideM = Math.min(eastM - west, northM - south, east - eastM, north - northM);
    const t = Math.min(1, Math.max(0, insideM / PATCH_FADE_M));
    const share = t * t * (3 - 2 * t);
    return share > 0 ? plain + (terrainAt(eastM, northM) - plain) * share : plain;
  };
}
