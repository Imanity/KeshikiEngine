import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { formatOffset, fromWallClock, nightStart, timeZoneAt, toWallClock } from './zone.ts';

describe('机位时区', () => {
  it.each([
    ['理塘', 29.99, 100.27, 'Asia/Shanghai'],
    ['喀什', 39.47, 75.99, 'Asia/Shanghai'],
    ['悉尼', -33.87, 151.21, 'Australia/Sydney'],
    ['加德满都', 27.7, 85.32, 'Asia/Kathmandu'],
  ])('%s', (_, latitude, longitude, zone) => {
    expect(timeZoneAt(latitude * RAD, longitude * RAD)).toBe(zone);
  });

  it('钟面时间往返一致，夏令时前后偏移正确', () => {
    for (const wall of [
      { date: '2027-01-15', time: '21:30' },
      { date: '2027-07-15', time: '03:05' },
    ])
      expect(toWallClock(fromWallClock(wall, 'Australia/Sydney'), 'Australia/Sydney')).toEqual(
        wall,
      );
    expect(formatOffset(Date.UTC(2027, 0, 15), 'Australia/Sydney')).toBe('UTC+11');
    expect(formatOffset(Date.UTC(2027, 6, 15), 'Australia/Sydney')).toBe('UTC+10');
    expect(formatOffset(Date.UTC(2027, 6, 15), 'Asia/Kathmandu')).toBe('UTC+5:45');
  });

  it('凌晨属于前一天的夜晚', () => {
    const zone = 'Asia/Shanghai';
    const noon = fromWallClock({ date: '2027-08-12', time: '12:00' }, zone);
    for (const wall of [
      { date: '2027-08-12', time: '22:00' },
      { date: '2027-08-13', time: '04:00' },
    ])
      expect(nightStart(fromWallClock(wall, zone), zone)).toBe(noon);
  });
});
