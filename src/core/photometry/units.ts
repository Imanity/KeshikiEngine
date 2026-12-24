import { RAD, type Vec3 } from '../math/vec3.ts';

const ARCSEC2_IN_SR = (RAD / 3600) ** 2;

/** V 波段面亮度（mag/arcsec²）→ 亮度（cd/m²）。 */
export const surfaceBrightnessToLuminance = (mu: number) => 1.08e5 * 10 ** (-0.4 * mu);

/** 亮度（cd/m²）→ V 波段面亮度（mag/arcsec²），即 SQM 读数。 */
export const luminanceToSurfaceBrightness = (luminance: number) =>
  -2.5 * Math.log10(luminance / 1.08e5);

/** 星等 → 照度（lx）。由上式乘以 1 arcsec² 的立体角得到，保证点源与面源自洽。 */
export const magnitudeToIlluminance = (m: number) =>
  surfaceBrightnessToLuminance(m) * ARCSEC2_IN_SR;

export const illuminanceToMagnitude = (illuminance: number) =>
  -2.5 * Math.log10(illuminance / magnitudeToIlluminance(0));

/** 线性 sRGB 的亮度（或照度） */
export const luminanceOf = ([r, g, b]: Vec3) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** 只保留颜色，亮度归一为 1 */
export const tintOf = (color: Vec3) => color.map((channel) => channel / luminanceOf(color)) as Vec3;
