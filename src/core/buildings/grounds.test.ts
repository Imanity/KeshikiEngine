import { expect, it } from 'vitest';
import { levelWindow, NEAREST_ZOOM } from '../terrain/ground-levels.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import {
  awayFrom,
  clearedGrounds,
  type Ground,
  groundsAround,
  settleGrounds,
  surveyedFoot,
  surveyedSea,
} from './grounds.ts';
import { LANDMARKS } from './landmark.ts';

const RAD = Math.PI / 180;
const HOME = { latitude: 34.72 * RAD, longitude: 138.74 * RAD };
const WORLD_M = metersPerPixel(HOME.latitude, 0) * worldSize(0);
const [homeX, homeY] = toMercator(HOME.latitude, HOME.longitude);
const at = (east: number, north: number): [x: number, y: number] => [
  homeX + east / WORLD_M,
  homeY - north / WORLD_M,
];
/** 边长 100 m 的一块方形占地 */
const plot = (rest: Partial<Ground>): Ground => ({
  outline: [at(-50, -50), at(50, -50), at(50, 50), at(-50, 50)],
  sea: false,
  clearM: 0,
  origin: at(0, 0),
  worldM: WORLD_M,
  ...rest,
});

/** 处处高 elevationM 的一块高程，以及取某处最近一格的函数 */
function plain(elevationM: number) {
  const { zoom, left, top, size } = levelWindow(HOME.latitude, HOME.longitude, NEAREST_ZOOM);
  const spacingM = metersPerPixel(HOME.latitude, zoom);
  const elevations = new Float32Array(size * size).fill(elevationM);
  const window = { zoom, left, top, size, spacingM, elevations };
  const heightAt = (east: number, north: number) => {
    const [x, y] = at(east, north).map((value) => value * worldSize(zoom));
    return elevations[Math.floor(y - top) * size + Math.floor(x - left)];
  };
  return { window, heightAt };
}

it('离占地的距离以米计，占地以内为 0', () => {
  expect(awayFrom(plot({}), ...at(20, -30))).toBe(0);
  expect(awayFrom(plot({}), ...at(80, 0))).toBeCloseTo(30, 3);
  expect(awayFrom(plot({}), ...at(-80, -90))).toBeCloseTo(50, 3);
});

it('占地与登记的范围以内不长树', () => {
  const isCleared = clearedGrounds([plot({ clearM: 20 })]);
  expect([at(0, 0), at(69, 0), at(71, 0), at(0, -65)].map((point) => isCleared(...point))).toEqual([
    true,
    true,
    false,
    true,
  ]);
});

it('海中的礁石削到海面，往外缓缓回到原来的地形', () => {
  const { window, heightAt } = plain(40);
  const marginM = Math.max(10, window.spacingM);
  settleGrounds(window, [plot({ sea: true })]);
  expect(heightAt(0, 0)).toBe(0);
  expect(heightAt(55, 0)).toBe(0);
  const beside = heightAt(50 + marginM + 20, 0);
  expect(beside).toBeGreaterThan(20 - window.spacingM);
  expect(beside).toBeLessThan(20 + window.spacingM);
  expect(heightAt(50 + 5 * marginM, 0)).toBe(40);
});

it('被抹平的小丘抬到实测的海拔，原本更高的不动', () => {
  const low = plain(10);
  settleGrounds(low.window, [plot({ groundM: 23 })]);
  expect(low.heightAt(0, 0)).toBe(23);
  expect(low.heightAt(48, 48)).toBe(23);
  expect(low.heightAt(75, 0)).toBeGreaterThan(10);
  expect(low.heightAt(75, 0)).toBeLessThan(23);
  expect(low.heightAt(110, 0)).toBe(10);
  const high = plain(30);
  settleGrounds(high.window, [plot({ groundM: 23 })]);
  expect(high.heightAt(0, 0)).toBe(30);
});

it('脚下的地由另一座地标画出时，地形不抬高', () => {
  const { window, heightAt } = plain(10);
  settleGrounds(window, [plot({ groundM: 40, onModel: true })]);
  expect(heightAt(0, 0)).toBe(10);
});

