import { expect, it } from 'vitest';
import { angleBetween, fromLonLat, RAD } from '../math/vec3.ts';
import { SHOWPIECES, showpieceDirection, showpiecePosition } from './showpieces.ts';

it('影像位置与天球方向互逆', () => {
  for (const showpiece of SHOWPIECES) {
    const [x, y] = showpiecePosition(showpiece, showpieceDirection(showpiece, 0.2, 0.9));
    expect(x).toBeCloseTo(0.2, 9);
    expect(y).toBeCloseTo(0.9, 9);
  }
});

it('影像上北左东，边长与标称一致', () => {
  const [m42] = SHOWPIECES;
  const left = showpieceDirection(m42, 0, 0.5);
  const right = showpieceDirection(m42, 1, 0.5);
  expect(angleBetween(left, right)).toBeCloseTo(m42.size, 4);
  // 猎户座四边形的 θ¹ Ori C（83.819°, −5.390°）在中心以东约 1′、以南约 2′
  const [x, y] = showpiecePosition(m42, fromLonLat(83.819 * RAD, -5.39 * RAD));
  expect((0.5 - x) * m42.size).toBeCloseTo(0.019 * Math.cos(5.4 * RAD) * RAD, 5);
  expect((0.5 - y) * m42.size).toBeCloseTo(-0.04 * RAD, 5);
});
