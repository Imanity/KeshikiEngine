import { expect, it } from 'vitest';
import { atmosphereAt, extinctionOf, particlesOf } from '../photometry/atmosphere.ts';
import { cloudsFrom, weatherAround } from './cloud-layers.ts';
import { type WeatherSettings, weatherFrom } from './manual-weather.ts';

const settings: WeatherSettings = {
  cover: [1, 0.4, 0],
  lowCloudM: [1500, 2000],
  rainMmH: 4,
  snowCmH: 0,
  visibilityM: 8000,
  windMps: 5,
  windFromDeg: 270,
};

it('西风吹向正东', () => {
  const [east, north] = weatherFrom(settings).wind ?? [];
  expect(east).toBeCloseTo(5);
  expect(north).toBeCloseTo(0);
});

it('机位高于所设的云顶时，低云成为脚下的云海，雨只剩中云落下的', () => {
  const around = weatherAround(weatherFrom(settings), 2500);
  expect(around.rainMmH).toBeCloseTo(1.6);
  const { cover, slab } = cloudsFrom(around, 2500);
  expect(cover[0]).toBe(0);
  expect(slab).toMatchObject({ cover: 1, baseM: -1000, topM: -500 });
});

it('没有低云时，所设的高度不起作用', () => {
  expect(weatherFrom({ ...settings, cover: [0, 0.4, 0] }).lowCloud).toBeNull();
});

it('能见度低于 5 km 时，雾由地面直到所设的云顶，高处看去是雾海', () => {
  const misty = weatherFrom({ ...settings, cover: [0, 0, 0], visibilityM: 800 });
  expect(misty.lowCloud).toMatchObject({ topM: 2000, fog: 1, extinction: extinctionOf(800) });
  expect(cloudsFrom(weatherAround(misty, 1000), 1000).slab?.cover).toBe(1);
  expect(cloudsFrom(weatherAround(misty, 2500), 2500)).toMatchObject({
    cover: [0, 0, 0],
    slab: { cover: 1 },
  });
});

it('此外天空与远山一同变浑，近地面的衰减与所设的能见度相符', () => {
  for (const visibilityM of [15_000, 30_000, 80_000]) {
    const { aerosolDepth, groundM } = weatherFrom({ ...settings, visibilityM });
    expect(groundM).toBeNull();
    const { haze } = atmosphereAt(0, particlesOf(aerosolDepth ?? 0, 0, 0));
    expect(haze[1] / extinctionOf(visibilityM)).toBeCloseTo(1, 1);
  }
});
