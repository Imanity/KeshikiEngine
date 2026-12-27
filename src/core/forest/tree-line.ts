import { foregroundOver, type NearbyPatch } from '../terrain/foreground.ts';
import { eastNorthOf, mercatorTrack } from '../terrain/geodesy.ts';
import { earthCurve, NEAREST_M, type Viewpoint } from '../terrain/skyline.ts';
import { TREE, TREE_STRIDE } from './planting.ts';
import { CONIFER, CROWN_MARGIN, CROWNS, crownOf } from './tree-shape.ts';

/** 离树干至少这么远，米 */
const ELBOW_ROOM_M = 3;

/**
 * 树干或枝叶就在眼前。树的位置是示意，人不会站在树干里，也不会把头埋在枝叶中，
 * 因此这样的树不画，也不算挡住。away 为离树干多远，与 spread 同为米；
 * eye 为眼睛比树根高多少，以树高为 1。与 shaders/tree.glsl 一致
 */
const isInTheWay = (away: number, spread: number, eye: number, droop: number) =>
  away < ELBOW_ROOM_M || (away < CROWN_MARGIN * spread && eye > droop && eye < 1);

/** 一棵棵树，坐标以 site 为原点，每棵的数值见 planting.ts */
export interface Trees {
  site: { latitude: number; longitude: number };
  trees: Float32Array;
}

/** 树冠在离树干 aside 处有多高，以树高为 1；aside 以树冠的半径为 1 */
function outlineAt(kind: number, base: number, aside: number) {
  return kind === CONIFER
    ? 1 - (1 - base) * aside
    : base + (1 - base) * (0.5 + 0.5 * Math.sqrt(1 - aside * aside));
}

/**
 * 树梢在各方位上有多高，弧度；没有树处为 −90°。叶子落光的树也算挡住。
 * elevationAt 为墨卡托地图上某处（0–1）的海拔，patch 为眼前以实测高程铺过的一块。
 */
export function treetopsOver(
  { site, trees }: Trees,
  viewpoint: Viewpoint,
  elevationAt: (x: number, y: number) => number,
  azimuthCount: number,
  patch: NearbyPatch | null = null,
) {
  const { elevationM, eyeHeightM } = viewpoint;
  const tops = new Float32Array(azimuthCount).fill(-Math.PI / 2);
  const step = (2 * Math.PI) / azimuthCount;
  const curve = earthCurve(viewpoint);
  const foreground = foregroundOver(elevationAt, viewpoint, patch);
  const [eyeEast, eyeNorth] = eastNorthOf(site)(viewpoint);
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const [east, north] = [trees[i + TREE.east] - eyeEast, trees[i + TREE.north] - eyeNorth];
    const away = Math.hypot(east, north);
    const azimuth = Math.atan2(east, north);
    const ground =
      away < NEAREST_M
        ? foreground(east, north)
        : elevationAt(...mercatorTrack(viewpoint, azimuth)(away));
    const root = ground - elevationM - trees[i + TREE.sunkM] - curve * away * away;
    const [heightM, kind] = [trees[i + TREE.heightM], trees[i + TREE.kind]];
    const { base, radius, droop } = CROWNS[crownOf(kind, trees[i + TREE.crowding])];
    const spread = radius * heightM * trees[i + TREE.width];
    if (isInTheWay(away, spread, (eyeHeightM - root) / heightM, droop)) continue;
    const middle = azimuth / step;
    const half = Math.asin(Math.min(1, spread / away)) / step;
    for (let column = Math.ceil(middle - half); column <= middle + half; column++) {
      const aside = Math.min(1, (away * Math.sin(Math.abs(column - middle) * step)) / spread);
      const top = root - eyeHeightM + heightM * outlineAt(kind, base, aside);
      const altitude = Math.atan2(top, away);
      const at = ((column % azimuthCount) + azimuthCount) % azimuthCount;
      if (altitude > tops[at]) tops[at] = altitude;
    }
  }
  return tops;
}
