import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Forecast } from '../core/weather/forecast.ts';
import { loadSwell } from '../data/swell.ts';
import type { Water } from '../data/water.ts';
import { fakeScene } from './fake-scene.ts';
import { runSwell, swellOf } from './swell.ts';

vi.mock('../data/swell.ts', () => ({ loadSwell: vi.fn() }));

const NOW = Date.UTC(2026, 11, 20);
const SWELL = { heightM: 2, periodS: 12, toward: 0 };
const online = new EventTarget();
const settle = () => new Promise((resolve) => setTimeout(resolve));

let { scene } = fakeScene();
let stop: () => void;
const sea = (metersNorth: number) => {
  const { latitude, longitude } = scene.getState().home;
  return { sea: { latitude: latitude + metersNorth / 6_371_000, longitude } } as Water;
};
const ready = (water: Water) => {
  scene.setState({ water: { status: 'ready', items: water } });
  scene.setState({ forecast: { status: 'ready', items: {} as Forecast } });
};
beforeEach(() => {
  vi.stubGlobal('window', online);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadSwell)
    .mockReset()
    .mockResolvedValue({ startMs: NOW, hours: [SWELL] });
  ({ scene } = fakeScene());
  scene.setState(({ layers }) => ({ timeMs: NOW, layers: { ...layers, weather: true } }));
  stop = runSwell(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('水面与天气都就绪后才载入，只请求一次', async () => {
  scene.setState({ water: { status: 'ready', items: sea(2_000) } });
  expect(loadSwell).not.toHaveBeenCalled();
  scene.setState({ forecast: { status: 'ready', items: {} as Forecast } });
  await settle();
  expect(loadSwell).toHaveBeenCalledTimes(1);
  expect(swellOf(scene.getState())).toEqual(SWELL);
});

it('不显示天气时没有涌浪', async () => {
  ready(sea(2_000));
  await settle();
  scene.setState(({ layers }) => ({ layers: { ...layers, weather: false } }));
  expect(swellOf(scene.getState())).toBeNull();
});

it('离海很远时不请求', async () => {
  ready(sea(60_000));
  await settle();
  expect(loadSwell).not.toHaveBeenCalled();
  expect(scene.getState().swell).toEqual({ status: 'ready', items: null });
});

it('换到远处时清除原来的涌浪', async () => {
  ready(sea(2_000));
  await settle();
  const { home } = scene.getState();
  scene.setState({ home: { ...home, latitude: home.latitude + 0.1 } });
  expect(scene.getState().swell).toEqual({ status: 'loading', items: null });
});

it('未能载入时标为不可用，恢复联网后重试', async () => {
  vi.mocked(loadSwell).mockRejectedValueOnce(new Error('503'));
  ready(sea(2_000));
  await settle();
  expect(scene.getState().swell.status).toBe('unavailable');
  online.dispatchEvent(new Event('online'));
  await settle();
  expect(scene.getState().swell.status).toBe('ready');
});
