import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { createSwell, parseSwell, type SwellReply, swellAt } from './swell.ts';
import { varianceOf } from './waves.ts';

const START_S = 1_800_000_000;
const HOUR_MS = 3_600_000;
const reply = (height: (number | null)[]): SwellReply => ({
  hourly: {
    time: height.map((_, i) => START_S + i * 3600),
    swell_wave_height: height,
    swell_wave_period: height.map((h) => h && 12.1),
    swell_wave_direction: height.map((h) => h && 181),
  },
});

it('有效波高为水面起伏标准差的 4 倍，波长由周期决定', () => {
  const waves = createSwell({ heightM: 2, periodS: 12, toward: 0 });
  const variance = waves.reduce(
    (sum, { slope, k }) => sum + (slope / Math.hypot(...k)) ** 2 / 2,
    0,
  );
  expect(4 * Math.sqrt(variance)).toBeCloseTo(2, 6);
  // 深水中周期 12 秒的波长 225 m
  const lengths = waves.map(({ k }) => (2 * Math.PI) / Math.hypot(...k));
  expect(Math.min(...lengths)).toBeGreaterThan(180);
  expect(Math.max(...lengths)).toBeLessThan(270);
});

it('涌浪平缓：坡度的方差远小于无风时海面余波的合计', () => {
  expect(varianceOf(createSwell({ heightM: 2, periodS: 12, toward: 0 }))).toBeLessThan(3e-4);
});

it('朝传去的方向行进', () => {
  for (const { k } of createSwell({ heightM: 1, periodS: 9, toward: 90 * RAD }))
    expect(k[0]).toBeGreaterThan(0.9 * Math.hypot(...k));
});

it('取最近的整点并取整，来向换成去向；没有数据的时刻为 null', () => {
  const forecast = parseSwell(reply([1.23, 1.9, null]));
  if (!forecast) throw new Error('应有涌浪');
  const at = (hours: number) => swellAt(forecast, START_S * 1000 + hours * HOUR_MS);
  expect(at(0.4)?.heightM).toBeCloseTo(1.2);
  expect(at(0.4)?.periodS).toBe(12);
  expect(at(0.4)?.toward).toBeCloseTo(2 * Math.PI);
  expect(at(0.6)?.heightM).toBeCloseTo(1.9);
  expect(at(2)).toBeNull();
  expect(at(30)).toBeNull();
  expect(at(-5)).toBeNull();
});

it('处处没有数据时为 null', () => {
  expect(parseSwell(reply([null, null]))).toBeNull();
});
