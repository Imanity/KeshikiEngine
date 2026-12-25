import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Forecast } from '../core/weather/forecast.ts';
import { loadForecast, loadPastCover } from '../data/weather.ts';
import { fakeScene } from './fake-scene.ts';
import { runWeather, weatherOf } from './weather.ts';

vi.mock('../data/weather.ts', () => ({ loadForecast: vi.fn(), loadPastCover: vi.fn() }));

const NOON = Date.UTC(2026, 11, 20, 12);
const HOUR_MS = 3_600_000;
/** 云量 cover 的三天预报，自当天零点起 */
const forecastOf = (cover: number): Forecast => ({
  startMs: NOON - 12 * HOUR_MS,
  loadedAtMs: Date.now(),
  hours: Array.from({ length: 72 }, () => ({
    cover: [cover, 0, 0],
    lowCloud: null,
    drift: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    wind: null,
    visibilityM: null,
    rainMmH: null,
    snowCmH: null,
    aerosolDepth: null,
    groundM: 0,
  })),
});
let { scene } = fakeScene();
const place = (name: string) => ({ latitude: 0.5, longitude: 1.8, name });
const showWeather = (weather: boolean) =>
  scene.setState(({ layers }) => ({ layers: { ...layers, weather } }));
const settle = () => vi.advanceTimersByTimeAsync(1000);

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.mocked(loadForecast).mockReset().mockResolvedValue(forecastOf(0.4));
  vi.mocked(loadPastCover)
    .mockReset()
    .mockResolvedValue([Array(504).fill(0)]);
  ({ scene } = fakeScene());
  scene.setState({ timeMs: NOON, place: place('甲') });
  stop = runWeather(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('打开图层后才请求预报，反复开关不重复请求', async () => {
  await settle();
  expect(loadForecast).not.toHaveBeenCalled();
  for (const on of [true, false, true]) {
    showWeather(on);
    await settle();
  }
  expect(loadForecast).toHaveBeenCalledTimes(1);
  expect(weatherOf(scene.getState())?.cover[0]).toBeCloseTo(0.4);
  expect(loadPastCover).not.toHaveBeenCalled();
});

it('换机位后，旧机位迟到的预报不会写回', async () => {
  let arrive = (_: Forecast) => {};
  vi.mocked(loadForecast).mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  showWeather(true);
  showWeather(false);
  scene.setState({ place: place('乙') });
  arrive(forecastOf(0.9));
  await settle();
  expect(scene.getState().forecast.items).toBeNull();
  showWeather(true);
  await settle();
  expect(weatherOf(scene.getState())?.cover[0]).toBeCloseTo(0.4);
});

it('时间超出预报范围时载入往年云量，同一天内只载入一次', async () => {
  showWeather(true);
  await settle();
  const end = NOON + 59 * HOUR_MS;
  // 与预报末尾同一天，但已超出范围
  for (const timeMs of [end - HOUR_MS, end + 0.5 * HOUR_MS, end + 0.7 * HOUR_MS]) {
    scene.setState({ timeMs });
    await settle();
  }
  expect(loadPastCover).toHaveBeenCalledTimes(1);
  showWeather(false);
  scene.setState({ timeMs: end + 48 * HOUR_MS });
  expect(scene.getState().climate.status).toBe('loading');
  showWeather(true);
  await settle();
  expect(loadPastCover).toHaveBeenCalledTimes(2);
});

it('预报不可用时标明，并改用往年云量', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadForecast).mockRejectedValue(new Error('断网'));
  showWeather(true);
  await settle();
  expect(scene.getState().forecast.status).toBe('unavailable');
  expect(weatherOf(scene.getState())).toBeNull();
  expect(scene.getState().climate.status).toBe('ready');
});
