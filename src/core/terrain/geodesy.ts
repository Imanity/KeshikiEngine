import { wrapAngle } from '../math/vec3.ts';

/** WGS-84 椭球 */
export const SEMI_MAJOR_M = 6_378_137;
export const FLATTENING = 1 / 298.257223563;
const E2 = FLATTENING * (2 - FLATTENING);

/** 某纬度处椭球的曲率半径，米：卯酉圈（东西向）与子午圈（南北向） */
export function curvatureRadii(latitude: number) {
  const w = Math.sqrt(1 - E2 * Math.sin(latitude) ** 2);
  return { primeVertical: SEMI_MAJOR_M / w, meridional: (SEMI_MAJOR_M * (1 - E2)) / w ** 3 };
}

interface Point {
  /** 弧度 */
  latitude: number;
  longitude: number;
}

/** 相距不远的两点间的距离，米 */
export function distanceBetween(a: Point, b: Point) {
  const middle = (a.latitude + b.latitude) / 2;
  const { primeVertical, meridional } = curvatureRadii(middle);
  return Math.hypot(
    wrapAngle(b.longitude - a.longitude) * Math.cos(middle) * primeVertical,
    (b.latitude - a.latitude) * meridional,
  );
}

/**
 * 从某点出发、沿固定方位前进的地面轨迹：距离 → [纬度, 经度]，弧度。
 * 取通过该点法线的竖直平面与椭球的交线，也就是相机画面中的一条竖线。
 */
export function groundTrack({ latitude, longitude }: Point, azimuth: number) {
  const [sinLat, cosLat] = [Math.sin(latitude), Math.cos(latitude)];
  const [sinAz, cosAz] = [Math.sin(azimuth), Math.cos(azimuth)];
  const { primeVertical, meridional } = curvatureRadii(latitude);
  // 欧拉公式：该方位上的曲率半径
  const radius = 1 / (cosAz ** 2 / meridional + sinAz ** 2 / primeVertical);

  return (distanceM: number): [latitude: number, longitude: number] => {
    const theta = distanceM / radius;
    const forward = radius * Math.sin(theta);
    const down = radius * (1 - Math.cos(theta));
    // 以出发点经度为 0 的地心坐标
    const x = (primeVertical - down) * cosLat - forward * cosAz * sinLat;
    const y = forward * sinAz;
    const z = (primeVertical * (1 - E2) - down) * sinLat + forward * cosAz * cosLat;
    // 地面点离椭球面极近，一次换算即足够精确
    return [Math.atan2(z, Math.hypot(x, y) * (1 - E2)), longitude + Math.atan2(y, x)];
  };
}

/** 某点相对机位的位置：在机位处的水平面上，以东、以北的米数。与 groundTrack 用同一椭球 */
export function eastNorthOf(from: Point) {
  const [sin0, cos0] = [Math.sin(from.latitude), Math.cos(from.latitude)];
  const { primeVertical: n0 } = curvatureRadii(from.latitude);
  return ({ latitude, longitude }: Point): [east: number, north: number] => {
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    const { primeVertical: n } = curvatureRadii(latitude);
    const turn = longitude - from.longitude;
    // 两点的地心坐标之差，投影到机位处的东、北方向；相近的大数已先行相减
    const outward = n * cos * Math.cos(turn) - n0 * cos0;
    const upward = (1 - E2) * (n * sin - n0 * sin0);
    return [n * cos * Math.sin(turn), upward * cos0 - outward * sin0];
  };
}
