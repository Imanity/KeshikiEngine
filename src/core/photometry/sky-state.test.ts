import { expect, it } from 'vitest';
import type { Weather } from '../weather/forecast.ts';
import { AEROSOL_SCALE_HEIGHT_M } from './atmosphere.ts';
import { skyStateAt } from './sky-state.ts';

const WEATHER: Weather = {
  groundM: 1600,
  cover: [1, 0, 0],
  lowCloud: { baseM: 1800, topM: 2500, extinction: 0.03, fog: 0 },
  drift: [
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  wind: null,
  humidity: null,
  visibilityM: 300,
  rainMmH: 0,
  snowCmH: 0,
  aerosolDepth: 0.2,
  dustShare: 0,
};
const NOON = Date.UTC(2026, 11, 22, 5);
const stateAt = (elevationM: number, weather: Partial<Weather> = {}) =>
  skyStateAt(NOON, { latitude: 0.515, longitude: 1.803, elevationM }, null, {
    ...WEATHER,
    ...weather,
  });

it('气溶胶的总量对应预报格点的地面，更高处按标高递减', () => {
  const plain = { lowCloud: null, visibilityM: null };
  const [ground, summit] = [1600, 3000].map((m) => stateAt(m, plain).atmosphere.aerosol[1]);
  // 550 nm 的光学厚度 0.2 约合 0.22 等，绿光波段相近
  expect(ground).toBeGreaterThan(0.18);
  expect(ground).toBeLessThan(0.26);
  expect(summit / ground).toBeCloseTo(Math.exp(-1400 / AEROSOL_SCALE_HEIGHT_M), 5);
});

it('沙尘天的天光不因太阳恰好在取样的方位附近而骤增', () => {
  const dusty = { lowCloud: null, cover: [0, 0, 0] as Weather['cover'], visibilityM: null };
  const skylights = Array.from({ length: 12 }, (_, i) => {
    const { bodies, lighting } = skyStateAt(
      NOON + (i - 6) * 1_200_000,
      { latitude: 0.515, longitude: 1.803, elevationM: 1600 },
      null,
      { ...WEATHER, ...dusty, aerosolDepth: 1.5, dustShare: 1 },
    );
    return lighting.skylight[1] / bodies.Sun.apparent[2];
  });
  expect(Math.max(...skylights) / Math.min(...skylights)).toBeLessThan(1.5);
});

it('山顶在低云之上时照得到太阳，也不受地面浓雾影响；山腰与山下则相反', () => {
  const [summit, valley] = [stateAt(3000), stateAt(1650)];
  expect(summit.lighting.sunlight[1]).toBeGreaterThan(5e4);
  expect(valley.lighting.sunlight[1]).toBeLessThan(500);
  expect(summit.atmosphere.haze[1]).toBeLessThan(1e-4);
  expect(valley.atmosphere.haze[1]).toBeGreaterThan(1e-2);
});
