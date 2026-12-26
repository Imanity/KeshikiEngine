import { beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { SEASON_SIZE, seasonWindows } from '../core/terrain/season-colors.ts';
import { readRaster } from './geotiff.ts';
import { collectColors } from './season-scenes.ts';
import { findScenes, type Scene } from './sentinel.ts';

vi.mock('./geotiff.ts', () => ({ readRaster: vi.fn() }));
vi.mock('./sentinel.ts', async (original) => ({ ...(await original()), findScenes: vi.fn() }));

const DAY_MS = 86_400_000;
const [PLANTS, SNOW] = [4, 11];
const TARGET = 200;
const areas = seasonWindows(31 * RAD, 105 * RAD)
  .slice(0, 1)
  .map((window) => ({ window, wanted: new Uint8Array(SEASON_SIZE ** 2).fill(1) }));
const EVERYWHERE: Scene['bbox'] = [103, 29, 107, 33];

const sceneOn = (day: number, cloudPercent = 0, bbox = EVERYWHERE): Scene => ({
  url: `${day}/${bbox[0]}/kinds`,
  colorUrl: `${day}/${bbox[0]}/colors`,
  cloudPercent,
  dayMs: day * DAY_MS,
  bbox,
  zone: 48,
  south: false,
});

/** 各天的影像全是同一类地物；没有列出的都是植被 */
function offer(scenes: Scene[], kinds: Record<number, number> = {}) {
  vi.mocked(findScenes).mockImplementation(async (_, fromMs, toMs) =>
    scenes.filter(({ dayMs }) => dayMs > fromMs && dayMs <= toMs),
  );
  vi.mocked(readRaster).mockImplementation(async (url) => {
    const kind = kinds[Number.parseInt(url, 10)] ?? PLANTS;
    const raster = { westM: -4e6, northM: 8e6, spacingM: 4e6, width: 3, height: 3 };
    return { ...raster, pixels: new Uint8Array(url.endsWith('colors') ? 27 : 9).fill(kind) };
  });
}
const collect = async () => {
  const days = await collectColors(areas, TARGET * DAY_MS, () => {});
  return days.map(({ dayMs }) => dayMs / DAY_MS);
};
beforeEach(() => {
  vi.mocked(findScenes).mockClear();
  vi.mocked(readRaster).mockReset();
});

it('取日期最近、云最少的两天', async () => {
  offer([sceneOn(199, 60), sceneOn(195), sceneOn(207), sceneOn(185)]);
  expect(await collect()).toEqual([195, 207]);
});

it('看不清时逐日增加，雪一直盖着时往前找到下雪之前', async () => {
  offer([sceneOn(199), sceneOn(198), sceneOn(190), sceneOn(150)], {
    199: SNOW,
    198: SNOW,
    190: SNOW,
  });
  expect((await collect()).at(-1)).toBe(150);
});

it('最多五天，不会一直找下去', async () => {
  const days = [199, 198, 197, 196, 195, 194, 193];
  offer(
    days.map((day) => sceneOn(day)),
    Object.fromEntries(days.map((day) => [day, SNOW])),
  );
  expect(await collect()).toHaveLength(5);
});

it('相邻的影像盖不住更多地方时不下载，合起来才够时都下载', async () => {
  offer([sceneOn(199), sceneOn(199, 0, [103, 30.9, 107, 33])]);
  await collect();
  expect(readRaster).toHaveBeenCalledTimes(2);

  vi.mocked(readRaster).mockClear();
  offer([sceneOn(199, 0, [103, 29, 105, 33]), sceneOn(199, 0, [105, 29, 107, 33])]);
  await collect();
  expect(readRaster).toHaveBeenCalledTimes(4);
});

it('已经看清大半时不再往前找，也不为补上一点点而下载颜色', async () => {
  // 第一天只拍到西边六成；第二天整景都是雪
  offer([sceneOn(199, 0, [103, 29, 105.05, 33]), sceneOn(190), sceneOn(150)], { 190: SNOW });
  await collect();
  const files = vi.mocked(readRaster).mock.calls.map(([url]) => url);
  expect(files).toEqual(['199/103/kinds', '190/103/kinds', '199/103/colors']);
  expect(findScenes).toHaveBeenCalledTimes(1);
});

it('地面全被雪盖住的影像，不下载颜色', async () => {
  offer([sceneOn(199)], { 199: SNOW });
  await collect();
  const files = vi.mocked(readRaster).mock.calls.map(([url]) => url);
  expect(files).toEqual(['199/103/kinds']);
});

it('没有影像时结果为空', async () => {
  offer([]);
  expect(await collect()).toEqual([]);
});
