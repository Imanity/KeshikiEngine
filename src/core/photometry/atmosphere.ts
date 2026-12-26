import type { Vec3 } from '../math/vec3.ts';
import { blurAfter, FORWARD_SHARE } from './phase.ts';

/**
 * 线性 RGB 三个通道的等效波长。以 15 个波长的散射计算为基准选定，
 * 配合 scattering.ts 的校正矩阵，天空颜色误差约 4%，见 docs/rendering.md。
 */
const WAVELENGTHS_UM: Vec3 = [0.61, 0.54, 0.45];
const HUMIDITY_FACTOR = (1 - 0.32 / Math.log(0.4)) ** 1.33;

/**
 * 海平面以上整层大气的消光，天顶方向的星等数。
 * 瑞利散射与气溶胶的公式取自 Schaefer 1998（Sky & Telescope 95-5，VISLIMIT 程序），
 * 气溶胶按相对湿度 40% 计算，忽略季节变化与水汽吸收。
 * 臭氧按 300 多布森单位，吸收截面取自 Bruneton 2017 引用的 Serdyuchenko 等 2014。
 */
export const SEA_LEVEL_EXTINCTION = {
  rayleigh: WAVELENGTHS_UM.map((w) => 0.1066 * (w / 0.55) ** -4) as Vec3,
  aerosol: WAVELENGTHS_UM.map((w) => 0.1 * HUMIDITY_FACTOR * (w / 0.55) ** -1.3) as Vec3,
  ozone: [4.305e-25, 3.091e-25, 2.316e-26].map((m2) => 300 * 2.687e20 * m2 * 1.0857) as Vec3,
};
export const RAYLEIGH_SCALE_HEIGHT_M = 8200;
export const AEROSOL_SCALE_HEIGHT_M = 1500;
/** 1 光学厚度对应的星等 */
export const MAGNITUDES_PER_DEPTH = 1.0857;

/** 颗粒物在各通道的光学性质，都以标准大气中颗粒物的消光为 1 */
export interface Particles {
  /** 消光 */
  extinction: Vec3;
  /** 消光，但沙尘散射后仍大致向前的光当作没有散射，见 FORWARD_SHARE；用来计算散射的光 */
  dimming: Vec3;
  /** 第一次散射 */
  scattering: Vec3;
  /** 此后各次散射，已扣除上述向前的部分 */
  diffusing: Vec3;
  /** 其中的沙尘在海平面以上的光学厚度（550 nm），决定多次散射的颜色 */
  dustDepth: number;
}

/** 沙尘以外的颗粒物，散射占消光的比例，Bruneton 2017 */
const AEROSOL_ALBEDO = 0.9;
/**
 * 沙尘的颗粒粗大，各种波长几乎同样减弱，消光 ∝ λ^−0.15：2026 年 AERONET 各站中，
 * 光学厚度大于 0.5、粗颗粒占四分之三以上的 170 天的平均。
 */
const DUST_EXPONENT = 0.15;
/**
 * 沙尘吸收蓝光，因而使天空发黄。440 nm 与 670 nm 处散射占消光的比例，取
 * Dubovik 等 2002 表 1 中巴林、沙特与佛得角三处的平均，其间按波长线性插值。
 */
const DUST_ALBEDO = { at440: 0.923, at670: 0.963 };

/** 沙尘在光学厚度为 1 时的消光与散射比例，各通道 */
const DUST = WAVELENGTHS_UM.map((w, i) => ({
  extinction:
    ((w / 0.55) ** -DUST_EXPONENT * MAGNITUDES_PER_DEPTH) / SEA_LEVEL_EXTINCTION.aerosol[i],
  albedo:
    DUST_ALBEDO.at440 + ((w - 0.44) / (0.67 - 0.44)) * (DUST_ALBEDO.at670 - DUST_ALBEDO.at440),
}));

/** 沙尘与其他颗粒物的混合；other 为后者相对标准大气的倍数，dustDepth 为前者的光学厚度 */
export function mixParticles(other: number, dustDepth: number): Particles {
  const each = (share: (dust: (typeof DUST)[number]) => [other: number, dust: number]) =>
    DUST.map((dust) => {
      const [byOther, byDust] = share(dust);
      return byOther * other + byDust * dust.extinction * dustDepth;
    }) as Vec3;
  return {
    extinction: each(() => [1, 1]),
    dimming: each(({ albedo }) => [1, 1 - FORWARD_SHARE * albedo]),
    scattering: each(({ albedo }) => [AEROSOL_ALBEDO, albedo]),
    diffusing: each(({ albedo }) => [AEROSOL_ALBEDO, (1 - FORWARD_SHARE) * albedo]),
    dustDepth,
  };
}

/** 标准大气中的颗粒物 */
export const STANDARD_PARTICLES = mixParticles(1, 0);

export interface Atmosphere {
  /** 机位以上整层大气的消光，天顶方向的星等数；臭氧只吸收不散射 */
  rayleigh: Vec3;
  aerosol: Vec3;
  particles: Particles;
  /** 以上两者与臭氧之和 */
  extinction: Vec3;
  /** 近地面水平方向的衰减系数，1/m，决定远山的通透程度 */
  haze: Vec3;
  /** 其中因雨、雪与雾而多出晴天的部分 */
  mist: Vec3;
}

/** 海平面以上气溶胶在 550 nm 的光学厚度，标准大气 */
const SEA_LEVEL_AEROSOL_DEPTH = (0.1 * HUMIDITY_FACTOR) / MAGNITUDES_PER_DEPTH;

