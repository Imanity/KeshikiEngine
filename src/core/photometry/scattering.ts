import { dot, type Vec3 } from '../math/vec3.ts';
import { type LightPath, scatterAlong } from './light-path.ts';
import multiple from './multiple-scattering.json' with { type: 'json' };
import { aerosolPhase } from './phase.ts';
import type { Table } from './table.ts';

/**
 * 大气散射的日光与月光。
 * 第一次散射按真实相函数沿视线积分；此后各次近似为各向同性，因此只依赖海拔与光源高度，
 * 由 `pnpm data:scattering` 预先算成一张小表。做法介于 Bruneton & Neyret 2008 与
 * Hillaire 2020 之间：比前者少两个维度，又像前者一样完整传输各次散射，深暮光因此仍然可信。
 */
export const MULTIPLE_SCATTERING: Table = {
  width: multiple.width,
  height: multiple.height,
  data: new Float32Array(multiple.width * multiple.height * 4).map((_, i) =>
    i % 4 < 3 ? multiple.rgb[Math.floor(i / 4) * 3 + (i % 4)] : 0,
  ),
};

/** 视线积分的步数；与 300 步相差不到 2% */
export const VIEW_STEPS = 32;

/** 三个等效波长的亮度 → 线性 sRGB。各行之和为 1，阳光本身保持白色；由光谱计算拟合。 */
export const TO_SRGB: [Vec3, Vec3, Vec3] = [
  [1.407, -0.418, 0.011],
  [-0.025, 1.065, -0.04],
  [-0.045, -0.017, 1.062],
];

export const toSrgb = (value: Vec3) => TO_SRGB.map((row) => Math.max(0, dot(row, value))) as Vec3;

/** 散射亮度，cd/m²，光源照度取 1 lx */
export function scatteredLight(path: LightPath): Vec3 {
  const { smooth, aerosol } = scatterAlong(path, MULTIPLE_SCATTERING, VIEW_STEPS);
  const phase = aerosolPhase(path.cosAngle);
  return toSrgb(smooth.map((value, i) => value + aerosol[i] * phase) as Vec3);
}
