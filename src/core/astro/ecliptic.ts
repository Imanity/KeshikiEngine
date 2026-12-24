import type { Mat3 } from '../math/mat3.ts';

/** J2000 平黄赤交角 23°26′21.406″，IAU 2006 岁差模型 */
const OBLIQUITY = (84381.406 / 3600) * (Math.PI / 180);
const [cos, sin] = [Math.cos(OBLIQUITY), Math.sin(OBLIQUITY)];

/** J2000 赤道坐标系 → J2000 黄道坐标系 */
export const ECLIPTIC: Mat3 = [
  [1, 0, 0],
  [0, cos, sin],
  [0, -sin, cos],
];