/** 海拔 elevationM 以上气溶胶的光学厚度（550 nm），与其中沙尘的份额 → 颗粒物 */
export function particlesOf(depth: number, dustShare: number, elevationM: number) {
  const atSeaLevel = depth / Math.exp(-elevationM / AEROSOL_SCALE_HEIGHT_M);
  return mixParticles(
    ((1 - dustShare) * atSeaLevel) / SEA_LEVEL_AEROSOL_DEPTH,
    dustShare * atSeaLevel,
  );
}

/** 能见度高于此值时不再限制远山：预报模式常以 24 km 等固定值封顶 */
const CLEAR_VISIBILITY_M = 20_000;

/** 能见度 → 衰减系数，1/m，Koschmieder 1924；目标与背景的反差降到 2% */
export const extinctionOf = (visibilityM: number) => 3.912 / Math.max(50, visibilityM);
const visibilityHaze = (visibilityM: number) =>
  visibilityM < CLEAR_VISIBILITY_M ? extinctionOf(visibilityM) : 0;

/** 只有空气分子时，近地面的衰减系数，1/m */
const CLEANEST = SEA_LEVEL_EXTINCTION.rayleigh[1] / RAYLEIGH_SCALE_HEIGHT_M / MAGNITUDES_PER_DEPTH;
/**
 * 由能见度推算时，颗粒物的光学厚度至多这么大。多次散射用的是标准大气的表，
 * 再浓则天空偏黄或偏紫：试过 0.8 与 1.2，云隙的颜色都已失真。
 */
const THICKEST_HAZE = 0.6;

/**
 * 由近地面的能见度推算整层颗粒物的光学厚度：颗粒物随高度按标高递减，
 * 天空因此与远山一同变浑或变清。
 */
export const hazeDepth = (visibilityM: number) =>
  Math.min(
    THICKEST_HAZE,
    Math.max(0, extinctionOf(visibilityM) - CLEANEST) * AEROSOL_SCALE_HEIGHT_M,
  );
/**
 * 上式之逆，米：光学厚度所对应的地面往上 aboveM 处的能见度，高处颗粒物稀薄，看得更远。
 * 没有光学厚度时取标准大气，aboveM 从海平面算起。
 */
export const visibilityThrough = (depth = SEA_LEVEL_AEROSOL_DEPTH, aboveM = 0) =>
  3.912 /
  ((depth * Math.exp(-aboveM / AEROSOL_SCALE_HEIGHT_M)) / AEROSOL_SCALE_HEIGHT_M + CLEANEST);

/**
 * 雨 → 近地面的衰减系数，1/m，取 Halder 等 2019 所用的 0.312 R^0.67（每千米）；
 * 由 Marshall–Palmer 雨滴谱直接积分约为 0.365 R^0.63，两者相当。
 * 雪不另计：同样的雪量，能见度因雪片的形状可差数倍，只用预报的能见度。
 */
export const rainHaze = (rainMmH: number) => 0.312e-3 * rainMmH ** 0.67;

export function atmosphereAt(
  elevationM: number,
  particles = STANDARD_PARTICLES,
  visibilityM = CLEAR_VISIBILITY_M,
  rainMmH = 0,
): Atmosphere {
  const above = (total: Vec3, scaleHeightM: number) =>
    total.map((k) => k * Math.exp(-elevationM / scaleHeightM)) as Vec3;
  const rayleigh = above(SEA_LEVEL_EXTINCTION.rayleigh, RAYLEIGH_SCALE_HEIGHT_M);
  const aerosol = above(SEA_LEVEL_EXTINCTION.aerosol, AEROSOL_SCALE_HEIGHT_M).map(
    (k, i) => k * particles.extinction[i],
  ) as Vec3;
  const clear = rayleigh.map(
    (r, i) =>
      (r / RAYLEIGH_SCALE_HEIGHT_M + aerosol[i] / AEROSOL_SCALE_HEIGHT_M) / MAGNITUDES_PER_DEPTH,
  );
  // 预报的能见度多半已计入雨，因此取其大者，不相加
  const murk = Math.max(visibilityHaze(visibilityM), rainHaze(rainMmH));
  return {
    rayleigh,
    aerosol,
    particles,
    extinction: SEA_LEVEL_EXTINCTION.ozone.map((k, i) => k + rayleigh[i] + aerosol[i]) as Vec3,
    haze: clear.map((k) => Math.max(k, murk)) as Vec3,
    mist: clear.map((k) => Math.max(0, murk - k)) as Vec3,
  };
}

/** 大气质量，Rozenberg 1966；地平线处为 40，以下保持不变。 */
export function airmass(sinAltitude: number) {
  const c = Math.max(0, sinAltitude);
  return 1 / (c + 0.025 * Math.exp(-11 * c));
}

/** 沙尘散射后仍大致向前的光占入射光的比例：看上去是太阳四周的光晕，照到地面时与直射光同向 */
export function forwardGlow(sinAltitude: number, { extinction, aerosol, particles }: Atmosphere) {
  const direct = transmittance(sinAltitude, extinction);
  const saved = aerosol.map(
    (k, i) => k * (1 - particles.dimming[i] / particles.extinction[i]),
  ) as Vec3;
  return direct.map((t, i) => t * (10 ** (0.4 * saved[i] * airmass(sinAltitude)) - 1)) as Vec3;
}

/** 沙尘使太阳或月亮四周的光晕变平的程度，见 blurAfter；沙尘的消光几乎全是散射 */
export const glowBlur = (sinAltitude: number, elevationM: number, { dustDepth }: Particles) =>
  blurAfter(dustDepth * Math.exp(-elevationM / AEROSOL_SCALE_HEIGHT_M) * airmass(sinAltitude));

/** 天体光线穿过大气后剩余的比例。 */
export const transmittance = (sinAltitude: number, extinction: Vec3) =>
  extinction.map((k) => 10 ** (-0.4 * k * airmass(sinAltitude))) as Vec3;
