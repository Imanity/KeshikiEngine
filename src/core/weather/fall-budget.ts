import { cross, type Vec3 } from '../math/vec3.ts';
import { blurOf, FAINTEST_TRACE, traceOf } from '../optics/trace.ts';
import type { Fall } from './precipitation.ts';

/** 只画看起来最大的这么多个，其余的小到看不清 */
export const FALLS_DRAWN = 100_000;
/** 所画痕迹的总面积至多为画面的这么多倍：半透明的重叠很费显卡 */
const LARGEST_SHARE = 3;
/** 显卡按 2×2 个像素一组计算，沾到边的也要算：细线实际占去的比看上去宽 */
const EDGE_PIXELS = 4;

export interface FallView {
  shutterS: number;
  lensMm: number;
  /** 吹去的方向，东、北，m/s */
  wind: readonly [number, number];
  forward: Vec3;
  pixelAngle: number;
  /** 所画范围的立体角，sr */
  solidAngle: number;
}

/** 各种大小、远近的痕迹：有多浓，合计占画面多少 */
function tracesOf({ sizes, thirdMoment }: Fall, fluff: number, view: FallView) {
  const { shutterS, lensMm, wind, forward, pixelAngle, solidAngle } = view;
  const traces: { opacity: number; share: number }[] = [];
  // 第 i 个的视角正比于 1/∛i（见 Fall.thirdMoment），按 ∛i 均匀取点
  for (let root = 0.5; root ** 3 < FALLS_DRAWN; root++) {
    const angle = Math.cbrt((solidAngle * thirdMoment) / 3) / root;
    const count = ((root + 0.5) ** 3 - (root - 0.5) ** 3) / sizes.length;
    for (const [sizeMm, speed] of sizes) {
      const pixelMm = (pixelAngle * sizeMm) / angle;
      // 只有横越视线的运动才拖出痕迹
      const pathMm = 1000 * shutterS * Math.hypot(...cross([...wind, -speed], forward));
      const { widthMm, opacity } = traceOf({ sizeMm, pathMm }, lensMm, pixelMm);
      const edgeMm = Math.max(pixelMm, Math.min(sizeMm, blurOf(lensMm, pixelMm)) + fluff * sizeMm);
      const acrossMm = widthMm + edgeMm + EDGE_PIXELS * pixelMm;
      const area = acrossMm * (acrossMm + pathMm) * (angle / sizeMm) ** 2;
      traces.push({ opacity, share: (count * area) / solidAngle });
    }
  }
  return traces;
}

/** 比这更淡的不画：总面积过大时，先省去最看不出的。它们都已计入能见度。边缘的松散 fluff 见 fall.vert.glsl */
export function faintestDrawn(fall: Fall, fluff: number, view: FallView) {
  let share = 0;
  for (const trace of tracesOf(fall, fluff, view).sort((a, b) => b.opacity - a.opacity)) {
    share += trace.share;
    if (share > LARGEST_SHARE) return Math.max(FAINTEST_TRACE, trace.opacity);
  }
  return FAINTEST_TRACE;
}
