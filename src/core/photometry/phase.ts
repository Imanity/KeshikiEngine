/** 气溶胶相函数的不对称因子，Bruneton 2017 */
export const ASYMMETRY = 0.8;

/** 气溶胶相函数，Cornette & Shanks 1992；强烈偏向前方，形成太阳周围的光晕。blur 使正前方的尖峰变宽变低 */
export function aerosolPhase(cosAngle: number, asymmetry = ASYMMETRY, blur = 0) {
  const g2 = asymmetry ** 2;
  return (
    ((3 / (8 * Math.PI)) * (1 - g2) * (1 + cosAngle * cosAngle)) /
    ((2 + g2) * (1 + g2 + blur - 2 * asymmetry * cosAngle) ** 1.5)
  );
}

/**
 * 光学厚度大时，把散射后仍大致向前的一份光当作没有散射，其余的按较小的不对称因子散开，
 * 才能用近似各向同性的办法计算多次散射。Joseph 等 1976 的 δ-Eddington 近似
 */
export const FORWARD_SHARE = ASYMMETRY ** 2;
export const SPREAD_ASYMMETRY = ASYMMETRY / (1 + ASYMMETRY);

/**
 * 当作没有散射的光其实每次都散开一点，因此沙尘越厚，光晕的尖峰越平。
 * 平均散射 n 次后，相函数的第 l 阶在上述近似之外还减弱 exp(−n(g² − gˡ))；由此算出正前方的亮度，再拟合为此式。
 */
export const blurAfter = (scatterings: number) => 0.104 * Math.tanh(0.106 * scatterings);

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
