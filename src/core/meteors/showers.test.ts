import { describe, expect, test } from 'vitest';
import { solarLongitude } from '../astro/ephemeris.ts';
import { angleBetween, fromLonLat, RAD, wrapAngle } from '../math/vec3.ts';
import { activeShowers, peakTime, radiantAt, SHOWERS, zhrAt } from './showers.ts';

const showerOf = (id: string) => {
  const shower = SHOWERS.find((candidate) => candidate.id === id);
  if (!shower) throw new Error(id);
  return shower;
};
const activeOn = (date: string) =>
  activeShowers(Date.parse(`${date}T00:00Z`)).map(({ shower }) => shower.id);

describe('流星雨参数', () => {
  // IMO 2027 日历中的时刻与太阳黄经
  test.each([
    ['2027-01-04T03:25Z', 283.15],
    ['2027-08-13T10:00Z', 140.1],
    ['2027-12-23T04:00Z', 270.7],
  ])('%s 的太阳黄经', (date, expected) => {
    expect(Math.abs(wrapAngle(solarLongitude(Date.parse(date)) - expected * RAD))).toBeLessThan(
      0.05 * RAD,
    );
  });

  // IMO 2027 日历给出的极大时刻
  test.each([
    ['QUA', '2027-01-04T03:25Z'],
    ['PER', '2027-08-13T09:00Z'],
    ['GEM', '2027-12-14T20:00Z'],
    ['URS', '2027-12-23T04:00Z'],
  ])('%s 的极大时刻', (id, expected) => {
    const peak = peakTime(showerOf(id), Date.parse(expected) - 100 * 86_400_000);
    expect(Math.abs(peak - Date.parse(expected))).toBeLessThan(3_600_000);
  });

  test('刚过极大时仍指向这一次，此后指向下一年', () => {
    const peak = Date.parse('2027-08-13T09:00Z');
    const year = (days: number) =>
      new Date(peakTime(showerOf('PER'), peak + days * 86_400_000)).getUTCFullYear();
    expect([year(5), year(30)]).toEqual([2027, 2028]);
  });

  // IMO 2027 日历表 6
  test.each([
    ['PER', '2027-07-30', 29, 54],
    ['PER', '2027-08-15', 51, 58],
    ['ETA', '2027-04-25', 328, -5],
    ['ORI', '2027-10-30', 101, 16],
    ['GEM', '2027-12-10', 108, 33],
    ['LEO', '2027-11-25', 156, 20],
  ])('%s 在 %s 的辐射点', (id, date, ra, dec) => {
    const longitude = solarLongitude(Date.parse(`${date}T00:00Z`));
    const separation = angleBetween(
      radiantAt(showerOf(id), longitude),
      fromLonLat(ra * RAD, dec * RAD),
    );
    expect(separation / RAD).toBeLessThan(1.5);
  });

  test('极大时达到给出的 ZHR', () => {
    for (const shower of SHOWERS)
      expect(zhrAt(shower, shower.peak * RAD)).toBeCloseTo(shower.zhr, 6);
  });

  test('象限仪座来去很快，英仙座绵延数周', () => {
    const after = (id: string, days: number) =>
      zhrAt(showerOf(id), (showerOf(id).peak + days) * RAD) / showerOf(id).zhr;
    expect(after('QUA', 0.5)).toBeLessThan(0.2);
    expect(after('PER', -7)).toBeGreaterThan(0.1);
  });

  test('当晚活动的流星雨，由强到弱', () => {
    expect(activeOn('2027-08-05')).toEqual(['PER', 'SDA']);
    expect(activeOn('2027-12-14')).toEqual(['GEM']);
    expect(activeOn('2027-03-10')).toEqual([]);
  });
});
