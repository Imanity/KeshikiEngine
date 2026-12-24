import { nameIn } from '../../core/astro/language.ts';
import { activeShowers, RADIANTS, SHOWERS } from '../../core/meteors/showers.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import type { Point, SkyProjector } from './sky-projector.ts';

const RAYS = 8;

/** 正在活动的流星雨的辐射点 */
export const radiantLabels = (sky: SkyProjector, { timeMs, language }: FrameState): Annotation[] =>
  activeShowers(timeMs).flatMap(({ shower, zhr, radiant }) => {
    const object = RADIANTS[SHOWERS.indexOf(shower)];
    const { apparent, hidden } = sky.look(radiant);
    const at = !hidden && sky.place(apparent);
    if (!at) return [];
    return [
      {
        id: `radiant:${shower.id}`,
        text: `${nameIn(language, object)} ZHR ${Math.round(zhr)}`,
        at,
        gap: 14,
        priority: -15,
        style: { size: 12, color: 'rgb(255 214 170 / 92%)' },
        mark: markRadiant,
        object,
      },
    ];
  });

/** 向外散开的短线 */
function markRadiant(context: CanvasRenderingContext2D, [x, y]: Point) {
  context.strokeStyle = 'rgb(255 214 170 / 80%)';
  context.lineWidth = 1.2;
  context.beginPath();
  for (let i = 0; i < RAYS; i++) {
    const angle = ((i + 0.5) / RAYS) * 2 * Math.PI;
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    context.moveTo(x + 4 * dx, y + 4 * dy);
    context.lineTo(x + 10 * dx, y + 10 * dy);
  }
  context.stroke();
}
