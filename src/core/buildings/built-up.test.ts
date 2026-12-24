import { expect, it } from 'vitest';
import { BUILT_UP_SIZE, BUILT_UP_SPAN_M, BuiltUpMap } from './built-up.ts';

/** 机位以东 x 米、以北 y 米处的密集程度 */
const at = (map: Uint8Array, x: number, y: number) => {
  const [column, row] = [x, y].map((value) =>
    Math.floor(((value + BUILT_UP_SPAN_M) / (2 * BUILT_UP_SPAN_M)) * BUILT_UP_SIZE),
  );
  return map[row * BUILT_UP_SIZE + column];
};

it('建筑密集处接近满值，几百米外没有建筑处为零；边缘以外的不计', () => {
  const city = new BuiltUpMap();
  // 正东 1 km 处的街区：每 40 m 一栋，占地 600 m²，密度 37%
  for (let x = 800; x < 1200; x += 40) for (let y = -200; y < 200; y += 40) city.add(x, y, 600);
  city.add(BUILT_UP_SPAN_M + 10, 0, 1e6);
  const map = city.finish();
  expect(at(map, 1000, 0)).toBe(255);
  expect(at(map, -1000, 0)).toBe(0);
  expect(at(map, 0, 1000)).toBe(0);
  expect(at(map, BUILT_UP_SPAN_M - 1, 0)).toBe(0);
});
