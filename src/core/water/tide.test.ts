import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import {
  analyseTide,
  CONSTITUENTS,
  type ConstituentId,
  type Tide,
  tideAt,
  tideTurns,
} from './tide.ts';

const HOUR_MS = 3_600_000;

/** 旧金山验潮站（NOAA 9414290）的调和常数：振幅（米）与格林尼治迟角（度）。NOAA CO-OPS，公有领域 */
const SAN_FRANCISCO: Partial<Record<ConstituentId, [number, number]>> = {
  M2: [0.576, 208.2],
  S2: [0.137, 216.2],
  N2: [0.122, 183.2],
  K1: [0.37, 225.4],
  O1: [0.23, 208.4],
  P1: [0.114, 222.1],
  K2: [0.04, 206],
  Q1: [0.041, 202.4],
  M4: [0.022, 136.8],
  MK3: [0.018, 124.1],
  '2MK3': [0.014, 92.2],
  MN4: [0.008, 112],
  MS4: [0.01, 149],
  NU2: [0.026, 189.9],
  MU2: [0.007, 100.2],
  '2N2': [0.013, 153.3],
  LAM2: [0.007, 214.3],
  L2: [0.018, 229.6],
  T2: [0.009, 204.6],
  J1: [0.019, 244.3],
  OO1: [0.012, 260],
  RHO: [0.009, 200],
  '2Q1': [0.006, 208.6],
  SA: [0.044, 200.2],
  SSA: [0.03, 272.3],
  MF: [0.015, 153.1],
};
/** NOAA 对该站的预报，米，相对平均海面；2027 年 3 月 1 日 0 时起每 37 小时一个 */
const PREDICTED = [
  -0.243, 0.513, -0.396, 0.398, -0.146, 0.275, 0.318, 0.007, 0.599, -0.478, 0.41, -0.937, -0.178,
  -0.934, -0.767, -0.489, -0.98, -0.047, -0.859, 0.064, -0.749,
];
const START_MS = Date.UTC(2027, 2, 1);

const tide = Object.fromEntries(
  Object.keys(CONSTITUENTS).map((id) => {
    const [amplitude, lagDeg] = SAN_FRANCISCO[id as ConstituentId] ?? [0, 0];
    return [id, [amplitude * Math.cos(lagDeg * RAD), amplitude * Math.sin(lagDeg * RAD)]];
  }),
) as Tide;

it('由 NOAA 的调和常数推算的潮位，与它的预报相差不到 4 cm', () => {
  PREDICTED.forEach((expected, i) => {
    expect(Math.abs(tideAt(tide, START_MS + i * 37 * HOUR_MS) - expected)).toBeLessThan(0.04);
  });
});

it('高低潮与 NOAA 的预报一致，时刻相差不到 15 分钟', () => {
  const expected = [
    [3 * 60 + 54, 0.263],
    [7 * 60 + 45, 0.081],
    [13 * 60 + 32, 0.641],
    [21 * 60 + 9, -0.815],
  ];
  const turns = tideTurns(tide, START_MS, START_MS + 24 * HOUR_MS);
  expect(turns.map(({ high }) => high)).toEqual([true, false, true, false]);
  turns.forEach(({ timeMs, heightM }, i) => {
    expect(Math.abs((timeMs - START_MS) / 60_000 - expected[i][0])).toBeLessThan(15);
    expect(Math.abs(heightM - expected[i][1])).toBeLessThan(0.04);
  });
});

it('由一年逐时的海面高度还原各分潮，允许缺少一部分', () => {
  const startMs = Date.UTC(2025, 11, 1);
  const levels = Array.from({ length: 8760 }, (_, i) =>
    i % 50 < 5 ? null : 0.3 + tideAt(tide, startMs + i * HOUR_MS),
  );
  const found = analyseTide(startMs, levels);
  for (const id of Object.keys(tide) as ConstituentId[])
    for (const i of [0, 1]) expect(found[id][i]).toBeCloseTo(tide[id][i], 6);
});
