import { expect, it } from 'vitest';
import { FLOOR_M, guessHeight, statedHeight } from './height.ts';

it('高度优先于层数；比哈利法塔还高的数值不采用', () => {
  expect(statedHeight({ height: 88, num_floors: 20 })).toBe(88);
  expect(statedHeight({ num_floors: 20 })).toBe(20 * FLOOR_M);
  expect(statedHeight({ num_floors: 40, class: 'apartments' })).toBeCloseTo(124);
  expect(statedHeight({ num_floors: 40, class: 'office' })).toBeCloseTo(168);
  expect(statedHeight({ height: 1864, num_floors: 3 })).toBe(3 * FLOOR_M);
  expect(statedHeight({ height: 1864 })).toBeNull();
  expect(statedHeight({})).toBeNull();
});

it('估计高度时先看类别：顶棚不论多大都只有一层，城里的独栋住宅也不会有六层', () => {
  expect(guessHeight('roof', 2000, 1, 0.5)).toBeCloseTo(3.2);
  expect(guessHeight('house', 300, 1, 0.5)).toBeCloseTo(7.5);
  expect(guessHeight('apartments', 300, 1, 0.5)).toBe(guessHeight(undefined, 300, 1, 0.5));
});
