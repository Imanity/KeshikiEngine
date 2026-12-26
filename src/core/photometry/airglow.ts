import type { Vec3 } from '../math/vec3.ts';

/**
 * 太阳活动低年，大气自身在天顶的发光，cd/m²：由自然夜空扣除黄道光（60 S10）与暗星（约 20 S10）得到。
 * 颜色由 Noll 等 2012 表 2、表 3 的谱线与连续谱强度换算：绿线之外，红线与连续谱更强。
 */
export const QUIET_AIRGLOW_LUMINANCE = 1.04e-4;
const COLOR: Vec3 = [1.36, 0.955, 0.39];

/** 天顶为 22 mag/arcsec² 时的太阳射电流量，sfu；Noll 等 2012 表 5 */
export const QUIET_SFU = 90;
/**
 * 气辉随太阳射电流量的月平均而变：强度 ∝ 1 + m (S − 129)，Noll 等 2012 第 4.3 节。
 * 斜率 m 以该文表 2 中绿线、红线、钠线与连续谱的斜率，按它们在各通道中的份额平均。
 */
const REFERENCE_SFU = 129;
const PER_SFU: Vec3 = [0.006, 0.0069, 0.0059];
/** 上述关系所依据的观测的范围 */
const [LOWEST_SFU, HIGHEST_SFU] = [65, 230];

/** 气辉在天顶的亮度，cd/m²，线性 RGB，大气以外；不知道射电流量时按活动低年 */
export function airglowAt(solarFluxSfu = QUIET_SFU): Vec3 {
  const sfu = Math.min(HIGHEST_SFU, Math.max(LOWEST_SFU, solarFluxSfu));
  return COLOR.map((c, i) => {
    const strength = (s: number) => 1 + PER_SFU[i] * (s - REFERENCE_SFU);
    return (c * QUIET_AIRGLOW_LUMINANCE * strength(sfu)) / strength(QUIET_SFU);
  }) as Vec3;
}
