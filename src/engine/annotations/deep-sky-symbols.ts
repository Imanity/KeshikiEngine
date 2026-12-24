import type { Kind } from '../../core/astro/catalog.ts';
import type { SkyObject } from '../../core/astro/sky-object.ts';
import type { Point, SkyProjector } from './sky-projector.ts';

/** 轮廓小于此半径时用固定大小的符号，像素 */
const SMALLEST = 5.5;
/** 轮廓从此半径开始淡出，两倍处完全消失：天体已占据画面，不再需要圈出 */
const FADE_FROM = 90;

export const symbolRadius = ({ size }: SkyObject, { pixelAngle }: SkyProjector) =>
  Math.max(SMALLEST, (size ?? 0) / 2 / pixelAngle);

/** 沿用星图的惯例：星系为椭圆，疏散星团为虚线圆，球状星团为十字圆，星云为方框 */
export function drawSymbol(
  context: CanvasRenderingContext2D,
  [x, y]: Point,
  kind: Kind,
  radius: number,
  tint: string,
) {
  const opacity = 0.75 * Math.min(1, 2 - radius / FADE_FROM);
  if (opacity <= 0) return;
  context.strokeStyle = `rgb(${tint} / ${100 * opacity}%)`;
  context.lineWidth = 1.1;
  context.beginPath();
  if (radius > 2 * SMALLEST) {
    // 目录没有收录形状与方位角，放大后一律用圆表示范围
    context.setLineDash([3, 4]);
    context.arc(x, y, radius, 0, 2 * Math.PI);
  } else if (kind === '星系' || kind === '星系群') {
    context.ellipse(x, y, radius * 1.25, radius * 0.6, -Math.PI / 6, 0, 2 * Math.PI);
  } else if (kind === '疏散星团') {
    context.setLineDash([2, 2.2]);
    context.arc(x, y, radius, 0, 2 * Math.PI);
  } else if (kind === '球状星团') {
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.moveTo(x - radius, y);
    context.lineTo(x + radius, y);
    context.moveTo(x, y - radius);
    context.lineTo(x, y + radius);
  } else if (kind === '行星状星云') {
    context.arc(x, y, radius * 0.6, 0, 2 * Math.PI);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      context.moveTo(x + 0.6 * radius * dx, y + 0.6 * radius * dy);
      context.lineTo(x + 1.4 * radius * dx, y + 1.4 * radius * dy);
    }
  } else {
    context.roundRect(x - 0.85 * radius, y - 0.85 * radius, 1.7 * radius, 1.7 * radius, 2);
  }
  context.stroke();
  context.setLineDash([]);
}
