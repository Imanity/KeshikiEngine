/** 气溶胶相函数的不对称因子，Bruneton 2017 */
export const ASYMMETRY = 0.8;

/** 气溶胶相函数，Cornette & Shanks 1992；强烈偏向前方，形成太阳周围的光晕。 */
export function aerosolPhase(cosAngle: number) {
  const g2 = ASYMMETRY ** 2;
  return (
    ((3 / (8 * Math.PI)) * (1 - g2) * (1 + cosAngle * cosAngle)) /
    ((2 + g2) * (1 + g2 - 2 * ASYMMETRY * cosAngle) ** 1.5)
  );
}

/** 地面的反照率；整片厚云之下，头顶的亮度为 1 时，脚下即为这么亮 */
export const DULL_GROUND = 0.2;

/**
 * 整片厚云之下，朝仰角的正弦为 upward 的方向看，空气、雨滴或雪片的亮度有几分来自头顶的云，其余来自地面。
 * 它们主要往前散射，看上去便接近身后的亮度：asymmetry 越大越接近。
 * 上半边为 1、下半边为 0 的亮度展开为 Legendre 多项式，Henyey-Greenstein 相函数使第 n 阶减弱到 gⁿ；取到五阶。
 */
export function cloudShare(upward: number, asymmetry: number) {
  const z2 = upward * upward;
  const g2 = asymmetry * asymmetry;
  const third = -0.875 * (2.5 * z2 - 1.5);
  const fifth = 0.6875 * ((7.875 * z2 - 8.75) * z2 + 1.875);
  return 0.5 + 0.5 * asymmetry * upward * (1.5 + g2 * (third + g2 * fifth));
}
