import { type Mat3, rotateInverse } from '../math/mat3.ts';
import { fromLonLat, type Vec3 } from '../math/vec3.ts';

/** J2000 赤道坐标系 → 银道坐标系；依巴谷星表第 1 卷 1.5.3 节，式 1.5.11 */
export const GALACTIC: Mat3 = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
];

export const fromGalactic = (longitude: number, latitude: number): Vec3 =>
  rotateInverse(GALACTIC, fromLonLat(longitude, latitude));
