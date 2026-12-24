import type { ConstellationFigure } from '../../core/astro/constellations.ts';
import { RAD, type Vec3 } from '../../core/math/vec3.ts';
import type { FrameState } from '../frame.ts';
import { type Annotation, limitingMagnitude } from './annotation.ts';
import { greatCircle, traceSkyLine } from './sky-line.ts';
import type { SkyProjector } from './sky-projector.ts';

/** 参考视场下，连线上恒星的合计星等亮于此值的星座标出名称 */
const LIMIT = 3.2;
/** 与同等亮度的恒星相比，星座名稍后放置 */
const PRIORITY = 0.5;
/** 连线两端与恒星之间的空隙，像素 */
const STAR_GAP = 7;
/** 长焦下连线只是干扰，在此区间内淡出 */
const [HIDDEN_FOV, FULL_FOV] = [4 * RAD, 14 * RAD];
/** 肉眼极限星等在此区间内时，连线随晨昏蒙影淡入淡出 */
const [HIDDEN_LIMIT, FULL_LIMIT] = [0.5, 3];

const ramp = (from: number, to: number, x: number) =>
  Math.min(1, Math.max(0, (x - from) / (to - from)));
const visibility = ({ nakedEyeLimit }: SkyProjector, { view }: FrameState) =>
  ramp(HIDDEN_FOV, FULL_FOV, view.fov) * ramp(HIDDEN_LIMIT, FULL_LIMIT, nakedEyeLimit);

/** 星座连线与名称 */
export class Constellations {
  /** 每段连线的两端都是恒星 */
  private readonly segments: Vec3[][];

  constructor(private readonly figures: ConstellationFigure[]) {
    this.segments = figures
      .flatMap(({ lines }) => lines)
      .flatMap((line) => line.slice(1).map((star, i) => greatCircle(line[i], star)));
  }

  readonly labels = (sky: SkyProjector, frame: FrameState): Annotation[] => {
    if (visibility(sky, frame) === 0) return [];
    const limit = limitingMagnitude(LIMIT, sky);
    return this.figures.flatMap(({ names, magnitude, center }, i) => {
      const { apparent, hidden } = sky.locate(center);
      const at = !hidden && magnitude < limit && sky.place(apparent);
      if (!at) return [];
      return [
        {
          id: `constellation:${i}`,
          text: names[frame.language],
          at,
          gap: null,
          priority: magnitude + PRIORITY,
          style: { size: 13, spacing: 4, color: 'rgb(150 182 240 / 72%)' },
        },
      ];
    });
  };

  draw(context: CanvasRenderingContext2D, sky: SkyProjector, frame: FrameState) {
    const opacity = visibility(sky, frame);
    if (opacity === 0) return;
    context.beginPath();
    for (const segment of this.segments) traceSkyLine(context, sky, segment, STAR_GAP);
    context.strokeStyle = `rgb(140 172 235 / ${38 * opacity}%)`;
    context.lineWidth = 1;
    context.stroke();
  }
}
