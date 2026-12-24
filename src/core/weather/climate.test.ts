import { expect, it } from 'vitest';
import { clearChance } from './climate.ts';

/** 每天只有 UTC 13–15 时为给定云量，其余时刻全阴 */
const days = (...covers: number[]) =>
  covers.flatMap((cover) =>
    Array.from({ length: 24 }, (_, h) => (h >= 13 && h <= 15 ? cover : 100)),
  );

it('按所选时刻统计各年各日晴朗的比例', () => {
  expect(clearChance([days(0, 80), days(20, 90)], 14)).toBe(0.5);
  expect(clearChance([days(0, 0), days(0, 0)], 2)).toBe(0);
});

it('缺测的日子不计入，全部缺测时没有结果', () => {
  expect(clearChance([days(0), days(0).map(() => null)], 14)).toBe(1);
  expect(clearChance([[]], 14)).toBeNull();
});
