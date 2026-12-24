import { angleBetween, fromLonLat, RAD, type Vec3 } from '../math/vec3.ts';
import { surfaceBrightnessToLuminance } from './units.ts';

/**
 * DSS 彩色瓦片的反拉伸：亮度 = ZERO_POINT · (e^(STRETCH·v) − 1)，v 为 0–1 的像素值。
 * 由 tools/calibrate-dss.ts 对 12 个天体测光拟合得到，结论见 docs/rendering.md。
 */
export const DSS_STRETCH = 2;
export const DSS_ZERO_POINT = surfaceBrightnessToLuminance(22);

export const dssLuminance = (value: number) => DSS_ZERO_POINT * Math.expm1(DSS_STRETCH * value);

/**
 * 底片底色的上限，cd/m²；更亮的部分是星云，应当保留。
 * 银纬 30° 以上几乎没有星云，那里 99% 的底色低于此值，见 tools/build-survey-maps.ts。
 */
export const DSS_PLATE_LIMIT = 0.15 * DSS_ZERO_POINT;

/** 影像所能表达的最高亮度，cd/m² */
export const DSS_MAX_LUMINANCE = dssLuminance(1);

/**
 * 亮星在底片上的光晕：亮度 = DSS_HALO · 照度 / θ²，θ 为角距（弧度）。
 * 由 tools/calibrate-dss-halo.ts 对 58 颗亮星测量拟合，离散约 1.5 倍。
 */
export const DSS_HALO = 3e-3;

/**
 * 天狼星、参宿七、老人星在镜筒内反射形成的鬼影，直径约 1°，几乎只出现在蓝色底片上。
 * 由全天星云图中只有蓝光、又不与天体重合的光斑逐一核对得到。
 */
export const DSS_GHOSTS = [
  [99.88, -13.41],
  [82.38, -11.59],
  [102.61, -57.14],
].map(([ra, dec]) => fromLonLat(ra * RAD, dec * RAD));
export const DSS_GHOST_RADIUS = 0.8 * RAD;

/** 去掉鬼影：蓝、绿通道不超过未受影响的红通道，暗星因此保留，只是失去颜色 */
export function withoutGhosts(luminance: Vec3, direction: Vec3) {
  const inside = DSS_GHOSTS.some((ghost) => angleBetween(ghost, direction) < DSS_GHOST_RADIUS);
  return inside ? (luminance.map((c) => Math.min(c, luminance[0])) as Vec3) : luminance;
}

/**
 * 红色底片包含 Hα：发射星云在影像红通道中的亮度 = slope · (Hα 强度 − threshold)，强度以瑞利为单位；
 * 低于 threshold 的部分淹没在底色之中。
 * 由北天 300–1300 瑞利的星云拟合，数据见 tools/build-survey-maps.ts 的输出。
 */
export const DSS_H_ALPHA = { threshold: 300, slope: 3.85e-7 };

const dssNebula = (rayleighs: number) =>
  Math.min(DSS_MAX_LUMINANCE, DSS_H_ALPHA.slope * Math.max(0, rayleighs - DSS_H_ALPHA.threshold));

/**
 * 从影像的亮度中去掉 Hα。以蓝色底片代表其余的光，多出的红光算作 Hα，但不超过按强度预期的亮度；
 * 绿通道是红蓝底片的平均，因此同样处理。
 */
export function withoutHAlpha(luminance: Vec3, rayleighs: number) {
  const expected = dssNebula(rayleighs);
  const others = Math.max(0, luminance[2]);
  return luminance.map((c) => c - Math.min(expected, Math.max(0, c - others))) as Vec3;
}
