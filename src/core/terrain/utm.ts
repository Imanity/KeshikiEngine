import { FLATTENING, SEMI_MAJOR_M } from './geodesy.ts';

const SCALE = 0.9996;
const FALSE_EASTING_M = 500_000;
const FALSE_NORTHING_M = 10_000_000;

/** 第三扁率 */
const N = FLATTENING / (2 - FLATTENING);
const ECCENTRICITY = Math.sqrt(FLATTENING * (2 - FLATTENING));
/** 子午线弧长与对应圆弧之比，乘以长半轴 */
const RECTIFYING_RADIUS_M = (SEMI_MAJOR_M / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
/** Krüger 级数的前三项，Karney 2011（arXiv:1002.1417）式 35；误差远小于 1 mm */
const SERIES = [
  N / 2 - (2 * N ** 2) / 3 + (5 * N ** 3) / 16,
  (13 * N ** 2) / 48 - (3 * N ** 3) / 5,
  (61 * N ** 3) / 240,
];

/** 某一 UTM 带的投影：经纬度（弧度）→ 东、北坐标（米）。 */
export function utmProjection(zone: number, south: boolean) {
  const centralMeridian = ((zone * 6 - 183) * Math.PI) / 180;
  return (latitude: number, longitude: number): [eastM: number, northM: number] => {
    const sine = Math.sin(latitude);
    // 等角纬度的正切
    const conformal = Math.sinh(Math.atanh(sine) - ECCENTRICITY * Math.atanh(ECCENTRICITY * sine));
    const cosine = Math.cos(longitude - centralMeridian);
    const xi = Math.atan2(conformal, cosine);
    const eta = Math.asinh(Math.sin(longitude - centralMeridian) / Math.hypot(conformal, cosine));
    let [east, north] = [eta, xi];
    SERIES.forEach((coefficient, i) => {
      const order = 2 * (i + 1);
      east += coefficient * Math.cos(order * xi) * Math.sinh(order * eta);
      north += coefficient * Math.sin(order * xi) * Math.cosh(order * eta);
    });
    return [
      FALSE_EASTING_M + SCALE * RECTIFYING_RADIUS_M * east,
      (south ? FALSE_NORTHING_M : 0) + SCALE * RECTIFYING_RADIUS_M * north,
    ];
  };
}
