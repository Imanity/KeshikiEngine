import { expect, it } from 'vitest';
import { type CloudLevel, inferLowCloud, standingOf } from './low-cloud.ts';

const levelsOf = (...pairs: [heightM: number, percent: number][]): CloudLevel[] =>
  pairs.map(([heightM, percent]) => ({ heightM, cover: percent / 100 }));

/** 2026-12-22 03Z 的峨眉山，取自 Open-Meteo；格点的地面海拔 1615 m */
const EMEI = levelsOf(
  [206, 10],
  [413, 17],
  [625, 23],
  [841, 27],
  [1062, 31],
  [1519, 37],
  [1997, 100],
  [3048, 0],
  [4311, 0],
);
const FOGGY = { elevationM: 1615, visibilityM: 460, humidity: 0.94 };
const CLEAR = { elevationM: 1615, visibilityM: 24_000, humidity: 0.94 };

it('峨眉的云海：云顶在满云与无云的等压面正中，金顶在云上', () => {
  const low = inferLowCloud(1, EMEI, FOGGY);
  if (!low) throw new Error('没有推出低云');
  expect(low.topM).toBeCloseTo((1997 + 3048) / 2);
  // 地面能见度 460 m，云雾一直接到地面
  expect(low.fog).toBe(1);
  expect(low.extinction).toBeCloseTo(3.912 / 460, 2);
  expect(standingOf(low, 3077)).toBe('above');
  expect(standingOf(low, 1700)).toBe('inside');
  expect(standingOf(low, 0)).toBe('inside');
});

it('地面没有雾时，云底在地面与有云的等压面之间，不看地面以下的外推值', () => {
  const low = inferLowCloud(1, EMEI, CLEAR);
  expect(low?.baseM).toBeCloseTo((1615 + 1997) / 2);
  expect(low?.fog).toBe(0);
  expect(low && standingOf(low, 1700)).toBe('below');
});

it('只有地面起雾时是一层薄雾，雾顶在最低的等压面之下', () => {
  // 2027-01-02 12Z 的河口湖，格点的地面海拔约 1100 m
  const levels = levelsOf([997, 0], [1447, 0], [1920, 0], [2949, 0]);
  const low = inferLowCloud(0.86, levels, { elevationM: 1100, visibilityM: 520, humidity: 0.96 });
  expect(low?.fog).toBe(1);
  expect(low?.topM).toBeCloseTo((1100 + 1447) / 2);
});

it('地面起雾而高处另有云层时，以高处的云为准', () => {
  const levels = levelsOf([200, 0], [800, 0], [1500, 100], [2000, 100], [3000, 0]);
  const low = inferLowCloud(1, levels, { elevationM: 0, visibilityM: 500, humidity: 0.98 });
  expect(low?.baseM).toBeCloseTo(1150);
  expect(low?.topM).toBeCloseTo(2500);
});

it.each([
  // 2026-12-24 20Z 的峨眉山：预报低云 98%，各等压面上却几乎无云
  ['两种云量互相矛盾', 0.98, levelsOf([1605, 0], [2088, 0], [3127, 7], [4346, 0]), CLEAR],
  ['几乎没有低云', 0.03, EMEI, FOGGY],
  ['云只在低云的高度以上', 0.9, levelsOf([2000, 0], [3000, 10], [4300, 100], [5700, 0]), CLEAR],
  ['缺少等压面的数据', 1, [], CLEAR],
  ['看不到云顶', 1, levelsOf([2000, 100], [3000, 100]), CLEAR],
])('%s时不作推断', (_, cover, levels, surface) => {
  expect(inferLowCloud(cover, levels, surface)).toBeNull();
});

it('能见度低而空气干燥，是霾而不是雾', () => {
  const levels = levelsOf([200, 0], [800, 0], [1500, 0]);
  const haze = { elevationM: 0, visibilityM: 800, humidity: 0.6 };
  expect(inferLowCloud(1, levels, haze)).toBeNull();
});
