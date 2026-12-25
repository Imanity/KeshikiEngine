import { SNOW_CM_PER_MM } from './forecast.ts';

/** 每立方米空气中，某一大小的雨滴或雪片 */
interface SizeClass {
  /** 雨滴的直径，雪片则为挡住同样多光的圆的直径，mm */
  sizeMm: number;
  /** 下落的末速度，m/s */
  speed: number;
  /** 化成水的直径，mm */
  meltedMm: number;
  /** 个数，1/m³ */
  count: number;
}

/** 正在落下的雨滴或雪片，供绘制 */
export interface Fall {
  /** 由小到大的 [尺寸 mm, 末速度 m/s]，按占据的视野均分，见 thirdMoment */
  sizes: [sizeMm: number, speed: number][];
  /**
   * 每立方米空气中，各个尺寸的立方之和，m³。某一方向上看起来大于 θ 弧度的，
   * 每球面度有 thirdMoment / 3θ³ 个；其中尺寸的分布以尺寸的立方加权，与 θ 无关。
   */
  thirdMoment: number;
}

/** 数值积分的步长，mm */
const STEP_MM = 0.02;
/** 更大的雨滴会碎裂，mm */
const LARGEST_DROP_MM = 6;
/** 气温接近零度时，雪片常有一两厘米；尺寸与质量的关系只测到 10 mm，更大的由此外推，mm */
const LARGEST_FLAKE_MM = 20;
/** 大小分为几档 */
export const SIZE_CLASSES = 32;

/** 直径 D（mm）的雨滴的末速度，m/s：Atlas 等 1973 对 Gunn & Kinzer 1949 实测的拟合，适用于 0.6–5.8 mm */
export const dropSpeed = (sizeMm: number) => Math.max(0, 9.65 - 10.3 * Math.exp(-0.6 * sizeMm));

/**
 * 最大尺寸 D（mm）的雪片的下落速度 m/s 与质量 mg：
 * Locatelli & Hobbs 1974 表 1，未凇附的树枝状冰晶的聚合体，测于 2–10 mm。
 */
export const flakeSpeed = (sizeMm: number) => 0.8 * sizeMm ** 0.16;
const flakeMassMg = (sizeMm: number) => 0.073 * sizeMm ** 1.4;
/**
 * 雪片有空隙，只挡住约三成的外接圆。与它挡住同样多光的圆，直径 mm：
 * Mitchell 1996 的聚合体，面积 0.2285 D^1.88（cm 制）。
 */
export const flakeShade = (sizeMm: number) =>
  10 * Math.sqrt((4 / Math.PI) * 0.2285 * (sizeMm / 10) ** 1.88);
/** 冰雪化成的水滴，直径 mm；1 mg 水为 1 mm³ */
const meltedSize = (massMg: number) => Math.cbrt((6 * massMg) / Math.PI);

const midpoints = (largest: number) =>
  Array.from({ length: Math.round(largest / STEP_MM) }, (_, i) => (i + 0.5) * STEP_MM);

/** Marshall & Palmer 1948：N(D) = 8000 exp(−4.1 R^−0.21 D)，1/(m³·mm) */
export function rainSpectrum(rainMmH: number): SizeClass[] {
  const slope = 4.1 * rainMmH ** -0.21;
  return midpoints(LARGEST_DROP_MM).map((sizeMm) => ({
    sizeMm,
    speed: dropSpeed(sizeMm),
    meltedMm: sizeMm,
    count: 8000 * Math.exp(-slope * sizeMm) * STEP_MM,
  }));
}

/** 落到地面的水，mm/h；1 mm³/(m²·s) 合 3.6e-3 mm/h */
export const waterOf = (spectrum: SizeClass[]) =>
  3.6e-3 *
  spectrum.reduce(
    (sum, { meltedMm, speed, count }) => sum + (Math.PI / 6) * meltedMm ** 3 * speed * count,
    0,
  );

/**
 * Sekhon & Srivastava 1970：以化成水的直径 d 计，N(d) = 2500 R^−0.94 exp(−2.29 R^−0.45 d)，1/(m³·mm)。
 * 超出 LARGEST_FLAKE_MM 的一部分折合成较小的雪片，使雪量不变。
 */
export function snowSpectrum(snowCmH: number): SizeClass[] {
  const waterMmH = snowCmH / SNOW_CM_PER_MM;
  const slope = 2.29 * waterMmH ** -0.45;
  const intercept = 2500 * waterMmH ** -0.94;
  const spectrum = midpoints(LARGEST_FLAKE_MM).map((acrossMm) => {
    const meltedMm = meltedSize(flakeMassMg(acrossMm));
    // d ∝ D^(1.4/3)，换元时乘以 dd/dD
    const stretch = ((1.4 / 3) * meltedMm) / acrossMm;
    return {
      sizeMm: flakeShade(acrossMm),
      speed: flakeSpeed(acrossMm),
      meltedMm,
      count: intercept * Math.exp(-slope * meltedMm) * stretch * STEP_MM,
    };
  });
  const missing = waterMmH / waterOf(spectrum);
  return spectrum.map((size) => ({ ...size, count: size.count * missing }));
}

function fallOf(spectrum: SizeClass[]): Fall {
  const weights = spectrum.map(({ sizeMm, count }) => sizeMm ** 3 * count);
  const total = weights.reduce((a, b) => a + b, 0);
  const sizes: Fall['sizes'] = [];
  let passed = 0;
  for (const [i, { sizeMm, speed }] of spectrum.entries()) {
    passed += weights[i];
    while (sizes.length < SIZE_CLASSES && passed >= (total * (sizes.length + 0.5)) / SIZE_CLASSES)
      sizes.push([sizeMm, speed]);
  }
  return { sizes, thirdMoment: total * 1e-9 };
}

export const rainfall = (rainMmH: number | null) =>
  rainMmH ? fallOf(rainSpectrum(rainMmH)) : null;
export const snowfall = (snowCmH: number | null) =>
  snowCmH ? fallOf(snowSpectrum(snowCmH)) : null;
