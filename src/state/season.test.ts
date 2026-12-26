import { expect, it } from 'vitest';
import { seasonDateAt } from './season.ts';

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 26, 12);
const at = (year: number, month: number, day: number) =>
  seasonDateAt(Date.UTC(year, month - 1, day), NOW);
const dayOf = (dateMs: number) => new Date(dateMs).toISOString().slice(0, 10);

it('已经过去的日期取前后几天的颜色，五天之内不变', () => {
  const { dateMs, isPast } = at(2026, 10, 23);
  expect(isPast).toBe(false);
  expect(Math.abs(dateMs - Date.UTC(2026, 9, 23))).toBeLessThanOrEqual(2.5 * DAY_MS);
  const dates = new Set([20, 21, 22, 23, 24].map((day) => at(2026, 10, day).dateMs));
  expect(dates.size).toBeLessThanOrEqual(2);
});

it('未来两周以内仍以最近的影像为准', () => {
  expect(at(2027, 1, 8).isPast).toBe(false);
  expect(at(2027, 1, 20).isPast).toBe(true);
});

it('更远的日期取最近一年的同期，且都已经过去', () => {
  for (const [year, month, day, expected] of [
    [2027, 10, 23, 2026],
    [2028, 5, 1, 2026],
    [2027, 12, 30, 2025],
  ]) {
    const { dateMs, isPast } = at(year, month, day);
    expect(isPast).toBe(true);
    expect(dateMs).toBeLessThanOrEqual(NOW);
    expect(Math.abs(dateMs - Date.UTC(expected, month - 1, day)), dayOf(dateMs)).toBeLessThan(
      3 * DAY_MS,
    );
  }
});
