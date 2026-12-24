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
