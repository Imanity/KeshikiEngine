import { dot, type Vec3 } from '../math/vec3.ts';
import { memoizeLast } from '../memoize.ts';
import { glowBlur, type Particles, STANDARD_PARTICLES } from './atmosphere.ts';
import dusty from './dust-scattering.json' with { type: 'json' };
import { type LightPath, scatterAlong } from './light-path.ts';
import standard from './multiple-scattering.json' with { type: 'json' };
import { ASYMMETRY, aerosolPhase, FORWARD_SHARE, SPREAD_ASYMMETRY } from './phase.ts';
import type { Table } from './table.ts';

const tableOf = (valueAt: (index: number) => number): Table => ({
  width: standard.width,
  height: standard.height,
  data: new Float32Array(standard.width * standard.height * 4).map((_, i) =>
    i % 4 < 3 ? valueAt(Math.floor(i / 4) * 3 + (i % 4)) : 0,
  ),
});
const STANDARD = tableOf((i) => standard.rgb[i]);

/**
 * 大气散射的日光与月光，多次散射的部分。
 * 第一次散射按真实相函数沿视线积分；此后各次近似为各向同性，因此只依赖海拔与光源高度，
 * 由 `pnpm data:scattering` 预先算成一张小表。做法介于 Bruneton & Neyret 2008 与
 * Hillaire 2020 之间：比前者少两个维度，又像前者一样完整传输各次散射，深暮光因此仍然可信。
 * 有沙尘时在各档沙尘的表之间插值；表中存的是对数，沙尘使它改变多少以百分之一计。
 */
export const multipleScattering = memoizeLast((dustDepth: number): Table => {
  if (dustDepth === 0) return STANDARD;
  const { depths, change } = dusty;
  const depth = Math.min(dustDepth, depths[depths.length - 1]);
  const next = depths.findIndex((d) => d >= depth);
  const from = next === 0 ? 0 : depths[next - 1];
  const t = (depth - from) / (depths[next] - from);
  return tableOf((i) => {
    const before = next === 0 ? 0 : change[next - 1][i];
    return standard.rgb[i] + (before + (change[next][i] - before) * t) / 100;
  });
});

/** 视线积分的步数；与 300 步相差不到 2% */
export const VIEW_STEPS = 32;

/** 三个等效波长的亮度 → 线性 sRGB。各行之和为 1，阳光本身保持白色；由光谱计算拟合。 */
export const TO_SRGB: [Vec3, Vec3, Vec3] = [
  [1.407, -0.418, 0.011],
  [-0.025, 1.065, -0.04],
  [-0.045, -0.017, 1.062],
];

export const toSrgb = (value: Vec3) => TO_SRGB.map((row) => Math.max(0, dot(row, value))) as Vec3;

/** 颗粒物第一次散射的光随方向的分布；沙尘向前的部分另算时，见 forwardGlow，只计其余的 */
function phaseOf(
  { cosAngle, sinSource, altitude }: LightPath,
  particles: Particles,
  withoutForward: boolean,
) {
  const { scattering, diffusing } = particles;
  const blur = glowBlur(sinSource, 1000 * altitude, particles);
  const phase = aerosolPhase(cosAngle, ASYMMETRY, blur);
  if (!withoutForward) return [phase, phase, phase];
  return scattering.map((all, i) => {
    const dust = (all - diffusing[i]) / all / FORWARD_SHARE;
    const spread = (1 - FORWARD_SHARE) * aerosolPhase(cosAngle, SPREAD_ASYMMETRY);
    return (1 - dust) * phase + dust * spread;
  });
}

/** 散射亮度，cd/m²，光源照度取 1 lx */
export function scatteredLight(path: LightPath, withoutForward = false): Vec3 {
  const { particles = STANDARD_PARTICLES } = path;
  const table = multipleScattering(particles.dustDepth);
  const { smooth, aerosol } = scatterAlong(path, table, VIEW_STEPS);
  const phase = phaseOf(path, particles, withoutForward);
  return toSrgb(smooth.map((value, i) => value + aerosol[i] * phase[i]) as Vec3);
}
