import { describe, expect, it } from 'vitest';
import { angleBetween, RAD, type Vec3 } from '../math/vec3.ts';
import { dailyPath } from './daily-path.ts';
import { toHorizontal } from './horizontal.ts';

const siteAt = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
  elevationM: 0,
});
const TOKYO = siteAt(35.68, 139.77);
const path = (id: 'Sun' | 'Moon', time: string, site = TOKYO, zone = 'Asia/Tokyo') =>
  dailyPath(id, Date.parse(time), site, zone);
const altitudeOf = (apparent: Vec3) => toHorizontal(apparent)[1] / RAD;

describe('日月的运行轨迹', () => {
  it('白天画当天的出没，首尾落在地平线上，整点按当地时间', () => {
    const today = path('Sun', '2026-11-04T03:00:00Z');
    const points = today.points;
    expect(altitudeOf(points[0].apparent)).toBeCloseTo(0, 1);
    expect(altitudeOf(points[points.length - 1].apparent)).toBeCloseTo(0, 1);
    expect(today.hours.map(({ time }) => time)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${String(i + 7).padStart(2, '0')}:00`),
    );
    expect(new Set(today.hours.map(({ date }) => date))).toEqual(new Set(['2026-11-04']));
  });

  it('日落后画刚结束的，凌晨画即将开始的', () => {
    const dates = (time: string) => path('Sun', time).hours[0].date;
    expect(dates('2026-11-04T11:00:00Z')).toBe('2026-11-04');
    expect(dates('2026-11-04T19:00:00Z')).toBe('2026-11-05');
  });

  it('在注明的时间范围内一直适用，出了范围就换成另一次', () => {
    const now = path('Moon', '2026-11-04T03:00:00Z');
    const [from, to] = now.validFor;
    const first = (timeMs: number) =>
      dailyPath('Moon', timeMs, TOKYO, 'Asia/Tokyo').hours[0].timeMs;
    for (const inside of [from + 60_000, to - 60_000])
      expect(first(inside)).toBe(now.hours[0].timeMs);
    for (const outside of [from - 60_000, to + 60_000])
      expect(first(outside)).not.toBe(now.hours[0].timeMs);
  });

  it('加德满都的整点在 UTC 的 15 分', () => {
    const hours = path('Sun', '2026-11-04T06:00:00Z', siteAt(27.7, 85.3), 'Asia/Kathmandu').hours;
    expect(hours.every(({ timeMs }) => new Date(timeMs).getUTCMinutes() === 15)).toBe(true);
  });

  it('极夜没有轨迹，极昼画 24 小时一圈', () => {
    const tromso = siteAt(69.65, 18.96);
    expect(path('Sun', '2026-12-21T12:00:00Z', tromso, 'Europe/Oslo').points).toEqual([]);
    const summer = path('Sun', '2026-06-21T12:00:00Z', tromso, 'Europe/Oslo');
    expect(summer.hours).toHaveLength(23);
    const points = summer.points;
    expect(points[points.length - 1].timeMs - points[0].timeMs).toBe(86_400_000);
    expect(angleBetween(points[0].apparent, points[points.length - 1].apparent) / RAD).toBeLessThan(
      0.2,
    );
  });
});
