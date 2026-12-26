import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Forecast } from '../core/weather/forecast.ts';
import type { GroundHistory } from '../core/weather/ground-history.ts';
import { type WeatherSettings, weatherFrom } from '../core/weather/manual-weather.ts';
import type { Snow } from '../data/snow.ts';
import { loadForecast, loadPastCover } from '../data/weather.ts';
import { fakeScene } from './fake-scene.ts';
import { freshSnowOf, runWeather, weatherOf, wetnessOf } from './weather.ts';

vi.mock('../data/weather.ts', () => ({ loadForecast: vi.fn(), loadPastCover: vi.fn() }));

const NOON = Date.UTC(2026, 11, 20, 12);
const HOUR_MS = 3_600_000;
/** 云量 cover 的三天预报，自当天零点起 */
const forecastOf = (cover: number): Forecast => ({
  startMs: NOON - 12 * HOUR_MS,
  loadedAtMs: Date.now(),
  thunder: [],
  ground: null,
  hours: Array.from({ length: 72 }, () => ({
    cover: [cover, 0, 0],
    lowCloud: null,
    drift: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    wind: null,
    humidity: null,
    visibilityM: null,
    rainMmH: null,
    snowCmH: null,
    aerosolDepth: null,
    dustShare: 0,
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
  scene.setState({ timeMs: NOON, home: place('甲') });
  stop = runWeather(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const CLEAR: WeatherSettings = {
  cover: [0, 0, 0],
  lowCloudM: [1500, 2000],
  rainMmH: 0,
  snowCmH: 0,
  visibilityM: 20_000,
  windMps: 0,
  windFromDeg: 0,
};

it('手动设置的天气优先于预报，在预报范围之外也有效', async () => {
  showWeather(true);
  await settle();
  const manualWeather = weatherFrom({ ...CLEAR, cover: [0.9, 0, 0] });
  scene.setState({ manualWeather });
  expect(weatherOf(scene.getState())).toBe(manualWeather);
  scene.setState({ timeMs: NOON + 400 * 24 * HOUR_MS });
  expect(weatherOf(scene.getState())).toBe(manualWeather);
  scene.setState({ timeMs: NOON, manualWeather: null });
  expect(weatherOf(scene.getState())?.cover[0]).toBeCloseTo(0.4);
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
  scene.setState({ home: place('乙') });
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

describe('地面的潮湿与新雪', () => {
  /** 当天零点起每小时下 1 mm 的雪，地面半湿 */
  const ground: GroundHistory = {
    startMs: NOON - 12 * HOUR_MS,
    groundM: 1000,
    hours: Array(72).fill({ rainMm: 0, snowMm: 1, freezingM: 0, temperatureC: -5 }),
    wetness: Array(72).fill(0.5),
  };
  /** 影像拍摄于上午六点，画的是当时或往年的积雪 */
  const snowOf = (past: object | null) =>
    ({ toMs: NOON - 6 * HOUR_MS, source: { past } }) as unknown as Snow;
  const showGround = (past: object | null = null) => {
    showWeather(true);
    scene.setState({
      forecast: { status: 'ready', items: { ...forecastOf(0), ground } },
      snow: { status: 'ready', items: snowOf(past) },
    });
  };
  const seen = () => [wetnessOf(scene.getState()), freshSnowOf(scene.getState())?.[10] ?? null];

  it('新雪从影像拍摄时算起', () => {
    showGround();
    const [wetness, depthCm] = seen();
    expect(wetness).toBe(0.5);
    expect(depthCm).toBeCloseTo(6 * 0.7);
  });

  it('手动设置的雨雪各算一小时，此前的新雪仍在', () => {
    showGround();
    scene.setState({ manualWeather: weatherFrom({ ...CLEAR, rainMmH: 0.125, snowCmH: 2 }) });
    const [wetness, depthCm] = seen();
    expect(wetness).toBeCloseTo(0.25);
    expect(depthCm).toBeCloseTo(6 * 0.7 + 2);
    // 画新雪时逐帧比较是否同一份
    expect(freshSnowOf(scene.getState())).toBe(freshSnowOf(scene.getState()));
    showWeather(false);
    expect(seen()).toEqual([0, null]);
  });

  it('不显示天气，或超出预报范围时都没有', () => {
    showGround();
    showWeather(false);
    expect(seen()).toEqual([0, null]);
    showWeather(true);
    scene.setState({ timeMs: NOON + 20 * 24 * HOUR_MS });
    expect(seen()).toEqual([0, null]);
  });

  it('画的是往年同期的积雪，或关闭积雪时，不添新雪', () => {
    showGround({ years: 5 });
    expect(seen()).toEqual([0.5, null]);
    showGround();
    scene.setState(({ layers }) => ({ layers: { ...layers, snow: false } }));
    expect(seen()).toEqual([0.5, null]);
  });
});
