import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { computeBody } from './ephemeris.ts';
import { bodyAltitude, DAY_MS, nextDarkTime, nightEvents, sampleAltitudes } from './night.ts';

const DARK = -18 * RAD;
const litang = { latitude: 29.996 * RAD, longitude: 100.269 * RAD, elevationM: 4000 };
const longyearbyen = { latitude: 78.22 * RAD, longitude: 15.65 * RAD, elevationM: 10 };
const noonInLitang = Date.parse('2026-12-23T04:00Z');

describe('夜间事件', () => {
  it('依次为日落、昏影终、晨光始、日出，且昏影终与晨光始时太阳在 −18°', () => {
    const { sunset, dusk, dawn, sunrise } = nightEvents(noonInLitang, litang);
    const times = [sunset, dusk, dawn, sunrise].map(Number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(noonInLitang);
    expect(times[3]).toBeLessThan(noonInLitang + DAY_MS);
    for (const time of [times[1], times[2]])
      expect(bodyAltitude('Sun', time, litang) / RAD).toBeCloseTo(-18, 1);
  });

  it('不计折射时，日月升落以上边缘的几何高度为 0 计', () => {
    const { sunset, sunrise, moonrise, moonset } = nightEvents(noonInLitang, {
      ...litang,
      refraction: false,
    });
    for (const [id, time] of [
      ['Sun', sunset],
      ['Sun', sunrise],
      ['Moon', moonrise],
      ['Moon', moonset],
    ] as const) {
      const { angularRadius } = computeBody(id, Number(time), litang);
      expect(Math.abs(bodyAltitude(id, Number(time), litang) + angularRadius) / RAD).toBeLessThan(
        0.01,
      );
    }
  });

  it('极昼时没有日落与昏影', () => {
    const { sunset, dusk } = nightEvents(Date.parse('2027-06-21T11:00Z'), longyearbyen);
    expect(sunset).toBeNull();
    expect(dusk).toBeNull();
  });
});

describe('下一次天黑', () => {
  it('白天跳到昏影终，已经天黑则不变', () => {
    const dark = nextDarkTime(noonInLitang, litang);
    expect(dark).toBeGreaterThan(noonInLitang);
    expect(bodyAltitude('Sun', dark, litang)).toBeLessThan(DARK + 0.1 * RAD);
    const midnight = Date.parse('2026-12-23T17:00Z');
    expect(nextDarkTime(midnight, litang)).toBe(midnight);
  });

  it('极昼时不会找不到结果', () => {
    expect(Number.isFinite(nextDarkTime(Date.parse('2027-06-21T11:00Z'), longyearbyen))).toBe(true);
  });
});

it('高度采样包含首尾，间隔均匀', () => {
  const { sun, moon } = sampleAltitudes(noonInLitang, litang, 5);
  expect(sun).toHaveLength(5);
  expect(moon[4]).toBeCloseTo(bodyAltitude('Moon', noonInLitang + DAY_MS, litang), 10);
  expect(sun[2]).toBeLessThan(DARK);
});
