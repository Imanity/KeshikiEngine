import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadSolarFlux } from '../data/solar-flux.ts';
import { fakeScene } from './fake-scene.ts';
import { runSolarFlux, solarFluxOf } from './solar-flux.ts';

vi.mock('../data/solar-flux.ts', () => ({ loadSolarFlux: vi.fn() }));

const NOW = Date.UTC(2026, 11, 20);
const MONTH_MS = 30 * 86_400_000;
const MONTHS = [-1, 1].map((n) => ({
  timeMs: NOW + n * MONTH_MS,
  sfu: 120 + 10 * n,
  predicted: n > 0,
}));
const online = new EventTarget();
const settle = () => new Promise((resolve) => setTimeout(resolve));

let { scene } = fakeScene();
let stop: () => void;
beforeEach(() => {
  vi.stubGlobal('window', online);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadSolarFlux).mockReset().mockResolvedValue(MONTHS);
  ({ scene } = fakeScene());
  scene.setState({ timeMs: NOW });
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('载入后按画面的时间取值', async () => {
  stop = runSolarFlux(scene);
  expect(solarFluxOf(scene.getState())).toBeNull();
  await settle();
  expect(solarFluxOf(scene.getState())).toEqual({ sfu: 120, predicted: true });
});

it('未能载入时标为不可用，恢复联网后重试', async () => {
  vi.mocked(loadSolarFlux).mockRejectedValueOnce(new Error('503'));
  stop = runSolarFlux(scene);
  await settle();
  expect(scene.getState().solarFlux.status).toBe('unavailable');
  online.dispatchEvent(new Event('online'));
  await settle();
  expect(scene.getState().solarFlux.status).toBe('ready');
});
