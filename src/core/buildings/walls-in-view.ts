import { fromHorizontal, toHorizontal } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import { project, toViewSpace, type ViewFrame, viewRadius } from '../optics/projection.ts';
import { groundDistanceAt, type Skyline } from '../terrain/skyline.ts';
import { columnAt, type Silhouette } from './silhouette.ts';

/** 画面中每列建筑由下至上取几处；每隔多宽取一列，至少取几列 */
const ROWS = 6;
const PATCH_WIDTH = 0.25 * RAD;
const LEAST_COLUMNS = 48;
/** 靠近画面边缘的这一段逐渐计入，转动视线时才不会忽明忽暗 */
const EDGE = 0.15;
/** 墙占满画面时各处合计的比例，因边缘的渐变而小于 1 */
export const FULL_SHARE = (1 - EDGE / 2) ** 2;

/** 画面中的一小片外墙 */
export interface WallPatch {
  azimuth: number;
  altitude: number;
  /** 上下跨过的角度 */
  span: number;
  /** 占画面的比例，靠近边缘处减小 */
  share: number;
}

/** 画面左右各跨过多少方位角；望向天顶时为半圈 */
function azimuthReach(altitude: number, radius: number) {
  if (Math.abs(altitude) + radius >= Math.PI / 2) return Math.PI;
  return Math.asin(Math.sin(radius) / Math.cos(altitude));
}

/** 画面中看得见的外墙，分成小片，供测光 */
export function wallsInView(
  view: ViewFrame,
  silhouette: Silhouette,
  skyline: Skyline,
): WallPatch[] {
  const { k, halfExtent } = view;
  const [middle, altitude] = toHorizontal(view.forward);
  const radius = viewRadius(view);
  const reach = azimuthReach(altitude, radius);
  const width = Math.min(PATCH_WIDTH, (2 * reach) / LEAST_COLUMNS);
  const patches: WallPatch[] = [];
  for (let azimuth = middle - reach + width / 2; azimuth < middle + reach; azimuth += width) {
    const column = columnAt(azimuth);
    const bottom = Math.max(silhouette.bottoms[column], altitude - radius);
    const span = (Math.min(silhouette.tops[column], altitude + radius) - bottom) / ROWS;
    if (span <= 0) continue;
    for (let row = 0; row < ROWS; row++) {
      const at = bottom + (row + 0.5) * span;
      // 被近处的山坡挡住
      if (groundDistanceAt(skyline, azimuth, at) < silhouette.distances[column]) continue;
      const seen = toViewSpace(fromHorizontal(azimuth, at), view);
      const plane = project(seen, k);
      if (!plane) continue;
      const [x, y] = plane.map((value, i) => (1 - Math.abs(value) / halfExtent[i]) / EDGE);
      const inside = Math.min(1, Math.max(0, x)) * Math.min(1, Math.max(0, y));
      if (inside === 0) continue;
      // 单位立体角在投影平面上所占的面积：径向与切向放大率之积
      const scale = (1 + k * seen[2]) / (k + seen[2]) ** 3;
      const share =
        (width * Math.cos(at) * span * scale * inside) / (4 * halfExtent[0] * halfExtent[1]);
      patches.push({ azimuth, altitude: at, span, share });
    }
  }
  return patches;
}
