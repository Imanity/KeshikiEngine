import type { Point } from '../core/photometry/pollution-atlas.ts';
import { type BridgeTower, unpackTowers } from '../core/roads/bridge-towers.ts';
import type { RoadsAround } from '../core/roads/build-bridges.ts';
import { LONGEST_MAIN_M } from '../core/roads/main-spans.ts';
import { distanceBetween, eastNorthOf, groundTrack } from '../core/terrain/geodesy.ts';
import { loadJson } from './assets.ts';
import { loadRoadLines } from './road-tiles.ts';

/** 画出多远以内的桥，米；更远处，一般的高架路只有一两个像素高 */
const NEAR_M = 2_000;
/** 桥塔在多远以内看得清：距离与塔高之比，以及上限，米 */
const TOWER_REACH = 100;
const FARTHEST_M = 12_000;
/** 塔高不明时假定的高度，米 */
const ASSUMED_M = 80;
/** 沿大桥每隔这么远取一处，以便找出所在的瓦片；两端各多取一段引桥，米 */
const STEP_M = 500;
const APPROACH_M = 1_000;

/** 两座桥塔之间及两端引桥沿途的各处 */
function along(from: BridgeTower, to: BridgeTower): Point[] {
  const azimuth = Math.atan2(...eastNorthOf(from)(to));
  const track = groundTrack(from, azimuth);
  const count = Math.ceil((distanceBetween(from, to) + 2 * APPROACH_M) / STEP_M);
  return Array.from({ length: count + 1 }, (_, i) => {
    const [latitude, longitude] = track(i * STEP_M - APPROACH_M);
    return { latitude, longitude };
  });
}

/** 四周的桥：近处的全部，与远处看得见的大桥。root 见 assets.ts */
export async function loadBridges(
  request: Point & { keepIn?: string },
  root: string,
): Promise<RoadsAround> {
  const all = unpackTowers(await loadJson<number[][]>('bridge-towers.json', root));
  const towers = all.filter((tower) => {
    const reachM = TOWER_REACH * (tower.heightM || ASSUMED_M);
    return distanceBetween(request, tower) < Math.min(FARTHEST_M, reachM) + LONGEST_MAIN_M;
  });
  const route = towers.flatMap((from, i) =>
    towers.slice(i + 1).flatMap((to) => {
      const nearestM = Math.min(distanceBetween(request, from), distanceBetween(request, to));
      const reachM = Math.min(FARTHEST_M, TOWER_REACH * (from.heightM || to.heightM || ASSUMED_M));
      return nearestM < reachM && distanceBetween(from, to) < LONGEST_MAIN_M ? along(from, to) : [];
    }),
  );
  return { ...(await loadRoadLines(request, NEAR_M, undefined, route)), towers };
}
