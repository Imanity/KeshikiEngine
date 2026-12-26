import { describe, expect, it } from 'vitest';
import { toHalf } from '../math/half-float.ts';
import { RAD } from '../math/vec3.ts';
import { bringForward, DAY_MS, type SnowDepths, snowChange } from './snow-change.ts';
import { BARE, HIDDEN, SNOW } from './snow-survey.ts';

const LONGITUDE = 137 * RAD;
const GRID_M = 1_000;
const FIRST_DAY = 20_000;
/** 由第一天起，每天的雪深，cm */
const daily = (...depthsCm: number[]): SnowDepths => ({
  startMs: FIRST_DAY * DAY_MS,
  groundM: GRID_M,
  depthsCm: depthsCm.flatMap((depth) => new Array(24).fill(depth)),
});
const changeOver = (depths: SnowDepths) =>
  snowChange(depths, LONGITUDE, depths.startMs + (depths.depthsCm.length - 1) * 3_600_000);

describe('看清之后积雪的变化', () => {
  it('雪深明显增加才算重新盖住', () => {
    const since = changeOver(daily(0, 5, 40));
    expect(since(FIRST_DAY).isCovered(GRID_M)).toBe(true);
    expect(since(FIRST_DAY + 2).isCovered(GRID_M), '那天之后没有再下').toBe(false);
    expect(changeOver(daily(0, 5, 8))(FIRST_DAY).isCovered(GRID_M), '只有薄薄一层').toBe(false);
  });

  it('越低的地面雪越薄，更高处不比格点更厚', () => {
    const { isCovered } = changeOver(daily(0, 40))(FIRST_DAY);
    expect(isCovered(GRID_M - 500)).toBe(true);
    expect(isCovered(GRID_M - 700)).toBe(false);
    expect(changeOver(daily(0, 9))(FIRST_DAY).isCovered(GRID_M + 2_000)).toBe(false);
  });

  it('格点处化完时，高处未必也化完', () => {
    const { isGone } = changeOver(daily(20, 0))(FIRST_DAY);
    expect(isGone(GRID_M - 300)).toBe(true);
    expect(isGone(GRID_M + 500)).toBe(false);
    expect(changeOver(daily(0, 0))(FIRST_DAY).isGone(GRID_M), '格点处本就没有雪').toBe(false);
  });

  it('从没看清过的地面，当作原本没有雪', () => {
    const since = changeOver(daily(60, 60));
    expect(since(0).isCovered(GRID_M)).toBe(true);
    expect(since(FIRST_DAY).isCovered(GRID_M)).toBe(false);
  });

  it('按当地上午十时半过境取雪深，不按 UTC 零点', () => {
    // 西经 150° 的十时半是 UTC 20 时半：当天 UTC 18 时已经积起的雪，看清时就在
    const depths = daily(0, 50);
    depths.depthsCm.fill(50, 18);
    const until = depths.startMs + DAY_MS;
    expect(snowChange(depths, -150 * RAD, until)(FIRST_DAY).isCovered(GRID_M)).toBe(false);
    expect(snowChange(depths, 137 * RAD, until)(FIRST_DAY).isCovered(GRID_M)).toBe(true);
  });
});

describe('把各格推到同一时间', () => {
  const size = 5;
  const level = (spacingM: number) => ({
    size,
    spacingM,
    groundElevationM: GRID_M,
    heights: new Uint16Array(size ** 2).fill(toHalf(0)),
    normals: new Uint8Array(2 * size ** 2),
  });
  const statesOf = (state: number, day: number) => ({
    ground: new Uint8Array(size ** 2).fill(state),
    seenOn: new Uint16Array(size ** 2).fill(day),
  });

  it('较早看清的格子补上其后的雪，刚看清的不变', () => {
    const states = statesOf(BARE, FIRST_DAY);
    states.seenOn[7] = FIRST_DAY + 2;
    const { ground, fallen } = bringForward(level(30), states, changeOver(daily(0, 0, 50)), 0);
    expect(fallen[6]).toBe(255);
    expect(fallen[7]).toBe(0);
    expect(ground).toEqual(states.ground);
  });

  it('一直没看清的格子由给定的日期算起', () => {
    const forward = (unseenSince: number) =>
      bringForward(level(30), statesOf(HIDDEN, 0), changeOver(daily(0, 40, 45)), unseenSince)
        .fallen[6];
    expect(forward(FIRST_DAY)).toBe(255);
    expect(forward(FIRST_DAY + 1)).toBe(0);
  });

  it('化完的积雪改为没有雪', () => {
    const { ground, fallen } = bringForward(
      level(30),
      statesOf(SNOW, FIRST_DAY),
      changeOver(daily(20, 0)),
      0,
    );
    expect([...ground]).toEqual(new Array(size ** 2).fill(BARE));
    expect(Math.max(...fallen)).toBe(0);
  });

  it('离机位越远越少采用，太远处不变', () => {
    const { fallen } = bringForward(
      level(20_000),
      statesOf(BARE, FIRST_DAY),
      changeOver(daily(0, 50)),
      0,
    );
    const middle = Math.floor(size / 2) * size + Math.floor(size / 2);
    expect(fallen[middle]).toBe(255);
    expect(fallen[middle - 1]).toBeGreaterThan(0);
    expect(fallen[middle - 1]).toBeLessThan(255);
    expect(fallen[0]).toBe(0);
  });
});
