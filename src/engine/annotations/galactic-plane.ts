import { fromGalactic } from '../../core/astro/galactic.ts';
import { nameIn } from '../../core/astro/language.ts';
import { GALACTIC_CENTER } from '../../core/astro/sky-object.ts';
import { RAD, type Vec3 } from '../../core/math/vec3.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import { greatCircle, traceSkyLine } from './sky-line.ts';
import type { Point, SkyProjector } from './sky-projector.ts';
import { WORDING } from './wording.ts';

const COLOR = 'rgb(236 176 214';
const ANTICENTER = fromGalactic(Math.PI, 0);
/** 沿银道每隔一段注明一次，避开银心与反银心 */
const NAMED = [40, 80, 120, 240, 280, 320].map((degrees) => fromGalactic(degrees * RAD, 0));

const QUADRANTS = [0, 90, 180, 270, 360].map((degrees) => fromGalactic(degrees * RAD, 0));
const CIRCLE = QUADRANTS.slice(1).map((end, i) => greatCircle(QUADRANTS[i], end));

function markCenter(context: CanvasRenderingContext2D, [x, y]: Point) {
  context.beginPath();
  context.arc(x, y, 7, 0, 2 * Math.PI);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    context.moveTo(x + 4 * dx, y + 4 * dy);
    context.lineTo(x + 11 * dx, y + 11 * dy);
  }
  context.strokeStyle = `${COLOR} / 90%)`;
  context.lineWidth = 1.2;
  context.stroke();
}

const STYLE = { size: 13, weight: 600, color: `${COLOR} / 95%)` };

function label(
  sky: SkyProjector,
  id: string,
  direction: Vec3,
  rest: Omit<Annotation, 'id' | 'at'>,
): Annotation[] {
  const { apparent, hidden } = sky.locate(direction);
  const at = !hidden && sky.place(apparent);
  return at ? [{ id: `galactic:${id}`, at, ...rest }] : [];
}

export const galacticCenterLabel = (sky: SkyProjector, { language }: FrameState) =>
  label(sky, 'center', GALACTIC_CENTER.direction, {
    text: nameIn(language, GALACTIC_CENTER),
    gap: 11,
    priority: -20,
    style: STYLE,
    mark: markCenter,
    object: GALACTIC_CENTER,
  });

export function galacticLabels(sky: SkyProjector, frame: FrameState): Annotation[] {
  const { anticenter, galacticPlane } = WORDING[frame.language];
  return [
    ...(frame.layers.galacticCenter ? [] : galacticCenterLabel(sky, frame)),
    ...label(sky, 'anticenter', ANTICENTER, {
      text: anticenter,
      gap: null,
      priority: -5,
      style: STYLE,
    }),
    ...NAMED.flatMap((direction, i) =>
      label(sky, `${i}`, direction, {
        text: galacticPlane,
        gap: null,
        priority: 3,
        style: { size: 12, spacing: 3, color: `${COLOR} / 60%)` },
      }),
    ),
  ];
}

export function drawGalacticPlane(context: CanvasRenderingContext2D, sky: SkyProjector) {
  context.beginPath();
  for (const arc of CIRCLE) traceSkyLine(context, sky, arc);
  context.strokeStyle = `${COLOR} / 45%)`;
  context.lineWidth = 1.2;
  context.setLineDash([6, 6]);
  context.stroke();
  context.setLineDash([]);
}
