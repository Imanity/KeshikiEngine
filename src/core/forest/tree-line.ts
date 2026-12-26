import { eastNorthOf, mercatorTrack } from '../terrain/geodesy.ts';
import { earthCurve, NEAREST_M, type Viewpoint } from '../terrain/skyline.ts';
import { TREE, TREE_STRIDE } from './planting.ts';
import { CONIFER, CROWNS, crownOf } from './tree-shape.ts';

/** 离眼睛不到这么远的树不画，也不算挡住：人不会站在树干里，米。与 shaders/tree.glsl 一致 */
export const ELBOW_ROOM_M = 3;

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
 * elevationAt 为墨卡托地图上某处（0–1）的海拔。
 */
export function treetopsOver(
  { site, trees }: Trees,
  viewpoint: Viewpoint,
  elevationAt: (x: number, y: number) => number,
  azimuthCount: number,
) {
  const { elevationM, eyeHeightM } = viewpoint;
  const tops = new Float32Array(azimuthCount).fill(-Math.PI / 2);
  const step = (2 * Math.PI) / azimuthCount;
  const curve = earthCurve(viewpoint);
  const [eyeEast, eyeNorth] = eastNorthOf(site)(viewpoint);
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const [east, north] = [trees[i + TREE.east] - eyeEast, trees[i + TREE.north] - eyeNorth];
    const away = Math.hypot(east, north);
    if (away < ELBOW_ROOM_M) continue;
    const azimuth = Math.atan2(east, north);
    // 画面中，脚边是连到 NEAREST_M 处的平坡，见 shaders/terrain.glsl
    const surveyed = Math.max(away, NEAREST_M);
    const rise = elevationAt(...mercatorTrack(viewpoint, azimuth)(surveyed)) - elevationM;
    const root = rise * (away / surveyed) - trees[i + TREE.sunkM] - curve * away * away;
    const [heightM, kind] = [trees[i + TREE.heightM], trees[i + TREE.kind]];
    const { base, radius } = CROWNS[crownOf(kind, trees[i + TREE.crowding])];
    const spread = radius * heightM * trees[i + TREE.width];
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
