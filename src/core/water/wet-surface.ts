import { fresnel, REFRACTIVE_INDEX } from './rough-surface.ts';

const STEPS = 200;

/** 来自各个方向的光在水面的平均反射率 */
const DIFFUSE_REFLECTANCE = Array.from({ length: STEPS }, (_, i) => {
  const cosine = (i + 0.5) / STEPS;
  return (2 * fresnel(cosine) * cosine) / STEPS;
}).reduce((a, b) => a + b, 0);
/** 光路可逆，由此得出漫射光从水中能射出水面的比例；其余全都折回 */
const ESCAPING = (1 - DIFFUSE_REFLECTANCE) / REFRACTIVE_INDEX ** 2;

/**
 * 粗糙的表面蒙上水膜后变暗：漫反射的光有近半在水面折回，再次被吸收。
 * Ångström 1925，Lekner 与 Dorf 1988（Applied Optics 27, 1278）。逐次反射相加，
 * 湿时的反照率为 passed · a / (1 − trapped · a)。水膜自身像镜子般的反光不在其中。
 */
export const WATER_FILM = {
  passed: (1 - DIFFUSE_REFLECTANCE) * ESCAPING,
  trapped: 1 - ESCAPING,
};

export const wetAlbedo = (dry: number) =>
  (WATER_FILM.passed * dry) / (1 - WATER_FILM.trapped * dry);
