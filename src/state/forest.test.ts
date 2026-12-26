import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Forest } from '../core/forest/forest.ts';
import { flatSkyline, STANDING } from '../core/terrain/skyline.ts';
import { type Grown, loadForest } from '../data/forest.ts';
import { fakeScene } from './fake-scene.ts';
import { runForest } from './forest.ts';
import type { Ground } from './scene.ts';

vi.mock('../data/forest.ts', () => ({ loadForest: vi.fn() }));

const FOREST = { surface: { zoom: 14 }, heightM: 20 } as unknown as Forest;
const WOODED = flatSkyline(STANDING);
const GROWN: Grown = { forest: FOREST, glance: { elevationM: 1500, skyline: WOODED } };
/** 由近到远两级，其中的高程与测试无关 */
const levelsOf = () => [{ zoom: 14 }, { zoom: 10 }] as unknown as Ground['levels'];

let { scene } = fakeScene();
let stop: () => void;
let settle = { resolve: (_: Grown | null) => {}, reject: (_: Error) => {} };
const later = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const showTerrain = (levels = levelsOf()) =>
  scene.setState(({ terrain, place, outlook }) => ({
    terrain: {
      ...terrain,
      status: 'ready',
      place,
      outlook,
      skyline: flatSkyline(STANDING),
      ground: { levels, surface: levels, forest: null } as unknown as Ground,
    },
  }));
const finishTown = () =>
  scene.setState({
    buildings: { status: 'ready', items: null },
    roads: { status: 'ready', items: null },
  });
const toggle = (forest: boolean) =>
  scene.setState(({ layers }) => ({ layers: { ...layers, forest } }));
const grow = async () => {
  showTerrain();
  finishTown();
  settle.resolve(GROWN);
  await later();
};

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadForest).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        settle = { resolve, reject };
      }),
  );
  ({ scene } = fakeScene());
  stop = runForest(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('楼与路载入以后才种树，与计入树梢的天际线一起换上', async () => {
  showTerrain();
  expect(loadForest).not.toHaveBeenCalled();
  finishTown();
  expect(loadForest).toHaveBeenCalledTimes(1);
  settle.resolve(GROWN);
  await later();
  const { terrain, forest, downloads } = scene.getState();
  expect(forest).toEqual({ status: 'ready', items: FOREST });
  expect(terrain.skyline).toBe(WOODED);
  expect(terrain.ground?.forest).toBe(FOREST);
  // 最近一级的地面换成抬到林冠的，其余不变
  expect(terrain.ground?.surface).toEqual([FOREST.surface, terrain.ground?.levels[1]]);
  expect(downloads).toEqual({});
});

it('关掉后撤下树木，再打开时不必重新载入', async () => {
  await grow();
  toggle(false);
  const { ground, place } = scene.getState().terrain;
  expect(ground?.forest).toBeNull();
  expect(ground?.surface).toBe(ground?.levels);
  // 天际线中还有树梢，须重新望一眼
  expect(place).toBeNull();
  toggle(true);
  expect(scene.getState().terrain.ground?.forest).toBe(FOREST);
  expect(loadForest).toHaveBeenCalledTimes(1);
});

it('其间去掉了楼高，便在新的地形上重种', async () => {
  showTerrain();
  finishTown();
  const { resolve } = settle;
  const bare = levelsOf();
  showTerrain(bare);
  expect(loadForest).toHaveBeenCalledTimes(2);
  resolve(GROWN);
  await later();
  expect(scene.getState().terrain.ground?.forest).toBeNull();
  settle.resolve(GROWN);
  await later();
  expect(scene.getState().terrain.ground).toMatchObject({ levels: bare, forest: FOREST });
});

it('载不到时照常显示地形，恢复联网后再试', async () => {
  showTerrain();
  finishTown();
  settle.reject(new Error('signal timed out'));
  await later();
  expect(scene.getState().forest).toEqual({ status: 'unavailable', items: null });
  expect(scene.getState().terrain.ground?.forest).toBeNull();
  window.dispatchEvent(new Event('online'));
  expect(loadForest).toHaveBeenCalledTimes(2);
});
