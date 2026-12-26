import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { windowAround } from '../core/terrain/mercator.ts';
import { BARE, HIDDEN, SNOW } from '../core/terrain/snow-survey.ts';
import { readRaster } from './geotiff.ts';
import { findScenes, parseScene, type Scene } from './sentinel.ts';
import { surveySnow } from './snow-scenes.ts';

vi.mock('./geotiff.ts', () => ({ readRaster: vi.fn() }));
vi.mock('./sentinel.ts', async (original) => ({ ...(await original()), findScenes: vi.fn() }));

const DAY_MS = 86_400_000;
const [BARE_SOIL, CLOUD, SNOWY] = [5, 9, 11];
const window = windowAround(31 * RAD, 103 * RAD, 2_000, 100);
const everyCell = new Uint8Array(window.size ** 2).fill(1);
const middle = (window.size / 2) * window.size + window.size / 2;

const sceneOn = (day: number, bbox: Scene['bbox'] = [102, 30, 104, 32]): Scene => ({
  url: String(day),
  colorUrl: '',
  cloudPercent: 0,
  dayMs: day * DAY_MS,
  bbox,
  zone: 48,
  south: false,
});
/** 覆盖整个区域、只有一类地物的影像 */
const uniform = (kind: number) => ({
  westM: 0,
  northM: 1e7,
  spacingM: 1e7,
  width: 1,
  height: 1,
  pixels: Uint8Array.of(kind),
});
function offer(scenes: Scene[], kinds: Record<string, number>) {
  vi.mocked(findScenes).mockResolvedValue(scenes);
  vi.mocked(readRaster).mockImplementation(async (url) => uniform(kinds[url]));
}
const survey = (options?: Parameters<typeof surveySnow>[4]) =>
  surveySnow(window, everyCell, 100, [0, 100 * DAY_MS], options);

beforeEach(() => vi.mocked(readRaster).mockReset());
afterEach(() => vi.clearAllMocks());

it('由影像编号得出地址、日期与 UTM 带', () => {
  const bbox: Scene['bbox'] = [0, 0, 1, 1];
  const scene = parseScene({ id: 'S2C_48RTV_20261109_0_L2A', bbox });
  expect(scene?.url).toMatch(/\/48\/R\/TV\/2026\/11\/S2C_48RTV_20261109_0_L2A\/SCL\.tif$/);
  expect(scene?.colorUrl).toBe(scene?.url.replace('SCL', 'TCI'));
  expect(scene).toMatchObject({ dayMs: Date.UTC(2026, 10, 9), zone: 48, south: false });
  const southern = parseScene({ id: 'S2A_5GMN_20260301_1_L2A', bbox });
  expect(southern?.url).toContain('/5/G/MN/2026/3/');
  expect(southern?.south).toBe(true);
  expect(parseScene({ id: 'S2A_OPER_MSI', bbox })).toBeNull();
});

it('最近的影像看得清时，不再下载更早的', async () => {
  offer([sceneOn(20), sceneOn(10)], { 20: SNOWY, 10: BARE_SOIL });
  const { ground, fromMs, toMs } = await survey();
  expect(ground[middle]).toBe(SNOW);
  expect([fromMs, toMs]).toEqual([20 * DAY_MS, 20 * DAY_MS]);
  expect(readRaster).toHaveBeenCalledTimes(1);
});

it('有云时用更早的影像填补，日期只计看得清的', async () => {
  offer([sceneOn(20), sceneOn(10)], { 20: CLOUD, 10: BARE_SOIL });
  const { ground, fromMs, toMs } = await survey();
  expect(ground[middle]).toBe(BARE);
  expect([fromMs, toMs]).toEqual([10 * DAY_MS, 10 * DAY_MS]);
});

it('跳过与所需范围不相交的影像', async () => {
  offer([sceneOn(20, [110, 30, 111, 32])], { 20: SNOWY });
  const { ground } = await survey();
  expect(ground[middle]).toBe(HIDDEN);
  expect(readRaster).not.toHaveBeenCalled();
});

it('在附近移动时只找新出现的地方，一直有云的不再重找', async () => {
  offer([sceneOn(20)], { 20: CLOUD });
  const former = await survey();
  vi.mocked(readRaster).mockClear();
  offer([sceneOn(20)], { 20: SNOWY });
  await survey({ former });
  expect(findScenes).toHaveBeenCalledTimes(1);

  const moved = { ...window, left: window.left + window.size / 2 };
  const { ground } = await surveySnow(moved, everyCell, 100, [0, 100 * DAY_MS], { former });
  expect(ground[middle - 2]).toBe(HIDDEN);
  expect(ground[middle + 2]).toBe(SNOW);
});
