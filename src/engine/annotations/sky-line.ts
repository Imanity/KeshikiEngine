import { angleBetween, combine, normalize, RAD, type Vec3 } from '../../core/math/vec3.ts';
import type { Point, SkyPoint, SkyProjector } from './sky-projector.ts';

/** 曲线上相邻两点的间距，足以贴合大圆弧与天际线 */
const STEP = 2.5 * RAD;

/** 两点之间的大圆弧，含两端 */
export function greatCircle(from: Vec3, to: Vec3): Vec3[] {
  const count = Math.max(1, Math.ceil(angleBetween(from, to) / STEP));
  return Array.from({ length: count + 1 }, (_, i) =>
    normalize(combine([1 - i / count, from], [i / count, to])),
  );
}

/** 一端可见、一端被山遮住时，二分求出与天际线的交点 */
function crossing(sky: SkyProjector, visible: Vec3, hidden: Vec3) {
  let [inside, outside] = [visible, hidden];
  for (let i = 0; i < 6; i++) {
    const middle = normalize(combine([1, inside], [1, outside]));
    if (sky.isHidden(middle)) outside = middle;
    else inside = middle;
  }
  return inside;
}

/** 从 a 向 b 收缩若干像素，至多到中点 */
const shrink = (a: Point, b: Point, gap: number): Point => {
  const share = Math.min(0.5, gap / Math.hypot(b[0] - a[0], b[1] - a[1]));
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
};

/** 线段是否可能经过画面；背面的线段投影后长得异常，不算 */
const mayCross = (a: Point, b: Point, { width, height, pixelAngle }: SkyProjector) =>
  Math.min(a[0], b[0]) < width &&
  Math.max(a[0], b[0]) > 0 &&
  Math.min(a[1], b[1]) < height &&
  Math.max(a[1], b[1]) > 0 &&
  Math.hypot(a[0] - b[0], a[1] - b[1]) < (4 * STEP) / pixelAngle;

/**
 * 把天空中的曲线加入当前路径，略去被地景遮住的部分。
 * gap 为两端留出的空隙（像素），使连线不压住恒星。
 */
export function traceSkyLine(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  points: Vec3[],
  gap = 0,
) {
  let previous: { point: SkyPoint; at: Point | null } | null = null;
  for (const [i, direction] of points.entries()) {
    const point = sky.locate(direction);
    const at = sky.toScreen(point.apparent);
    const last = previous;
    previous = { point, at };
    if (!last?.at || !at || (last.point.hidden && point.hidden)) continue;
    if (!mayCross(last.at, at, sky)) continue;
    let [from, to]: [Point, Point] = [last.at, at];
    if (last.point.hidden)
      from = sky.toScreen(crossing(sky, point.apparent, last.point.apparent)) ?? from;
    else if (i === 1) from = shrink(from, to, gap);
    if (point.hidden) to = sky.toScreen(crossing(sky, last.point.apparent, point.apparent)) ?? to;
    else if (i === points.length - 1) to = shrink(to, from, gap);
    context.moveTo(...from);
    context.lineTo(...to);
  }
}
