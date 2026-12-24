import type { Vec3 } from '../math/vec3.ts';

/**
 * 三层云。云底海拔取预报分层（低于 3 km、3–8 km、高于 8 km）内的典型高度；
 * 高海拔机位可能已高于低云，此时云底至少高出地面 clearanceKm。
 * 光学厚度为典型值：层积云约 10，高积云次之，卷云小于 1。预报不含这一项，因此是示意。
 */
const LAYERS = [
  { altitudeKm: 1.5, clearanceKm: 0.8, opticalDepth: 12 },
  { altitudeKm: 4.5, clearanceKm: 1.5, opticalDepth: 6 },
  { altitudeKm: 9, clearanceKm: 3, opticalDepth: 0.8 },
];

/** 低、中、高云 */
export const CLOUD_OPTICAL_DEPTH = LAYERS.map(({ opticalDepth }) => opticalDepth) as Vec3;

/** 各层云底高出机位的距离，km */
export const cloudRises = (elevationM: number) =>
  LAYERS.map(({ altitudeKm, clearanceKm }) =>
    Math.max(clearanceKm, altitudeKm - elevationM / 1000),
  ) as Vec3;
