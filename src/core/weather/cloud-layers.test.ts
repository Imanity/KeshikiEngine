import { expect, it } from 'vitest';
import { cloudDepths, cloudRises, cloudsFrom, weatherAround } from './cloud-layers.ts';
import type { Weather } from './forecast.ts';

const weatherOf = (others: Partial<Weather>): Weather => ({
  cover: [1, 0.4, 0],
  lowCloud: { baseM: 1800, topM: 2500, extinction: 0.03, fog: 0 },
  drift: [
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  wind: null,
  humidity: null,
  visibilityM: 300,
  rainMmH: 2,
  snowCmH: null,
  aerosolDepth: null,
  dustShare: 0,
  groundM: 0,
  ...others,
});

it('在低云之上：头顶没有低云，地面的雾在脚下，雨雪只剩中云落下的', () => {
  const weather = weatherAround(weatherOf({}), 3000);
  expect(weather.visibilityM).toBeNull();
  expect(weather.rainMmH).toBeCloseTo(0.8);
  const { cover, slab } = cloudsFrom(weather, 3000);
  expect(cover).toEqual([0, 0.4, 0]);
  expect(slab).toMatchObject({ baseM: -1200, topM: -500, cover: 1 });
});

it('在低云之中：头顶的云只剩到云顶为止的一段，不用地面的能见度', () => {
  const weather = weatherAround(weatherOf({}), 2400);
  expect(weather.visibilityM).toBeNull();
  expect(weather.rainMmH).toBe(2);
  const { cover, depths, rises } = cloudsFrom(weather, 2400);
  expect(cover[0]).toBe(1);
  expect(depths[0]).toBeCloseTo(0.03 * 100);
  expect(rises[0]).toBeLessThan(0.05);
});

it('在低云之下：云底用推出的高度，天气不变', () => {
  const weather = weatherOf({});
  expect(weatherAround(weather, 500)).toBe(weather);
  expect(cloudsFrom(weather, 500).rises[0]).toBeCloseTo(1.3);
});

it('高度不明时按典型高度画', () => {
  const weather = weatherOf({ lowCloud: null });
  expect(weatherAround(weather, 3000)).toBe(weather);
  expect(cloudsFrom(weather, 3000)).toEqual({
    cover: weather.cover,
    rises: cloudRises(3000),
    depths: cloudDepths(1),
    slab: null,
    falling: 1,
  });
});

it('零散的云挡不住同高度的山，地面的雾则处处都有', () => {
  const immersion = (cover: number, fog: number) =>
    cloudsFrom(
      weatherOf({
        cover: [cover, 0, 0],
        lowCloud: { baseM: 1800, topM: 2500, extinction: 0.03, fog },
      }),
      2000,
    ).slab?.cover;
  expect(immersion(0.2, 0)).toBe(0);
  expect(immersion(0.6, 0)).toBeCloseTo(0.5);
  expect(immersion(0.9, 0)).toBe(1);
  expect(immersion(0.2, 1)).toBe(1);
});
