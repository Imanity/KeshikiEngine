import { combine, normalize, type Vec3 } from '../math/vec3.ts';
import { magnitudeToIlluminance } from '../photometry/units.ts';
import { angularSpeed } from './rates.ts';
import type { Meteor } from './simulate.ts';

/**
 * 亮度沿高度的分布。单个质点烧蚀的经典解：亮度正比于 ρ·(1 − ρ/3ρₘ)²，ρ 为空气密度，
 * ρₘ 为最亮处的密度；由质量损失正比于截面积与密度直接推得。
 */
export const lightCurve = (density: number) => 2.25 * density * (1 - density / 3) ** 2;
/**
 * 空气的标高约 6 km，但流星体会碎裂，实际的轨迹更短。
 * SonotaCo 网测得 0 等流星在竖直方向上长 10–12 km（Koseki 2025，eMetN），
 * 假设它们比该网的极限亮约 2 等，由此得到此值。
 */
const SCALE_KM = 3.1;
/** 由最亮处向上 7 个标高（暗约 7 等）画起，到质量耗尽为止 */
const [TOP, END] = [7, -Math.log(3)];
/** 辐射点贴近地平线时轨迹极长；再长也只计到此仰角 */
const LOWEST_RADIANT = 0.1;
export const TRAIL_SEGMENTS = 24;

export interface TrailPoint {
  /** J2000 */
  direction: Vec3;
  /** 光点扫过每弧度留下的曝光量，lx·s/rad */
  dose: number;
  /** 0 为起点，1 为终点 */
  progress: number;
}

/** 流星轨迹上的各点，由起点到终点。轨迹为直线，反向延长即为辐射点。 */
export function trailOf(meteor: Meteor): TrailPoint[] {
  const { direction, distance, radiant, overhead, magnitude, shower } = meteor;
  const peak = magnitudeToIlluminance(magnitude);
  const kmPerScale = SCALE_KM / Math.max(LOWEST_RADIANT, overhead.radiant[2]);
  return Array.from({ length: TRAIL_SEGMENTS + 1 }, (_, i) => {
    const progress = i / TRAIL_SEGMENTS;
    // 末端亮度骤降，取点更密
    const height = END + (TOP - END) * (1 - progress) ** 2;
    const position = combine([distance, direction], [height * kmPerScale, radiant]);
    const away = Math.hypot(...position);
    const illuminance = peak * lightCurve(Math.exp(-height)) * (distance / away) ** 2;
    return {
      direction: normalize(position),
      dose: illuminance / angularSpeed(shower, position, radiant, away),
      progress,
    };
  });
}
