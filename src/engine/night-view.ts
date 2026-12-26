import { builtUpAt } from '../core/buildings/built-up.ts';
import { normalize, type Vec3 } from '../core/math/vec3.ts';
import { project, toViewSpace, type ViewFrame } from '../core/optics/projection.ts';
import { LIGHT_STRIDE } from '../core/roads/street-lamps.ts';
import { eastNorthOf } from '../core/terrain/geodesy.ts';
import { groundPointsAt, type Skyline } from '../core/terrain/skyline.ts';
import type { Buildings } from '../data/buildings.ts';
import type { Vantage } from './frame.ts';

/** 市区的地面占到画面的这一比例，或亮着灯的大桥横跨视场的这一比例，就算是在拍夜景 */
const DOMINANT_TOWN = 0.25;
const DOMINANT_BRIDGE = 0.4;
/** 逐盏看过于琐碎，主缆上的灯每隔几盏看一盏 */
const CABLE_LAMP_STEP = 8;

/** 市区的地面占画面的比例；ground 为画面中各处的地面，见 skyline.ts 的 groundIndexAt */
export function townShare(
  ground: (number | null)[],
  skyline: Skyline,
  vantage: Vantage,
  { site, builtUp }: Pick<Buildings, 'site' | 'builtUp'>,
) {
  const toSite = eastNorthOf(site);
  const town = ground.reduce<number>((sum, i) => {
    if (i === null) return sum;
    const points = groundPointsAt(skyline, vantage, i);
    const dense = points.map(([latitude, longitude]) => {
      const [x, y] = toSite({ latitude, longitude });
      return builtUpAt(builtUp, x, y);
    });
    return sum + dense.reduce((a, b) => a + b, 0) / points.length;
  }, 0);
  return town / ground.length;
}

/** 画面中亮着灯的主缆，左右跨过视场的几分之几；shift 为灯的坐标原点相对眼睛的位移 */
export function bridgeSpan(cables: Float32Array, shift: Vec3, view: ViewFrame) {
  const { k, halfExtent } = view;
  let [left, right] = [1, -1];
  for (let i = 0; i < cables.length; i += CABLE_LAMP_STEP * LIGHT_STRIDE) {
    const at = shift.map((value, axis) => value + cables[i + axis]) as Vec3;
    const plane = project(toViewSpace(normalize(at), view), k);
    if (!plane) continue;
    const [x, y] = plane.map((value, axis) => value / halfExtent[axis]);
    if (Math.max(Math.abs(x), Math.abs(y)) > 1) continue;
    [left, right] = [Math.min(left, x), Math.max(right, x)];
  }
  return Math.max(0, right - left) / 2;
}

/** 画面在多大程度上是以灯光为主的夜景，0–1 */
export const nightViewShare = (town: number, bridge: number) =>
  Math.min(1, Math.max(town / DOMINANT_TOWN, bridge / DOMINANT_BRIDGE));
