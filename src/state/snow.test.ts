import { expect, it } from 'vitest';
import { snowPeriodAt } from './snow.ts';

const NOW = Date.UTC(2026, 11, 23, 12);
const at = (year: number, month: number, day: number) =>
  snowPeriodAt(Date.UTC(year, month - 1, day), NOW);

it('此刻前后几天以最近的影像为准', () => {
  for (const day of [19, 23, 31]) expect(at(2026, 12, day)).toEqual({ kind: 'latest' });
});

it('过去的日期只用到当时为止的影像', () => {
  const period = at(2026, 10, 1);
  if (period.kind !== 'until') throw new Error('应为过去的影像');
  expect(Math.abs(period.toMs - Date.UTC(2026, 9, 1)) / 86_400_000).toBeLessThanOrEqual(2.5);
  // 同一个五天之内不必重新查找
  expect(at(2026, 9, 30)).toEqual(period);
});

it('较远的日期用往年同期，且都已经过去', () => {
  const years = (period: ReturnType<typeof at>) =>
    period.kind === 'past' ? period.datesMs.map((t) => new Date(t).getUTCFullYear()) : [];
  expect(years(at(2027, 5, 1))).toEqual([2026, 2025, 2024, 2023, 2022]);
  // 今年的这一天刚过，影像还不齐
  expect(years(at(2027, 12, 20))).toEqual([2025, 2024, 2023, 2022, 2021]);
});
