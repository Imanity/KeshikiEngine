import { expect, it } from 'vitest';
import { parseSolarFlux, solarFluxAt } from './solar-flux.ts';

const observed = [
  { 'time-tag': '2004-09', 'f10.7': -1 },
  { 'time-tag': '2026-10', 'f10.7': 100 },
  { 'time-tag': '2026-11', 'f10.7': 110 },
];
const predicted = [
  { 'time-tag': '2026-11', 'predicted_f10.7': 125 },
  { 'time-tag': '2026-12', 'predicted_f10.7': 121 },
  { 'time-tag': '2027-01', 'predicted_f10.7': 119 },
];
const months = parseSolarFlux(observed, predicted);

it('有实测的月份用实测，其余用预测；没有流量的月份舍去', () => {
  expect(months.map(({ sfu }) => sfu)).toEqual([100, 110, 121, 119]);
  expect(months.map((month) => month.predicted)).toEqual([false, false, true, true]);
});

it('每月的平均代表月中，其间线性插值', () => {
  expect(solarFluxAt(months, Date.UTC(2026, 10, 16))).toEqual({ sfu: 110, predicted: true });
  expect(solarFluxAt(months, Date.UTC(2026, 10, 1))?.sfu).toBeCloseTo(105, 0);
  expect(solarFluxAt(months, Date.UTC(2026, 10, 1))?.predicted).toBe(false);
});

it('超出数据的范围，或没有数据时为 null', () => {
  expect(solarFluxAt(months, Date.UTC(2026, 9, 1))).toBeNull();
  expect(solarFluxAt(months, Date.UTC(2027, 5, 1))).toBeNull();
  expect(solarFluxAt([], Date.UTC(2026, 10, 16))).toBeNull();
});
