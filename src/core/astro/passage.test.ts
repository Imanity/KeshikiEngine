import { Body, DefineStar, SearchHourAngle, SearchRiseSet } from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { fromLonLat, RAD } from '../math/vec3.ts';
import { type BodyId, toObserver } from './ephemeris.ts';
import { DAY_MS, nightEvents } from './night.ts';
import { findPassage } from './passage.ts';
import { BODIES, fixedObject } from './sky-object.ts';

const site = { latitude: 31 * RAD, longitude: 102.9 * RAD, elevationM: 0 };
const now = Date.parse('2026-12-23T13:00:00Z');
const MINUTE = 60_000;

const star = (raDeg: number, decDeg: number) =>
  fixedObject({
    names: ['星'],
    kind: '恒星',
    direction: fromLonLat(raDeg * RAD, decDeg * RAD),
    magnitude: 0,
    size: null,
    fov: 1,
  });

/** 与 astronomy-engine 的搜索结果相差的分钟数 */
function differences(body: Body, passage: ReturnType<typeof findPassage>) {
  const observer = toObserver(site);
  const near = (time: number) => new Date(time - 30 * MINUTE);
  const rise = SearchRiseSet(body, observer, 1, near(passage.rise ?? 0), 1);
  const set = SearchRiseSet(body, observer, -1, near(passage.set ?? 0), 1);
  const transit = SearchHourAngle(body, observer, 0, near(passage.transit));
  return [
    [passage.rise, rise],
    [passage.transit, transit.time],
    [passage.set, set],
  ].map(([mine, theirs]) => {
    if (typeof mine !== 'number' || theirs === null || typeof theirs === 'number') return Infinity;
    return Math.abs(mine - theirs.date.getTime()) / MINUTE;
  });
}

describe('升起、中天与落下', () => {
  it.each(['Sun', 'Moon', 'Jupiter', 'Venus'] as BodyId[])(
    '%s 与 astronomy-engine 相差小于半分钟',
    (id) => {
      for (const difference of differences(Body[id], findPassage(BODIES[id], now, site, null)))
        expect(difference).toBeLessThan(0.5);
    },
  );

  it('恒星与 astronomy-engine 相差小于半分钟', () => {
    DefineStar(Body.Star1, 83.82 / 15, -5.39, 1000);
    for (const difference of differences(
      Body.Star1,
      findPassage(star(83.82, -5.39), now, site, null),
    ))
      expect(difference).toBeLessThan(0.5);
  });

  it.each([
    ['海边', 35.65, 139.75, 2],
    ['海拔 3803 m', 30.99, 102.85, 3803],
    ['高纬', 65, 25, 10],
  ])('%s的日月升落与 nightEvents 相差不到 0.1 秒', (_, latitude, longitude, elevationM) => {
    const place = { latitude: latitude * RAD, longitude: longitude * RAD, elevationM };
    for (let day = 0; day < 30; day += 3) {
      const { sunset, sunrise, moonrise, moonset } = nightEvents(now + day * DAY_MS, place);
      for (const [id, event, time] of [
        ['Sun', 'set', sunset],
        ['Sun', 'rise', sunrise],
        ['Moon', 'rise', moonrise],
        ['Moon', 'set', moonset],
      ] as const) {
        if (time === null) continue;
        // 由天体在地平线上的时刻求起，得到的才是同一次升落
        const above = time + (event === 'rise' ? 10 : -10) * MINUTE;
        const mine = findPassage(BODIES[id], above, place, null)[event];
        expect(Math.abs((mine ?? 0) - time)).toBeLessThan(100);
      }
    }
  });

  it('不计折射时，赤道上的恒星晚升早落各 34′ ÷ 15°/时 ≈ 136 秒', () => {
    const equator = { latitude: 0, longitude: 0, elevationM: 0 };
    const [usual, straight] = [equator, { ...equator, refraction: false }].map((at) =>
      findPassage(star(83.82, 0), now, at, null),
    );
    expect(((straight.rise ?? 0) - (usual.rise ?? 0)) / 1000).toBeCloseTo(136, -1);
    expect(((usual.set ?? 0) - (straight.set ?? 0)) / 1000).toBeCloseTo(136, -1);
  });

  it('已升起时给出本次升落，未升起时给出下一次', () => {
    for (let hour = 0; hour < 24; hour += 3) {
      const time = now + hour * 60 * MINUTE;
      const { rise, transit, set } = findPassage(star(83.82, -5.39), time, site, null);
      if (rise === null || set === null) throw new Error('应有升落');
      expect(rise).toBeLessThan(transit);
      expect(transit).toBeLessThan(set);
      expect(set).toBeGreaterThan(time);
      expect(rise).toBeLessThan(time + 24 * 60 * MINUTE);
    }
  });

  it('恒显与恒隐的天体没有升落', () => {
    const polaris = findPassage(star(37.95, 89.26), now, site, null);
    expect([polaris.rise, polaris.set]).toEqual([null, null]);
    expect(polaris.highest).toBeGreaterThan(30 * RAD);
    const southern = findPassage(star(0, -80), now, site, null);
    expect([southern.rise, southern.set]).toEqual([null, null]);
    expect(southern.highest).toBeLessThan(0);
  });

  it('被山脊推迟升起、提前落下', () => {
    const ridge = (altitudeDeg: number) => () => altitudeDeg * RAD;
    const passage = findPassage(star(83.82, -5.39), now, site, ridge(20));
    if (passage.rise === null || passage.clear?.length !== 1) throw new Error('应能越过山脊');
    const [[clear, hide]] = passage.clear;
    // 赤道附近的天体每小时升高约 15° × cos 31°
    expect((clear - passage.rise) / (60 * MINUTE)).toBeCloseTo(1.6, 0);
    expect(hide).toBeGreaterThan(passage.transit);
    expect(findPassage(star(83.82, -5.39), now, site, ridge(60)).clear).toEqual([]);
  });

  it('山峰挡住中天时，两侧各有一段可见', () => {
    // 正南 ±20° 内有高 60° 的山，其余方向平坦
    const peak = (azimuth: number) => (Math.abs(azimuth / RAD - 180) <= 20 ? 60 * RAD : 0);
    const { clear, transit } = findPassage(star(83.82, -5.39), now, site, peak);
    expect(clear).toHaveLength(2);
    expect(clear?.[0][1]).toBeLessThan(transit);
    expect(clear?.[1][0]).toBeGreaterThan(transit);
  });

  it('一分钟内掠过的窄楼也不会漏掉，时刻由楼的边缘决定', () => {
    // 东南方宽 0.2° 的塔；天体在那里约每分钟向西移动 0.25°
    const tower = (azimuth: number) => (Math.abs(azimuth / RAD - 130) < 0.1 ? 80 * RAD : 0);
    const { clear } = findPassage(star(83.82, -5.39), now, site, tower);
    expect(clear).toHaveLength(2);
    const gap = ((clear?.[1][0] ?? 0) - (clear?.[0][1] ?? 0)) / 1000;
    expect(gap).toBeGreaterThan(20);
    expect(gap).toBeLessThan(80);
  });

  it('不被山遮挡的恒显天体全天可见', () => {
    const { clear } = findPassage(star(37.95, 89.26), now, site, () => 0);
    expect(clear).toHaveLength(1);
    expect(((clear?.[0][1] ?? 0) - (clear?.[0][0] ?? 0)) / (60 * MINUTE)).toBeCloseTo(23.93, 1);
  });
});
