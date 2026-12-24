import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Terrain } from '../core/terrain/elevation-map.ts';
import { flatSkyline, type Outlook, STANDING } from '../core/terrain/skyline.ts';
import { loadTerrain, lookAgain } from '../data/terrain.ts';
import { fakeScene } from './fake-scene.ts';
import { isLookSettled, moveTo, siteOf } from './scene.ts';
import { runTerrain } from './terrain.ts';

const imageryFrom = ({ eyeHeightM }: Outlook) => ({ angle: eyeHeightM, tiles: [] });
/** 内容来自 Worker，都是副本 */
const vistaFrom = (outlook: Outlook) => ({
  outlook: { ...outlook },
  skyline: flatSkyline(outlook),
  imagery: imageryFrom(outlook),
});
/** 逐次放行的计算 */
let finish: (() => void)[] = [];

vi.mock('../data/terrain.ts', () => ({ loadTerrain: vi.fn(), lookAgain: vi.fn() }));

let { scene } = fakeScene();
let stop: () => void;
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const high = (eyeHeightM: number): Outlook => ({ eyeHeightM, refraction: true });

beforeEach(() => {
  finish = [];
  vi.stubGlobal('window', new EventTarget());
  vi.mocked(loadTerrain).mockImplementation(async ({ outlook }) => {
    const terrain: Terrain = { elevationM: 50, levels: [], raisedPeaks: 0, ...vistaFrom(outlook) };
    return terrain;
  });
  vi.mocked(lookAgain).mockImplementation(
    (_, __, outlook) =>
      new Promise((resolve) => {
        finish.push(() => resolve(vistaFrom(outlook)));
      }),
  );
  ({ scene } = fakeScene());
  stop = runTerrain(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('改变高度时不重新载入地形，算好之前仍是原来的画面', async () => {
  await settle();
  expect(isLookSettled(scene.getState())).toBe(true);
  const { levels } = scene.getState().terrain.ground ?? {};
  scene.setState({ outlook: high(100) });
  expect(scene.getState().terrain.outlook).toBe(STANDING);
  expect(isLookSettled(scene.getState())).toBe(false);
  finish.shift()?.();
  await settle();
  const { terrain } = scene.getState();
  expect(terrain.outlook.eyeHeightM).toBe(100);
  expect(terrain.ground?.levels).toBe(levels);
  expect(siteOf(scene.getState()).elevationM).toBe(150);
  expect(loadTerrain).toHaveBeenCalledTimes(1);
});

it('拖动时逐次取最新的高度，停下来才换影像', async () => {
  await settle();
  for (const eyeHeightM of [10, 20, 30]) scene.setState({ outlook: high(eyeHeightM) });
  expect(lookAgain).toHaveBeenCalledTimes(1);
  finish.shift()?.();
  await settle();
  expect(scene.getState().terrain.outlook.eyeHeightM).toBe(10);
  expect(scene.getState().terrain.ground?.imagery.angle).toBe(STANDING.eyeHeightM);
  finish.shift()?.();
  await settle();
  expect(lookAgain).toHaveBeenCalledTimes(2);
  expect(scene.getState().terrain.outlook.eyeHeightM).toBe(30);
  expect(scene.getState().terrain.ground?.imagery.angle).toBe(30);
});

it('在附近移动、新地形还没有到时改变高度，到了以后才看', async () => {
  await settle();
  const { place } = scene.getState();
  moveTo(scene, { ...place, latitude: place.latitude + 1e-4 });
  scene.setState({ outlook: high(80) });
  expect(lookAgain).not.toHaveBeenCalled();
  await settle();
  expect(lookAgain).toHaveBeenCalledTimes(1);
  finish.shift()?.();
  await settle();
  expect(isLookSettled(scene.getState())).toBe(true);
});

it('重算失败时退回原来的高度', async () => {
  await settle();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(lookAgain).mockRejectedValueOnce(new Error('测试'));
  scene.setState({ outlook: high(80) });
  await settle();
  expect(scene.getState().outlook).toBe(STANDING);
  expect(lookAgain).toHaveBeenCalledTimes(1);
});
