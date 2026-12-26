import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Glance } from '../core/terrain/elevation-map.ts';
import { type GroundLevel, levelWindow, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import { flatSkyline, type Outlook, STANDING } from '../core/terrain/skyline.ts';
import { loadTerrain } from '../data/terrain.ts';
import { fakeScene } from './fake-scene.ts';
import { isLookSettled, moveTo, type Place, siteOf } from './scene.ts';
import { runTerrain } from './terrain.ts';

const imageryFrom = ({ eyeHeightM }: Outlook) => ({ angle: eyeHeightM, tiles: [] });

interface Look {
  /** 由哪一份地形望出去：最近一级窗口的上缘 */
  top: number;
  place: Place;
  outlook: Outlook;
  withImagery: boolean;
  finish(): void;
  fail(): void;
}
/** 逐次放行的计算 */
let looks: Look[] = [];

vi.mock('../data/terrain.ts', () => ({
  loadTerrain: vi.fn(),
  Lookout: class {
    constructor(private readonly levels: GroundLevel[]) {}
    look(place: Place, outlook: Outlook, withImagery: boolean) {
      return new Promise<Glance>((resolve, reject) => {
        looks.push({
          top: this.levels[0].top,
          place,
          outlook,
          withImagery,
          finish: () =>
            resolve({
              elevationM: 50,
              skyline: flatSkyline(outlook),
              imagery: withImagery ? imageryFrom(outlook) : null,
            }),
          fail: () => reject(new Error('测试')),
        });
      });
    }
    dispose() {}
  },
}));

let { scene } = fakeScene();
let stop: () => void;
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
/** 放行最早的一次计算 */
const finishLook = async () => {
  looks.shift()?.finish();
  await settle();
};
const high = (eyeHeightM: number): Outlook => ({ eyeHeightM, refraction: true });
/** 由最初的机位向北走开 */
const north = (distanceM: number) => {
  const { place } = fakeScene().scene.getState();
  return { ...place, latitude: place.latitude + distanceM / 6.36e6 };
};
const levelsAt = ({ latitude, longitude }: Place) => [
  { ...levelWindow(latitude, longitude, NEAREST_ZOOM), groundElevationM: 50 } as GroundLevel,
];

beforeEach(() => {
  looks = [];
  vi.stubGlobal('window', new EventTarget());
  // 内容来自 Worker，都是副本
  vi.mocked(loadTerrain).mockImplementation(async ({ outlook, latitude, longitude }) => ({
    elevationM: 50,
    levels: levelsAt({ name: '', latitude, longitude }),
    raisedPeaks: 0,
    outlook: { ...outlook },
    skyline: flatSkyline(outlook),
    imagery: imageryFrom(outlook),
  }));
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
  await finishLook();
  const { terrain } = scene.getState();
  expect(terrain.outlook.eyeHeightM).toBe(100);
  expect(terrain.ground?.levels).toBe(levels);
  expect(siteOf(scene.getState()).elevationM).toBe(150);
  expect(loadTerrain).toHaveBeenCalledTimes(1);
});

it('拖动时逐次取最新的高度，停下来才换影像', async () => {
  await settle();
  for (const eyeHeightM of [10, 20, 30]) scene.setState({ outlook: high(eyeHeightM) });
  expect(looks).toHaveLength(1);
  await finishLook();
  expect(scene.getState().terrain.outlook.eyeHeightM).toBe(10);
  expect(scene.getState().terrain.ground?.imagery.angle).toBe(STANDING.eyeHeightM);
  await finishLook();
  expect(looks).toHaveLength(0);
  expect(scene.getState().terrain.outlook.eyeHeightM).toBe(30);
  expect(scene.getState().terrain.ground?.imagery.angle).toBe(30);
});

it('走开几步不重新载入，停下来才算停当', async () => {
  await settle();
  const { home } = scene.getState();
  moveTo(scene, north(20), true);
  moveTo(scene, north(40), true);
  expect(looks).toHaveLength(1);
  await finishLook();
  await finishLook();
  const walked = scene.getState();
  expect(walked.terrain.place).toBe(walked.place);
  expect(isLookSettled(walked)).toBe(false);
  moveTo(scene, walked.place);
  expect(looks.map(({ withImagery }) => withImagery)).toEqual([true]);
  await finishLook();
  expect(isLookSettled(scene.getState())).toBe(true);
  expect(scene.getState().home).toBe(home);
  expect(loadTerrain).toHaveBeenCalledTimes(1);
});

it('走远以后在后台重新载入，其间照常望出去；换上时已站在此刻的位置', async () => {
  await settle();
  const first = scene.getState().terrain.ground;
  let arrive = () => {};
  const loadNow = vi.mocked(loadTerrain).getMockImplementation();
  vi.mocked(loadTerrain).mockImplementationOnce(async (...request) => {
    await new Promise<void>((resolve) => {
      arrive = resolve;
    });
    if (!loadNow) throw new Error('没有替身');
    return loadNow(...request);
  });
  moveTo(scene, north(400), true);
  expect(scene.getState().terrain).toMatchObject({ status: 'loading', ground: first });
  await finishLook();
  moveTo(scene, north(420), true);
  await finishLook();
  expect(scene.getState().terrain.place).toBe(scene.getState().place);
  moveTo(scene, north(440), true);
  arrive();
  await settle();
  // 旧地形上的一次还没有看完，新地形上的已经开始
  expect(looks).toHaveLength(2);
  expect(looks[1].top).not.toBe(looks[0].top);
  expect(scene.getState().terrain.ground).toBe(first);
  looks[1].finish();
  await settle();
  const { terrain, place } = scene.getState();
  expect(terrain.status).toBe('ready');
  expect(terrain.ground).not.toBe(first);
  expect(terrain.place).toBe(place);
});

it('移到现有地形够不着的地方，新的到了以后才看', async () => {
  await settle();
  moveTo(scene, north(5_000));
  scene.setState({ outlook: high(80) });
  expect(looks).toHaveLength(0);
  await settle();
  expect(looks).toHaveLength(1);
  await finishLook();
  expect(isLookSettled(scene.getState())).toBe(true);
});

it('重算失败时退回原来的高度', async () => {
  await settle();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  scene.setState({ outlook: high(80) });
  looks.shift()?.fail();
  await settle();
  expect(scene.getState().outlook).toBe(STANDING);
  expect(looks).toHaveLength(0);
});