it('四角都量得是海面的格子才算水面', () => {
  const elevationsM = [0, 0, 0, 0, 0, 3, 0, 0, 0];
  const shore = { west: -100, north: 100, stepM: 100, columns: 3, elevationsM };
  const [first, second, ...rest] = surveyedSea([plot({ shore }), plot({ sea: true })]);
  expect(rest).toEqual([]);
  expect([first.x, first.y]).toEqual(at(-100, 100).map((value) => expect.closeTo(value, 12)));
  expect([second.x, second.y]).toEqual(at(-100, 0).map((value) => expect.closeTo(value, 12)));
});

it('岸上以实测的海拔代替，范围以外照旧', () => {
  const { window, heightAt } = plain(40);
  // 自西北角起逐行排列：北边一行为水面，往南每 100 m 高 3 m
  const elevationsM = [0, 0, 0, 3, 3, 3, 6, 6, 6];
  const shore = { west: -100, north: -100, stepM: 100, columns: 3, elevationsM };
  settleGrounds(window, [plot({ sea: true, shore })]);
  expect(heightAt(0, 0)).toBe(0);
  const spread = (3 / 100) * window.spacingM;
  expect(Math.abs(heightAt(0, -200) - 3)).toBeLessThan(spread);
  expect(Math.abs(heightAt(60, -250) - 4.5)).toBeLessThan(spread);
  expect(heightAt(0, -300 - window.spacingM)).toBe(40);
});

it('地标脚下取实测的海拔，山头由海平面量起，海中的与没有量过的除外', () => {
  const outline: [number, number][] = [];
  const shore = { west: -5, north: 15, stepM: 10, columns: 2, elevationsM: [10, 20, 30, 40, 0, 0] };
  expect(surveyedFoot({ ground: { outline, clearM: 0, shore } })).toBeCloseTo(17.5, 6);
  expect(surveyedFoot({ ground: { outline, clearM: 0, shore, groundM: 23 } })).toBe(23);
  expect(surveyedFoot({ ground: { outline, clearM: 0, shore, sea: true } })).toBeNull();
  expect(surveyedFoot({ ground: { outline, clearM: 0, shore, hill: true } })).toBe(0);
  expect(surveyedFoot({ ground: { outline, clearM: 0 } })).toBeNull();
  expect(surveyedFoot({})).toBeNull();
});

it('没有登记占地的地标不影响地形与树木', () => {
  const tower = LANDMARKS.find(({ id }) => id === 'cn-tower');
  if (!tower) throw new Error('目录中没有 CN 塔');
  expect(groundsAround(tower)).toEqual([]);
});

it('长桥的占地沿着桥面，弯道内侧的树留得下来', () => {
  const bridge = LANDMARKS.find(({ id }) => id === 'tokyo-gate-bridge');
  if (!bridge) throw new Error('目录中没有东京门大桥');
  const isCleared = clearedGrounds(groundsAround(bridge));
  const [x, y] = toMercator(bridge.latitude, bridge.longitude);
  const worldM = metersPerPixel(bridge.latitude, 0) * worldSize(0);
  const near = (east: number, north: number) => isCleared(x + east / worldM, y - north / worldM);
  expect(near(0, 0)).toBe(true);
  // 若洲一侧，凸包以内、离桥面约 40 m 的树带
  expect(near(590, 735)).toBe(false);
  // 岸边的步道与草坪登记为空地
  expect(near(527, 681)).toBe(true);
  expect(near(470, 745)).toBe(true);
});

it.each(LANDMARKS.filter(({ ground }) => ground))(
  '$name的占地没有重合的点，处处量得出距离',
  (landmark) => {
    const [ground] = groundsAround(landmark);
    const away = ground.outline.map(([x, y]) => awayFrom(ground, x + 1000 / ground.worldM, y));
    expect(away.every((distanceM) => distanceM > 0)).toBe(true);
  },
);
