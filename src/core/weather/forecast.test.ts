import { expect, it } from 'vitest';
import { downfall, type ForecastReply, parseForecast, totalCover, weatherAt } from './forecast.ts';

const START_S = 1_800_000_000;
const HOUR_MS = 3_600_000;
const time = [0, 1, 2, 3].map((hour) => START_S + hour * 3600);
const weather: ForecastReply = {
  hourly: {
    time,
    cloud_cover_low: [0, 100, 50, null],
    cloud_cover_mid: [20, 20, 20, null],
    cloud_cover_high: [0, 0, 0, null],
    visibility: [10000, 20000, null, null],
    rain: [0, 1, 0, null],
    showers: [0, 2, 0, null],
    snowfall: [0, 0, 0.7, null],
    wind_speed_10m: [4, 6, 6, null],
    wind_direction_10m: [270, 270, 270, null],
    wind_speed_850hPa: [10, 10, 10, 10],
    wind_direction_850hPa: [270, 270, 270, 270],
    wind_speed_500hPa: [0, 0, 0, 0],
    wind_direction_500hPa: [0, 0, 0, 0],
    wind_speed_300hPa: [20, 20, 20, 20],
    wind_direction_300hPa: [180, 180, 180, 180],
  },
};
const air: ForecastReply = { hourly: { time, aerosol_optical_depth: [0.1, 0.3, null, null] } };

it('逐时数据之间线性插值，云随风移动', () => {
  const at = weatherAt(parseForecast(weather, air, 0), START_S * 1000 + HOUR_MS / 2);
  expect(at?.cover[0]).toBeCloseTo(0.5);
  expect(at?.cover[1]).toBeCloseTo(0.2);
  expect(at?.visibilityM).toBeCloseTo(15000);
  // 西风吹向东
  expect(at?.wind?.[0]).toBeCloseTo(5);
  expect(at?.wind?.[1]).toBeCloseTo(0);
  expect(at?.aerosolDepth).toBeCloseTo(0.2);
  // 西风 10 m/s 半小时向东吹 18 km；南风 20 m/s 向北吹 36 km
  expect(at?.drift[0][0]).toBeCloseTo(18);
  expect(at?.drift[2][1]).toBeCloseTo(36);
});

it('雨雪是前一小时的累计，强度以这一小时的中点为准', () => {
  const forecast = parseForecast(weather, air, 0);
  const at = (hours: number) => weatherAt(forecast, START_S * 1000 + hours * HOUR_MS);
  expect(at(0)?.rainMmH).toBeCloseTo(1.5);
  expect(at(0.5)?.rainMmH).toBeCloseTo(3);
  expect(at(1)?.rainMmH).toBeCloseTo(1.5);
  expect(at(1.5)?.rainMmH).toBeCloseTo(0);
  // 末尾之后没有数据，保持最后一小时的强度
  expect(at(1.5)?.snowCmH).toBeCloseTo(0.7);
  expect(at(2)?.snowCmH).toBeCloseTo(0.7);
});

it('雨雪的稠密程度：没有为 0，零星时介于其间，雪按 7 cm 合 10 mm 水折算', () => {
  expect(downfall({ rainMmH: null, snowCmH: null })).toBe(0);
  expect(downfall({ rainMmH: 0.25, snowCmH: 0 })).toBeCloseTo(0.5);
  expect(downfall({ rainMmH: 0, snowCmH: 0.175 })).toBeCloseTo(0.5);
  expect(downfall({ rainMmH: 8, snowCmH: 1 })).toBe(1);
});

it('末尾没有云量的时段与预报之外都没有结果', () => {
  const forecast = parseForecast(weather, air, 0);
  expect(weatherAt(forecast, START_S * 1000 - 1)).toBeNull();
  expect(weatherAt(forecast, START_S * 1000 + 2 * HOUR_MS)?.cover[0]).toBeCloseTo(0.5);
  expect(weatherAt(forecast, START_S * 1000 + 2.5 * HOUR_MS)).toBeNull();
});

it('缺少的气溶胶与能见度保持为空，不以别的数值代替', () => {
  const forecast = parseForecast(weather, null, 0);
  expect(weatherAt(forecast, START_S * 1000)?.aerosolDepth).toBeNull();
  expect(weatherAt(forecast, START_S * 1000 + 1.5 * HOUR_MS)?.visibilityM).toBeNull();
});

it('总云量按各层随机重叠计算', () => {
  expect(totalCover([0.5, 0.5, 0])).toBeCloseTo(0.75);
  expect(totalCover([1, 0.2, 0])).toBe(1);
});
