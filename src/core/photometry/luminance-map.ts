import { surfaceBrightnessToLuminance } from './units.ts';

/** 亮度贴图的编码：对数刻度把数个数量级的亮度压进 8 位，亮度 = floor · (e^(stretch·v) − 1)。 */
export interface LuminanceEncoding {
  floor: number;
  stretch: number;
}

const encoding = (floor: number, max: number): LuminanceEncoding => ({
  floor,
  stretch: Math.log1p(max / floor),
});

/** 全天贴图：相邻两级相差约 2%，叠加在夜天光上后看不出色带 */
export const SKY_MAP = encoding(1e-5, 4e-3);
/** 替代影像：猎户座大星云的核心与星团中的恒星都在 14 mag/arcsec² 以下 */
export const SHOWPIECE_MAP = encoding(1e-4, surfaceBrightnessToLuminance(14));

/** Hα 底图，单位为瑞利；上限取猎户座大星云核心在底图分辨率下的强度 */
export const H_ALPHA_MAP = encoding(4, 2e4);

/** 亮度（cd/m²）→ 0–1 */
export const encodeLuminance = (luminance: number, { floor, stretch } = SKY_MAP) =>
  Math.min(1, Math.log1p(luminance / floor) / stretch);

export const decodeLuminance = (value: number, { floor, stretch } = SKY_MAP) =>
  floor * Math.expm1(value * stretch);
