import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { preloadTerrain } from '../data/terrain.ts';
import { fakeScene } from './fake-scene.ts';
import { runPreload } from './preload.ts';
import { moveTo } from './scene.ts';

vi.mock('../data/terrain.ts', () => ({ preloadTerrain: vi.fn(async () => {}) }));

let { scene } = fakeScene();
const placeAt = (latitude: number) => ({
  name: '测试',
  latitude: latitude * RAD,
  longitude: 103 * RAD,
});
const finishLoading = () =>
  scene.setState((state) => ({
    terrain: { ...state.terrain, status: 'ready', elevationM: 3000 },
    snow: { status: 'ready', items: null },
  }));

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  ({ scene } = fakeScene());
  moveTo(scene, placeAt(31));
  stop = runPreload(scene);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('在附近移动时保留原来的地形，去远处则清空', () => {
  finishLoading();
  moveTo(scene, placeAt(31.05));
  expect(scene.getState().terrain).toMatchObject({ status: 'loading', elevationM: 3000 });
  moveTo(scene, placeAt(32));
  expect(scene.getState().terrain).toMatchObject({ status: 'loading', elevationM: 0 });
});

it('画面需要的内容载完后才预载，每个机位一次', async () => {
  await vi.advanceTimersByTimeAsync(10_000);
  expect(preloadTerrain).not.toHaveBeenCalled();
  finishLoading();
  // 播放时间时状态一直在变，也不影响
  for (let i = 0; i < 20; i++) {
    scene.setState({ timeMs: i });
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(preloadTerrain).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(preloadTerrain).toHaveBeenCalledTimes(1);
  expect(scene.getState().downloads).toEqual({});
});

it('预载途中移动机位，立即停止', async () => {
  let aborted = false;
  vi.mocked(preloadTerrain).mockImplementationOnce((_, signal, onProgress) => {
    onProgress(0.5);
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted = true;
        reject(signal.reason);
      });
    });
  });
  finishLoading();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(scene.getState().downloads.surroundings).toBe(0.25);
  moveTo(scene, placeAt(31.05));
  expect(aborted).toBe(true);
  expect(scene.getState().downloads).toEqual({});
});
