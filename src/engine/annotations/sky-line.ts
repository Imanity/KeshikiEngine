import type { PathPoint } from '../../core/astro/passage.ts';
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

/** 深色的衬边使细线在明亮的天空上也清楚 */
const CASING = 'rgb(4 8 18 / 40%)';

/**
 * 天体的一段轨迹：全程为淡淡的虚线，其中看得见的部分以实线盖住。
 * 被地景挡住的不算看得见。
 */
export function drawTrack(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  whole: PathPoint[],
  visible: PathPoint[][],
  color: string,
) {
  const stroke = (lines: SkyPoint[][], style: string, width: number) => {
    context.beginPath();
    for (const line of lines) traceLine(context, sky, line);
    context.strokeStyle = style;
    context.lineWidth = width;
    context.stroke();
  };
  const located = visible.map((points) =>
    points.map(({ apparent }) => ({ apparent, hidden: sky.isHidden(apparent) })),
  );
  context.setLineDash([4, 4]);
  stroke([whole.map(({ apparent }) => ({ apparent, hidden: false }))], `rgb(${color} / 45%)`, 1.2);
  context.setLineDash([]);
  stroke(located, CASING, 3.6);
  stroke(located, `rgb(${color} / 90%)`, 1.6);
}

/** 轨迹上标出时刻的小圆点 */
export function markMoment(context: CanvasRenderingContext2D, [x, y]: Point, color: string) {
  context.beginPath();
  context.arc(x, y, 2.6, 0, 2 * Math.PI);
  context.fillStyle = `rgb(${color})`;
  context.strokeStyle = CASING;
  context.lineWidth = 2;
  context.stroke();
  context.fill();
}

/** 把 J2000 方向连成的曲线加入当前路径，其余同 traceLine */
export const traceSkyLine = (
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  directions: Vec3[],
  gap = 0,
) =>
  traceLine(
    context,
    sky,
    directions.map((direction) => sky.locate(direction)),
    gap,
  );

/**
 * 把天空中的曲线加入当前路径，略去被地景遮住的部分。
 * gap 为两端留出的空隙（像素），使连线不压住恒星。
 */
export function traceLine(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  points: SkyPoint[],
  gap = 0,
) {
  let previous: { point: SkyPoint; at: Point | null } | null = null;
  for (const [i, point] of points.entries()) {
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
