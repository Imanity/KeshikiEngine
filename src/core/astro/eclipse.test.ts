import { MakeTime } from 'astronomy-engine';
import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { type Eclipse, eclipsesFrom, overlap } from './eclipse.ts';

const at = (latitudeDeg: number, longitudeDeg: number) => ({
  latitude: latitudeDeg * RAD,
  longitude: longitudeDeg * RAD,
  elevationM: 0,
});
const first = (body: Eclipse['body'], from: string, site = at(0, 0)) => {
  const { value } = eclipsesFrom(body, Date.parse(from), site).next();
  if (!value) throw new Error('没有找到');
  return value;
};
/** 某一阶段持续的分钟数 */
const minutesBetween = ({ contacts }: Eclipse, from: string, to: string) => {
  const [start, end] = [from, to].map((name) => contacts.find((c) => c.name === name)?.timeMs);
  return start && end ? (end - start) / 60_000 : 0;
};
const deltaTS = (iso: string) => {
  const { tt, ut } = MakeTime(new Date(iso));
  return (tt - ut) * 86_400;
};

it('圆面遮住的比例：相离、内含、完全遮住与半遮', () => {
  expect(overlap(1, 1, 2.1)).toBe(0);
  expect(overlap(1, 0.5, 0.2)).toBe(0.25);
  expect(overlap(1, 1.05, 0.01)).toBe(1);
  // 两个等大的圆相距一个半径：2/3 − √3/(2π)
  expect(overlap(1, 1, 1)).toBeCloseTo(2 / 3 - Math.sqrt(3) / (2 * Math.PI), 10);
});

// NASA（Fred Espenak）日食路径表：食甚时刻（UT）与所用的 ΔT、中心线的位置、中心食持续的秒数
it.each([
  ['2027-08-02T10:06:00Z', 71.7, 25.638, 32.98, 382.7, '日全食'],
  ['2027-08-02T09:10:00Z', 71.7, 34.723, 9.858, 341.5, '日全食'],
  ['2027-02-06T16:00:00Z', 71.6, -31.213, -48.365, 470.8, '日环食'],
])(
  '%s 的日食：食甚时刻与中心食的长短符合 NASA 的预报',
  (time, deltaT, lat, lon, duration, kind) => {
    const eclipse = first('Sun', time.slice(0, 11).concat('00:00:00Z'), at(lat, lon));
    expect(eclipse.kind).toBe(kind);
    // 两边的 ΔT 不同，换算到同一力学时再比较
    const peakS = Date.parse(time) / 1000 + deltaT - deltaTS(time);
    expect(Math.abs(eclipse.peakMs / 1000 - peakS)).toBeLessThan(20);
    // 日月半径取 IAU 的数值，与 NASA 所用的略有差别
    expect(Math.abs(minutesBetween(eclipse, '食既', '生光') * 60 - duration)).toBeLessThan(8);
  },
);

// NASA 2021–2030 月食表：食甚（TD）、本影食分、偏食与全食持续的分钟数
it.each([
  ['2026-03-03T11:34:52Z', '月全食', 1.151, 207, 58],
  ['2026-08-28T04:14:04Z', '月偏食', 0.93, 198, 0],
  ['2027-02-20T23:14:06Z', '半影月食', -0.057, 0, 0],
  ['2028-01-12T04:14:13Z', '月偏食', 0.066, 56, 0],
  ['2028-07-06T18:20:57Z', '月偏食', 0.389, 141, 0],
  ['2028-12-31T16:53:15Z', '月全食', 1.246, 209, 71],
])('%s 的月食：类型、时刻与食分符合 NASA 的预报', (time, kind, magnitude, partial, total) => {
  // 换到能看见的那一侧
  const longitude = 180 - 15 * ((Date.parse(time) / 3_600_000) % 24);
  const eclipse = first('Moon', time, at(0, longitude + 180));
  expect(eclipse.kind).toBe(kind);
  const peakS = Date.parse(time) / 1000 - deltaTS(time);
  expect(Math.abs(eclipse.peakMs / 1000 - peakS)).toBeLessThan(30);
  expect(Math.abs(eclipse.magnitude - magnitude)).toBeLessThan(0.02);
  expect(Math.abs(minutesBetween(eclipse, '初亏', '复圆') - partial)).toBeLessThan(3);
  expect(Math.abs(minutesBetween(eclipse, '食既', '生光') - total)).toBeLessThan(3);
});

it('只列出当地看得见的：东京下一次日食在 2030 年 6 月 1 日，看不见 2027 年 8 月 2 日的全食', () => {
  const tokyo = at(35.68, 139.77);
  expect(new Date(first('Sun', '2027-01-01T00:00:00Z', tokyo).peakMs).toISOString()).toMatch(
    /^2030-06-01/,
  );
});

it('正在进行的也算在内，结束以后不算', () => {
  const site = at(25.638, 32.98);
  const { contacts, peakMs } = first('Sun', '2027-08-01T00:00:00Z', site);
  const next = (timeMs: number) => first('Sun', new Date(timeMs).toISOString(), site).peakMs;
  expect(Math.abs(next(contacts[contacts.length - 1].timeMs - 60_000) - peakMs)).toBeLessThan(1000);
  expect(next(contacts[contacts.length - 1].timeMs + 60_000)).toBeGreaterThan(peakMs + 1e9);
});
