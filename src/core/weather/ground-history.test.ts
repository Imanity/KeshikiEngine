import { describe, expect, it } from 'vitest';
import type { ForecastReply } from './forecast.ts';
import {
  coverOf,
  FRESH_SNOW,
  freshSnowDepths,
  freshSnowLine,
  parseGroundHistory,
  wetnessAt,
} from './ground-history.ts';

const HOUR_MS = 3_600_000;
const HOURS = 48;
type Values = number | null | ((hour: number) => number | null);

/** 两天的逐时数据，默认阴冷无雨 */
function historyOf(fields: Record<string, Values>, elevation = 1000) {
  const values: Record<string, Values> = {
    rain: 0,
    showers: 0,
    snowfall: 0,
    temperature_2m: 0,
    freezing_level_height: 1000,
    et0_fao_evapotranspiration: 0,
    ...fields,
  };
  const series = Object.entries(values).map(([id, value]) => [
    id,
    Array.from({ length: HOURS }, (_, i) => (typeof value === 'function' ? value(i) : value)),
  ]);
  const time = Array.from({ length: HOURS }, (_, i) => i * 3600);
  const hourly = { time, ...Object.fromEntries(series) } as ForecastReply['hourly'];
  return parseGroundHistory({ elevation, hourly });
}
const at = (hour: number) => hour * HOUR_MS;
const row = (elevationM: number) => elevationM / FRESH_SNOW.stepM;

describe('地面的干湿', () => {
  /** 第 10 个整点之前的一小时下了雨，此后每小时蒸发 0.3 mm，约为夏日的白天 */
  const shower = historyOf({
    rain: (hour) => (hour === 10 ? 5 : 0),
    et0_fao_evapotranspiration: (hour) => (hour > 10 ? 0.3 : 0),
  });

  it('下雨后全湿，雨停后逐渐变干', () => {
    expect(wetnessAt(shower, at(9))).toBe(0);
    expect(wetnessAt(shower, at(10))).toBeCloseTo(1);
    const later = [11, 13, 15, 17, 19].map((hour) => wetnessAt(shower, at(hour)));
    expect(later).toEqual([...later].sort((a, b) => b - a));
    // 存水的上限为 1 mm，要蒸发 3 mm 才会全干
    expect(wetnessAt(shower, at(20))).toBeCloseTo(0, 5);
    expect(wetnessAt(shower, at(19))).toBeGreaterThan(0);
  });

  it('整点之间线性插值，数据以外为 0', () => {
    expect(wetnessAt(shower, at(9.5))).toBeCloseTo(0.5);
    expect(wetnessAt(shower, at(-1))).toBe(0);
    expect(wetnessAt(shower, at(HOURS))).toBe(0);
  });

  it('没有蒸发时一直潮湿；小雨只打湿一部分', () => {
    const drizzle = historyOf({ rain: (hour) => (hour === 10 ? 0.125 : 0) });
    expect(wetnessAt(drizzle, at(10))).toBeCloseTo(0.25);
    expect(wetnessAt(drizzle, at(40))).toBeCloseTo(0.25);
  });
});

describe('影像之后的新雪', () => {
  /** 第 10 至 20 个整点之间下雨，共 10 mm，零度层在 2350 m，雪线因此约为 2050 m */
  const storm = historyOf({
    rain: (hour) => (hour > 10 && hour <= 20 ? 1 : 0),
    temperature_2m: 9,
    freezing_level_height: 2350,
  });

  it('零度层以下 200–400 m 由雪变成雨', () => {
    const depths = freshSnowDepths(storm, at(10), at(20)) ?? [];
    expect(depths[row(1800)]).toBe(0);
    expect(depths[row(3000)]).toBeCloseTo(7);
    // 盖住一半地面的海拔，比雪线略低或略高
    expect(freshSnowLine(depths)).toBeGreaterThan(1950);
    expect(freshSnowLine(depths)).toBeLessThan(2150);
  });

  it('只计影像拍摄之后、所看的时刻之前的', () => {
    expect(freshSnowDepths(storm, at(20), at(40))).toBeNull();
    expect(freshSnowDepths(storm, at(0), at(10))).toBeNull();
    expect(freshSnowDepths(storm, at(15), at(40))?.[row(4500)]).toBeCloseTo(3.5);
    expect(freshSnowDepths(storm, at(12.5), at(14))?.[row(4500)]).toBeCloseTo(1.05);
  });

  it('气温在零度以上时逐渐融化', () => {
    const thaw = historyOf({
      snowfall: (hour) => (hour === 1 ? 7 : 0),
      temperature_2m: (hour) => (hour > 1 ? 6 : 0),
      freezing_level_height: 1000,
    });
    // 每天每度 4 mm：一天化掉 24 mm 中的 10 mm 只需 10 小时
    const depthAt = (hour: number, elevationM: number) =>
      freshSnowDepths(thaw, at(0), at(hour))?.[row(elevationM)] ?? 0;
    // 1050 m 处为 5.675 °C
    expect(depthAt(6, 1050)).toBeCloseTo(7 - 0.7 * 5 * 5.675 * (4 / 24));
    expect(depthAt(30, 1050)).toBe(0);
    // 再高 1000 m 便在零度以下
    expect(depthAt(30, 2100)).toBeCloseTo(7);
  });

  it('预报在格点处报的是雪或雨时，以它为准', () => {
    // 部分模式在寒冷时把零度层记为 0，也可能在下雪时高出地面不少
    const snowing = historyOf({ snowfall: 1, freezing_level_height: 1800, temperature_2m: -1 });
    expect(freshSnowDepths(snowing, at(0), at(10))?.[row(1050)]).toBeCloseTo(10);
    const raining = historyOf({ rain: 1, freezing_level_height: 0, temperature_2m: 0 });
    expect(freshSnowDepths(raining, at(0), at(10))?.[row(900)]).toBe(0);
  });

  it('没有零度层时，各处都按格点处的雨雪', () => {
    const unknown = historyOf({ snowfall: 1, freezing_level_height: null, temperature_2m: -9 });
    expect(freshSnowDepths(unknown, at(0), at(10))?.[row(450)]).toBeCloseTo(10);
  });
});

it('薄雪盖不住地面，十来厘米便全白', () => {
  expect(coverOf(0)).toBe(0);
  expect(coverOf(1)).toBeLessThan(0.3);
  expect(coverOf(10)).toBeGreaterThan(0.95);
  expect(freshSnowLine(Array(FRESH_SNOW.rows).fill(0.1))).toBeNull();
  expect(freshSnowLine(Array(FRESH_SNOW.rows).fill(9))).toBe(0);
});
