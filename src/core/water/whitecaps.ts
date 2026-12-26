/** 蒲福风级三级，浪峰开始破碎；下面的拟合在更小的风中仍有极小的数值，并非实测 */
const FIRST_BREAKING_MPS = 3.4;

/** 白沫覆盖海面的比例；Monahan 与 O'Muircheartaigh 1980 由照片求得的稳健拟合，风速取自离海面 10 m */
export const whitecapCover = (windMps: number) =>
  windMps < FIRST_BREAKING_MPS ? 0 : 3.84e-6 * windMps ** 3.41;

/**
 * 白沫的平均反照率约 0.22，Koepke 1984：刚翻起的浓而白，其余正在变薄、散去。
 * 分为浓、淡两部分画，浓的占多少是示意，两者的平均不变。
 */
const MEAN_ALBEDO = 0.22;
export const THICK = { share: 0.25, albedo: 0.55 };
export const THIN_ALBEDO = (MEAN_ALBEDO - THICK.share * THICK.albedo) / (1 - THICK.share);

/** 只有不短于此的浪破碎时才翻出白沫，米；约数 */
const SHORTEST_BREAKER_M = 2;
export const breaks = (k: readonly [number, number]) =>
  Math.hypot(...k) <= (2 * Math.PI) / SHORTEST_BREAKER_M;

/** 白沫消散的时间，秒；Callaghan 等 2012 在海上测得 1.4–4.8 秒 */
const LIFETIME_S = 3;

/** 曝光期间白沫此起彼伏，图案的起伏还剩多少（方差之比）；相关性按指数衰减的随机过程取平均 */
export function lastingShare(shutterS: number) {
  const x = shutterS / LIFETIME_S;
  return x < 1e-3 ? 1 : (2 * (x - 1 + Math.exp(-x))) / (x * x);
}

/** 标准正态分布大于 x 的概率，Abramowitz 与 Stegun 7.1.25；与 shaders/water.glsl 一致 */
export function exceedance(x: number) {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.47047 * z);
  const tail = 0.5 * t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * Math.exp(-z * z);
  return x < 0 ? 1 - tail : tail;
}

/** 起伏的图案高于多少处翻出白沫，才恰好覆盖 share；图案按标准正态分布 */
export function foamLevel(share: number) {
  let [low, high] = [0, 6];
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (exceedance(middle) > share) low = middle;
    else high = middle;
  }
  return low;
}
