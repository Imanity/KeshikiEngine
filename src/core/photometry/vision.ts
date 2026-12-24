/**
 * 个人视力、经验与大气消光的综合修正；Crumey 2014 建议取 2，
 * 此时 22 mag/arcsec² 的暗夜约可见 6.2 等。
 */
export const FIELD_FACTOR = 2;

/**
 * 肉眼刚能看见的点光源照度（lx），参数为背景亮度（cd/m²）。
 * Crumey 2014（MNRAS 442, 2600）式 53 与式 33，分别适用于较暗与较亮的背景。
 */
export function thresholdIlluminance(background: number) {
  const [r1, r2] = background < 7.08e-2 ? [6.505e-4, -8.461e-4] : [1.772e-4, 7.167e-5];
  return FIELD_FACTOR * (r1 * background ** 0.25 + r2 * background ** 0.5) ** 2;
}

/** 眼睛累积光线的时间，秒；更快的变化看上去连成一片 */
export const EYE_INTEGRATION_S = 0.1;
