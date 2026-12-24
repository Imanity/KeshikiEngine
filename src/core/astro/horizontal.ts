import { fromLonLat, toLonLat, type Vec3 } from '../math/vec3.ts';

/** 机位，WGS-84，经纬度为弧度。 */
export interface Site {
  latitude: number;
  longitude: number;
  /** 眼睛的海拔 */
  elevationM: number;
  /** 为 false 时不计大气折射，只供与几何位置对照 */
  refraction?: boolean;
}

/** 地平坐标系：x 向东，y 向北，z 向天顶。方位角从北向东为正。 */
export const fromHorizontal = (azimuth: number, altitude: number): Vec3 =>
  fromLonLat(Math.PI / 2 - azimuth, altitude);

export const toHorizontal = (v: Vec3): [azimuth: number, altitude: number] => {
  const [lon, lat] = toLonLat(v);
  return [(2.5 * Math.PI - lon) % (2 * Math.PI), lat];
};
