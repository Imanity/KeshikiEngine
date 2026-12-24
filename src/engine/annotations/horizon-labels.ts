import { fromHorizontal } from '../../core/astro/horizontal.ts';
import { RAD } from '../../core/math/vec3.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import type { SkyProjector } from './sky-projector.ts';
import { WORDING } from './wording.ts';

/** 略低于地平线，落在地景上 */
const ALTITUDE = -1.2 * RAD;
const PRIORITY = -50;

/** 视场越小刻度越密，度 */
const tickStep = (fov: number) => (fov > 70 * RAD ? 15 : fov > 20 * RAD ? 5 : 1);

function directions(sky: SkyProjector, step: number) {
  return Array.from({ length: 360 / step }, (_, i) => i * step).flatMap((degrees) => {
    const at = sky.place(fromHorizontal(degrees * RAD, ALTITUDE));
    return at ? [{ degrees, at }] : [];
  });
}

/** 方位名称；刻度较密时附带度数 */
export function horizonLabels(sky: SkyProjector, { view, language }: FrameState): Annotation[] {
  const step = tickStep(view.fov);
  const numberStep = step === 15 ? 45 : 3 * step;
  return directions(sky, step)
    .filter(({ degrees }) => degrees % 45 === 0 || degrees % numberStep === 0)
    .map(({ degrees, at }): Annotation => {
      const base = { id: `compass:${degrees}`, at, gap: null };
      if (degrees % 45 !== 0)
        return {
          ...base,
          text: `${degrees}°`,
          priority: PRIORITY + 2,
          style: { size: 12, color: 'rgb(232 238 252 / 65%)' },
        };
      const cardinal = degrees % 90 === 0;
      return {
        ...base,
        text: WORDING[language].compass[degrees / 45],
        priority: PRIORITY + (cardinal ? 0 : 1),
        style: {
          size: cardinal ? 17 : 13,
          weight: 600,
          color: cardinal ? '#ffd9a0' : 'rgb(255 217 160 / 70%)',
        },
      };
    });
}

/** 名称与度数之间的短刻度 */
export function drawHorizonTicks(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  { view }: FrameState,
) {
  const step = tickStep(view.fov);
  const numberStep = step === 15 ? 45 : 3 * step;
  context.fillStyle = 'rgb(232 238 252 / 40%)';
  for (const { degrees, at } of directions(sky, step))
    if (degrees % 45 !== 0 && degrees % numberStep !== 0)
      context.fillRect(at[0] - 0.5, at[1] - 3, 1, 6);
}
