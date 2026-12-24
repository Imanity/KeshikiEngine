import { buildTable } from '../photometry/table.ts';

/** 海水的折射率 */
export const REFRACTIVE_INDEX = 1.34;

/** 非偏振光在水面的反射率，菲涅耳公式；cosine 为入射角的余弦 */
export function fresnel(cosine: number) {
  const refracted = Math.sqrt(REFRACTIVE_INDEX ** 2 - 1 + cosine ** 2);
  const across = (cosine - refracted) / (cosine + refracted);
  const along =
    (refracted - REFRACTIVE_INDEX ** 2 * cosine) / (refracted + REFRACTIVE_INDEX ** 2 * cosine);
  return (across ** 2 + along ** 2) / 2;
}

/** 从某一高度角看去，粗糙水面的平均效果 */
export interface RoughView {
  /** 平均反射率 */
  reflectance: number;
  /** 反射光线的平均高度角比平静水面高出多少，弧度；掠射时只看得见朝向自己的波面，因此偏高 */
  lift: number;
  /** 反射光线高度角的标准差，弧度 */
  spread: number;
  /** 单位水平面积上各波面朝向视线的面积之和，平静时为高度角的正弦 */
  facing: number;
}

const STEPS = 32;
const REACH = 4;

/**
 * 坡度按正态分布时，对各个方向的波面逐一积分，按看得见的面积加权。
 * deviation 为坡度在每个方向上的标准差。
 */
export function viewRoughSurface(altitude: number, deviation: number): RoughView {
  const [forward, down] = [Math.cos(altitude), Math.sin(altitude)];
  if (deviation < 1e-4) return { reflectance: fresnel(down), lift: 0, spread: 0, facing: down };
  let [facing, reflected, sum, squares] = [0, 0, 0, 0];
  for (let i = 0; i < STEPS; i++)
    for (let j = 0; j < STEPS; j++) {
      const [x, y] = [i, j].map((n) => (((n + 0.5) / STEPS) * 2 - 1) * REACH);
      const [slopeX, slopeY] = [x * deviation, y * deviation];
      // 眼睛在 +x 方向，波面的法线为 (−slopeX, −slopeY, 1)
      const toward = down - forward * slopeX;
      if (toward <= 0) continue;
      const weight = toward * Math.exp(-(x * x + y * y) / 2);
      const length = Math.hypot(slopeX, slopeY, 1);
      const cosine = toward / length;
      const light = weight * fresnel(cosine);
      // 朝下的反射光会再次碰到水面，按贴着水面计
      const elevation = Math.asin(Math.min(1, Math.max(0, (2 * cosine) / length - down)));
      facing += weight;
      reflected += light;
      sum += light * elevation;
      squares += light * elevation ** 2;
    }
  const mean = sum / reflected;
  const area = (2 * REACH) / STEPS;
  return {
    reflectance: reflected / facing,
    lift: mean - altitude,
    spread: Math.sqrt(Math.max(0, squares / reflected - mean ** 2)),
    facing: (facing * area * area) / (2 * Math.PI),
  };
}

/** 查找表中最粗糙的一行，坡度的标准差；约合 15 m/s 的风 */
export const ROUGHEST = 0.25;

/** 供着色器查询：横向为高度角（按平方根均分），纵向为坡度的标准差 */
export const createRoughTable = () =>
  buildTable(64, 24, (u, v) => {
    const { reflectance, lift, spread, facing } = viewRoughSurface(
      u * u * (Math.PI / 2),
      v * ROUGHEST,
    );
    return [reflectance, lift, spread, facing];
  });
