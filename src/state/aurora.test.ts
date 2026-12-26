import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { KpSpan } from '../core/aurora/kp.ts';
import { loadKpForecast } from '../data/aurora.ts';
import { kpOf, runAurora } from './aurora.ts';
import { fakeScene } from './fake-scene.ts';

vi.mock('../data/aurora.ts', () => ({ loadKpForecast: vi.fn() }));

const NOW = Date.UTC(2026, 11, 20, 12);
const HOUR_MS = 3_600_000;
const SPAN: KpSpan = { startMs: NOW, endMs: NOW + 3 * HOUR_MS, kp: 4, kind: 'predicted' };
let { scene } = fakeScene();
const show = (aurora: boolean) =>
  scene.setState(({ layers }) => ({ layers: { ...layers, aurora } }));
const settle = () => vi.advanceTimersByTimeAsync(0);

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadKpForecast).mockReset().mockResolvedValue([SPAN]);
  ({ scene } = fakeScene());
  scene.setState({ timeMs: NOW });
  stop = runAurora(scene);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('默认关闭，打开图层才载入预报', async () => {
  await settle();
  expect(loadKpForecast).not.toHaveBeenCalled();
  show(true);
  await settle();
  expect(kpOf(scene.getState())).toEqual({ kp: 4, span: SPAN });
});

it('超出预报的范围时没有极光，手动指定时不受限制', async () => {
  show(true);
  await settle();
  scene.setState({ timeMs: NOW + 30 * 24 * HOUR_MS });
  expect(kpOf(scene.getState())).toBeNull();
  scene.setState({ kp: 7 });
  expect(kpOf(scene.getState())).toEqual({ kp: 7, span: null });
  show(false);
  expect(kpOf(scene.getState())).toBeNull();
});

it('一小时后更新；更新失败时沿用已有的预报', async () => {
  show(true);
  await settle();
  vi.mocked(loadKpForecast).mockRejectedValue(new Error('503'));
  await vi.advanceTimersByTimeAsync(1.3 * HOUR_MS);
  expect(vi.mocked(loadKpForecast).mock.calls.length).toBeGreaterThan(1);
  expect(scene.getState().kpForecast).toEqual({ status: 'ready', items: [SPAN] });
});

it('一开始就未能载入时标为不可用', async () => {
  vi.mocked(loadKpForecast).mockRejectedValue(new Error('503'));
  show(true);
  await settle();
  expect(scene.getState().kpForecast.status).toBe('unavailable');
});
