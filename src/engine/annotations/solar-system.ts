import { BODY_IDS, type BodyId } from '../../core/astro/ephemeris.ts';
import { nameIn } from '../../core/astro/language.ts';
import { BODIES } from '../../core/astro/sky-object.ts';
import type { FrameState } from '../frame.ts';
import { type Annotation, limitingMagnitude } from './annotation.ts';
import type { Point, SkyProjector } from './sky-projector.ts';

/** 参考视场下标出的最暗彗星；比恒星宽松得多，因为彗星少而难找 */
const COMET_LIMIT = 12;
/** 彗星符号中彗尾的长度，像素 */
const TAIL = 13;
/** 彗发大于此半径后已能直接看清，不再绘制符号，像素 */
const SYMBOL = 6;

const kindOf = (id: BodyId) => (id === 'Sun' ? 'sun' : id === 'Moon' ? 'moon' : 'planets');

/** 日月与行星；没有画出的不标 */
export function bodyLabels(
  sky: SkyProjector,
  { bodies, language, layers, names }: FrameState,
): Annotation[] {
  return BODY_IDS.flatMap((id, i) => {
    const kind = kindOf(id);
    if (!names[kind] || !layers[kind === 'planets' ? 'stars' : kind]) return [];
    const { apparent, angularRadius } = bodies[id];
    const at = !sky.isHidden(apparent) && sky.place(apparent);
    if (!at) return [];
    const radius = angularRadius / sky.pixelAngle;
    return [
      {
        id: `body:${id}`,
        text: nameIn(language, BODIES[id]),
        at,
        // 斜向 45° 处的圆周，而非外接方框的角
        gap: Math.max(6, radius) + 5,
        priority: i - 40,
        style: { size: 13, weight: 500, color: 'rgb(255 236 206 / 92%)' },
        object: BODIES[id],
      },
    ];
  });
}

/** 彗星：圆点加上背向太阳的短线，指明彗尾的方向 */
export function cometLabels(
  sky: SkyProjector,
  { comets, bodies, names }: FrameState,
): Annotation[] {
  if (!names.comets) return [];
  const limit = limitingMagnitude(COMET_LIMIT, sky);
  const sun = sky.toScreen(bodies.Sun.apparent);
  return comets
    .filter(({ magnitude }) => magnitude < limit)
    .flatMap(({ comet, direction, magnitude, comaRadius }) => {
      const { apparent, hidden } = sky.look(direction);
      const at = !hidden && sky.place(apparent);
      if (!at) return [];
      const radius = comaRadius / sky.pixelAngle;
      return [
        {
          id: `comet:${comet.names[0]}`,
          text: comet.names[0],
          at,
          gap: Math.max(6, radius) + 4,
          priority: magnitude - 20,
          style: { size: 12, color: 'rgb(146 236 226 / 92%)' },
          mark: (context, point) => radius < SYMBOL && markComet(context, point, sun),
          object: comet,
        } satisfies Annotation,
      ];
    });
}

function markComet(context: CanvasRenderingContext2D, [x, y]: Point, sun: Point | null) {
  const away = sun ? Math.atan2(y - sun[1], x - sun[0]) : -Math.PI / 4;
  context.strokeStyle = 'rgb(146 236 226 / 80%)';
  context.lineWidth = 1.2;
  context.beginPath();
  context.arc(x, y, 4, 0, 2 * Math.PI);
  for (const spread of [-0.35, 0, 0.35]) {
    const [dx, dy] = [Math.cos(away + spread), Math.sin(away + spread)];
    context.moveTo(x + 6 * dx, y + 6 * dy);
    context.lineTo(x + TAIL * dx, y + TAIL * dy);
  }
  context.stroke();
}
