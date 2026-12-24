import { cross, dot, fromLonLat, normalize, RAD, type Vec3 } from '../math/vec3.ts';
import { surfaceBrightnessToLuminance } from '../photometry/units.ts';

/**
 * 核心在 DSS 底片上过曝的著名天体，另备有 SDSS 影像。
 * 由 tools/build-showpieces.ts 按此表生成 public/data/showpieces/{id}.jpg。
 */
export interface Showpiece {
  id: string;
  /** 影像中心，J2000 */
  center: Vec3;
  /** 影像边长，弧度 */
  size: number;
  /** 明亮的核心，自动测光时使用；亮度单位 cd/m² */
  core: { angularRadius: number; luminance: number };
}

const showpiece = (
  id: string,
  [ra, dec]: [number, number],
  sizeArcmin: number,
  [radiusArcmin, surfaceBrightness]: [number, number],
): Showpiece => ({
  id,
  center: fromLonLat(ra * RAD, dec * RAD),
  size: (sizeArcmin / 60) * RAD,
  core: {
    angularRadius: (radiusArcmin / 60) * RAD,
    luminance: surfaceBrightnessToLuminance(surfaceBrightness),
  },
});

/** 核心的面亮度（mag/arcsec²）由生成的影像量得，取对数平均 */
export const SHOWPIECES = [
  showpiece('m42', [83.8, -5.35], 64, [2, 15.7]),
  showpiece('m31', [10.685, 41.269], 72, [1.5, 17.8]),
  showpiece('m2', [323.363, -0.823], 14, [1, 17.8]),
  showpiece('m3', [205.548, 28.377], 16, [1, 18]),
  showpiece('m5', [229.638, 2.081], 18, [1, 18]),
  showpiece('m13', [250.422, 36.46], 18, [1, 17.8]),
  showpiece('m15', [322.493, 12.167], 14, [1, 18]),
  showpiece('m51', [202.47, 47.22], 14, [1, 21]),
  showpiece('m81', [148.888, 69.065], 20, [1, 18.9]),
  showpiece('m82', [148.968, 69.68], 11, [1, 19.9]),
  showpiece('m92', [259.281, 43.136], 14, [1, 18.2]),
];

function tangentPlane(center: Vec3) {
  const east = normalize(cross([0, 0, 1], center));
  return { east, north: cross(center, east) };
}

/** 影像上的位置 → J2000 方向。日晷投影，上北左东；x、y 自左上角起，0–1 */
export function showpieceDirection({ center, size }: Showpiece, x: number, y: number): Vec3 {
  const { east, north } = tangentPlane(center);
  const [e, n] = [(0.5 - x) * size, (0.5 - y) * size];
  return normalize([0, 1, 2].map((i) => center[i] + e * east[i] + n * north[i]) as Vec3);
}

/** J2000 方向 → 影像上的位置，与上式互逆 */
export function showpiecePosition({ center, size }: Showpiece, direction: Vec3): [number, number] {
  const { east, north } = tangentPlane(center);
  const depth = dot(direction, center) * size;
  return [0.5 - dot(direction, east) / depth, 0.5 - dot(direction, north) / depth];
}
