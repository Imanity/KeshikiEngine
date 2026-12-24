import type { Obstacle } from '../../core/buildings/obstacles.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import type { SkyProjector } from './sky-projector.ts';

/** 选中标记的最小半径与四段弧的张角 */
const SMALLEST = 13;
const ARC = Math.PI / 5;

/** 选中的天体为何看不见 */
function noteOf(obstacle: Obstacle | null, height: number) {
  if (!obstacle) return '';
  if (obstacle.building) return `（被${obstacle.building.name ?? '建筑'}遮挡）`;
  return height < 0 ? '（地平线下）' : '（被山遮挡）';
}

function locate(sky: SkyProjector, { selection, timeMs, site }: FrameState) {
  if (!selection) return null;
  const { direction, angularRadius } = selection.sight(timeMs, site);
  const { apparent } = sky.look(direction);
  const obstacle = sky.obstacle(apparent);
  const at = sky.place(apparent);
  const radius = Math.max(SMALLEST, angularRadius / sky.pixelAngle + 6);
  return at && { at, hidden: obstacle !== null, radius, note: noteOf(obstacle, apparent[2]) };
}

/** 选中的天体总会标出名称，即使其类别已关闭 */
export function selectionLabel(sky: SkyProjector, frame: FrameState): Annotation[] {
  const found = locate(sky, frame);
  if (!frame.selection || !found) return [];
  return [
    {
      id: 'selection',
      text: frame.selection.names[0] + found.note,
      at: found.at,
      gap: found.radius + 4,
      priority: -100,
      style: { size: 14, weight: 600, color: 'rgb(255 255 255 / 95%)' },
      object: frame.selection,
    },
  ];
}

/** 四段弧围住选中的天体 */
export function drawSelection(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  frame: FrameState,
) {
  const found = locate(sky, frame);
  if (!found) return;
  const { at, hidden, radius } = found;
  context.beginPath();
  for (let quarter = 0; quarter < 4; quarter++) {
    const middle = (quarter + 0.5) * (Math.PI / 2);
    context.moveTo(
      at[0] + radius * Math.cos(middle - ARC / 2),
      at[1] + radius * Math.sin(middle - ARC / 2),
    );
    context.arc(...at, radius, middle - ARC / 2, middle + ARC / 2);
  }
  context.strokeStyle = `rgb(169 200 255 / ${hidden ? 45 : 95}%)`;
  context.lineWidth = 2;
  context.stroke();
}
