import { describe, expect, it } from 'vitest';
import {
  clipToTile,
  contains,
  distanceToEdge,
  hullOf,
  type Ring,
  signedArea,
  wind,
} from './outline.ts';

const box = (x0: number, y0: number, x1: number, y1: number): Ring => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
/** 各边的端点，只留下真正的墙 */
const walls = (ring: Ring) =>
  ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return a.cut ? [] : [[a.x, a.y, b.x, b.y]];
  });

describe('瓦片边缘的切割', () => {
  it('完全在内的原样保留，完全在外的不留', () => {
    expect(clipToTile(box(10, 10, 20, 20), 100)).toEqual(box(10, 10, 20, 20));
    expect(clipToTile(box(110, 10, 120, 20), 100)).toEqual([]);
  });

  it('跨越边缘时，两侧瓦片各画一半，切口不算墙', () => {
    const [left, right] = [
      clipToTile(box(90, 10, 130, 20), 100),
      clipToTile(box(-10, 10, 30, 20), 100),
    ];
    expect(signedArea(left)).toBeCloseTo(100);
    expect(signedArea(right)).toBeCloseTo(300);
    expect(walls(left)).toHaveLength(3);
    expect(walls(right)).toHaveLength(3);
    expect(walls(left).every(([x0, , x1]) => x0 < 100 || x1 < 100)).toBe(true);
  });

  it('切去一角时，两条切口都不算墙', () => {
    const corner = clipToTile(box(90, 90, 130, 130), 100);
    expect(signedArea(corner)).toBeCloseTo(100);
    expect(walls(corner)).toHaveLength(2);
  });

  it('改变绕行方向后，切口仍是同一条边', () => {
    const half = clipToTile(box(90, 10, 130, 20), 100);
    const turned = wind(half, false);
    expect(signedArea(turned)).toBeCloseTo(-signedArea(half));
    expect(walls(turned)).toHaveLength(3);
    expect(walls(turned).some(([x0, , x1]) => x0 === 100 && x1 === 100)).toBe(false);
  });
});

it('判断点在轮廓内外，以及到边的距离', () => {
  expect(contains(box(-1, -1, 1, 1), 0, 0)).toBe(true);
  expect(contains(box(1, -1, 3, 1), 0, 0)).toBe(false);
  expect(distanceToEdge({ x: 3, y: -5 }, { x: 3, y: 5 })).toBe(3);
  expect(distanceToEdge({ x: 3, y: 4 }, { x: 3, y: 9 })).toBe(5);
});

it('俯视的凸包逆时针绕行，重合、共线与以内的点都不留', () => {
  const corners = [
    [0, 0],
    [4, 4],
    [0, 4],
    [4, 0],
    [2, 0],
    [2, 3],
    [4, 4],
    [0, 0],
  ];
  // 高度不影响俯视的形状
  const positions = new Float32Array(corners.flatMap(([x, y], i) => [x, y, i]));
  expect(hullOf(positions)).toEqual(box(0, 0, 4, 4));
});
