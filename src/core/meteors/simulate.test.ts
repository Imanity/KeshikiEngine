import { describe, expect, test } from 'vitest';
import { angleBetween, cross, dot, normalize, RAD } from '../math/vec3.ts';
import { cameraView, contains } from '../optics/camera.ts';
import type { Weather } from '../weather/forecast.ts';
import { likelyRange } from './estimate.ts';
import { fullFrame, nightOf, siteAt } from './night.fixture.ts';
import { SAMPLE_MS } from './night.ts';
import { cameraRate, eyeRate, skyCells } from './rates.ts';
import { type Meteor, simulateNight } from './simulate.ts';
import { trailOf } from './trail.ts';

const SITE = siteAt(30.99, 102.85, 3600);
const CAMERA = fullFrame(24);
const SETTINGS = { iso: 6400, aperture: 2.8, shutterS: 20 };
/** 2026 年 8 月 12 日为新月，英仙座流星雨整夜无月 */
const PERSEIDS = Date.UTC(2026, 7, 12, 13);
const DARK = nightOf(PERSEIDS, 8, SITE);
const HOURS = SAMPLE_MS / 3_600_000;

const simulate = (samples: typeof DARK, seed: number) =>
  simulateNight(samples, null, CAMERA, SETTINGS, seed);
const NIGHTS = Array.from({ length: 200 }, (_, seed) => simulate(DARK, seed));
const average = (visible: (meteor: Meteor) => boolean) =>
  NIGHTS.reduce((sum, meteors) => sum + meteors.filter(visible).length, 0) / NIGHTS.length;
/** 均值的标准误差的 4 倍；泊松分布的方差等于均值 */
const tolerance = (mean: number) => 4 * Math.sqrt(mean / NIGHTS.length);
const total = (rates: number[]) => rates.reduce((sum, rate) => sum + rate, 0) * HOURS;

describe('随机模拟', () => {
  test('肉眼看到的平均数量等于解析期望', () => {
    const expected = total(
      DARK.flatMap((sample) => sample.streams.map((stream) => eyeRate(sample, stream, null))),
    );
    const mean = average(({ seen }) => seen);
    expect(Math.abs(mean - expected)).toBeLessThan(tolerance(expected) + 0.02 * expected);
  });

  test('画框内记录到的平均数量等于解析期望', () => {
    const view = cameraView(CAMERA, { azimuth: 40 * RAD, altitude: 45 * RAD, roll: 0 });
    const cells = skyCells(view, null);
    const expected = total(
      DARK.flatMap((sample) =>
        sample.streams.map((stream) => cameraRate(sample, stream, CAMERA, SETTINGS, cells)),
      ),
    );
    const mean = average(
      ({ recorded, overhead }) => recorded && contains(view, overhead.direction),
    );
    expect(Math.abs(mean - expected)).toBeLessThan(tolerance(expected) + 0.05 * expected);
  });

  test('同一种子得到同一批流星', () => {
    expect(simulate(DARK, 3)).toEqual(simulate(DARK, 3));
    expect(simulate(DARK, 3)).not.toEqual(simulate(DARK, 4));
  });

  test('光污染只减少看得见的流星，留下的仍是原来那些', () => {
    const polluted = nightOf(PERSEIDS, 8, SITE, { sqm: 18.5 });
    const [before, after] = [DARK, polluted].map((samples) =>
      simulate(samples, 1).filter(({ recorded }) => recorded),
    );
    expect(after.length).toBeLessThan(before.length / 2);
    const times = new Set(before.map(({ timeMs }) => timeMs));
    expect(after.every(({ timeMs }) => times.has(timeMs))).toBe(true);
  });

  test('月光与云使数量减少', () => {
    /** 看到的数量与 ZHR·sin h 之比，不受各年 ZHR 不同的影响 */
    const seenShare = (samples: typeof DARK) => {
      const streams = samples.flatMap((sample) =>
        sample.streams.map((stream) => [
          eyeRate(sample, stream, null),
          stream.zhr * stream.overhead[2],
        ]),
      );
      const [seen, ideal] = [0, 1].map((i) => total(streams.map((pair) => pair[i])));
      return seen / ideal;
    };
    // 2025 年极大时正值月圆后三天
    const moonlit = nightOf(Date.UTC(2025, 7, 12, 13), 8, SITE);
    expect(seenShare(moonlit) / seenShare(DARK)).toBeLessThan(0.65);
    const weather: Weather = {
      cover: [0.5, 0, 0],
      lowCloud: null,
      drift: [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      wind: null,
      humidity: null,
      visibilityM: null,
      rainMmH: null,
      snowCmH: null,
      aerosolDepth: null,
      dustShare: 0,
      groundM: 0,
    };
    const cloudy = nightOf(PERSEIDS, 8, SITE, { weather });
    expect(seenShare(cloudy) / seenShare(DARK)).toBeCloseTo(0.5, 1);
  });
});

describe('流星轨迹', () => {
  const meteors = simulate(DARK, 1);

  test('反向延长线交于辐射点', () => {
    for (const meteor of meteors) {
      const trail = trailOf(meteor);
      const [start, end] = [trail[0].direction, trail[trail.length - 1].direction];
      const pole = normalize(cross(start, end));
      // 辐射点位于轨迹所在的大圆上，并在起点的后方
      expect(Math.abs(dot(pole, meteor.radiant))).toBeLessThan(1e-6);
      expect(angleBetween(start, meteor.radiant)).toBeLessThan(angleBetween(end, meteor.radiant));
    }
  });

  test('最亮处的亮度与位置同模拟一致，末端熄灭', () => {
    const [meteor] = meteors;
    const trail = trailOf(meteor);
    const nearest = Math.min(
      ...trail.map(({ direction }) => angleBetween(direction, meteor.direction)),
    );
    expect(nearest).toBeLessThan(1 * RAD);
    expect(trail[trail.length - 1].dose).toBeCloseTo(0, 12);
  });
});

test('数量的范围', () => {
  expect(likelyRange(0, 1.4)).toEqual([0, 0]);
  const [low, high] = likelyRange(40, 1.6);
  expect(low).toBeLessThan(25);
  expect(high).toBeGreaterThan(64);
});
