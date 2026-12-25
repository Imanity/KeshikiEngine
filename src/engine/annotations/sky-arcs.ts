import { toHorizontal } from '../../core/astro/horizontal.ts';
import { combine, normalize, type Vec3 } from '../../core/math/vec3.ts';
import {
  circleAround,
  HALO_RADIUS,
  haloSource,
  isBowUp,
  RAINBOW,
} from '../../core/weather/sky-arcs.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import { drawTrack } from './sky-line.ts';
import type { SkyProjector } from './sky-projector.ts';
import { WORDING } from './wording.ts';

const COLORS = {
  red: '255 158 138',
  violet: '186 170 255',
  Sun: '255 226 178',
  Moon: '196 216 255',
};
const TEXT = { rainbow: '255 206 190', Sun: COLORS.Sun, Moon: COLORS.Moon };
/** 文字离画面边缘至少这么远，像素 */
const MARGIN = 60;

const altitudeOf = (apparent: Vec3) => toHorizontal(apparent)[1];

/** 一圈中高于地平线的部分 */
const above = (center: Vec3, radius: number) =>
  circleAround(center, radius).filter(([, , z]) => z > 0);

const antisolar = ({ bodies: { Sun } }: FrameState) => combine([-1, Sun.apparent]);

/** 虹的一缘；不在地平线以上时为空 */
const bowOf = (frame: FrameState, radius: number) =>
  isBowUp(altitudeOf(frame.bodies.Sun.apparent)) ? above(antisolar(frame), radius) : [];

/** 晕，以及它环绕的是日还是月；日月都没有升起时为 null */
function haloOf({ bodies: { Sun, Moon } }: FrameState) {
  const id = haloSource(altitudeOf(Sun.apparent), altitudeOf(Moon.apparent));
  if (!id) return null;
  const center = { Sun, Moon }[id].apparent;
  return { id, center, points: above(center, HALO_RADIUS) };
}

function drawArc(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  points: Vec3[],
  color: string,
) {
  const seen = points.map((apparent) => ({ apparent }));
  drawTrack(context, sky, seen, [seen], color);
}

/** 虹的内外两缘。山与地面前的一段为虚线：雨近在眼前时才看得见 */
export function drawRainbow(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  frame: FrameState,
) {
  for (const edge of ['violet', 'red'] as const)
    drawArc(context, sky, bowOf(frame, RAINBOW[edge]), COLORS[edge]);
}

export function drawHalo(context: CanvasRenderingContext2D, sky: SkyProjector, frame: FrameState) {
  const halo = haloOf(frame);
  if (halo) drawArc(context, sky, halo.points, COLORS[halo.id]);
}

interface Arc {
  points: Vec3[];
  center: Vec3;
  /** 文字写在圈内还是圈外 */
  side: 'inside' | 'outside';
}

/** 标在画面中最高的一处；文字让到一侧，不压住弧线 */
function label(
  sky: SkyProjector,
  { points, center, side }: Arc,
  { id, text, color }: { id: string; text: string; color: string },
): Annotation[] {
  const highest = points
    .filter((apparent) => {
      const at = sky.toScreen(apparent);
      return at && sky.contains(at, -MARGIN) && !sky.isHidden(apparent);
    })
    .reduce<Vec3 | null>((best, point) => (best && best[2] >= point[2] ? best : point), null);
  if (!highest) return [];
  const at = sky.toScreen(highest);
  const inner = sky.toScreen(normalize(combine([0.99, highest], [0.01, center])));
  if (!at || !inner) return [];
  const sign = side === 'inside' ? 1 : -1;
  const [dx, dy] = [sign * (inner[0] - at[0]), sign * (inner[1] - at[1])];
  const length = Math.hypot(dx, dy);
  return [
    {
      id,
      text,
      at,
      gap: 8,
      side: [dx / length, dy / length],
      priority: -8,
      style: { size: 13, color: `rgb(${color} / 95%)` },
    },
  ];
}

/** 圈外上方的天空空旷，也不会压住内缘 */
export function rainbowLabel(sky: SkyProjector, frame: FrameState): Annotation[] {
  const center = antisolar(frame);
  return label(
    sky,
    { points: bowOf(frame, RAINBOW.red), center, side: 'outside' },
    { id: 'rainbow', text: WORDING[frame.language].rainbow, color: TEXT.rainbow },
  );
}

/** 对准日月时圈顶常在画面之外，圈内才放得下 */
export function haloLabel(sky: SkyProjector, frame: FrameState): Annotation[] {
  const halo = haloOf(frame);
  if (!halo) return [];
  const { id, points, center } = halo;
  return label(
    sky,
    { points, center, side: 'inside' },
    { id: `halo:${id}`, text: WORDING[frame.language].halo[id], color: TEXT[id] },
  );
}
