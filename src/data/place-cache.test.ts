import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { fakeCaches } from './fake-caches.ts';
import {
  forgetPlace,
  forgetUnfinished,
  keepPlace,
  keptFirst,
  keptOnly,
  latestFirst,
  loadedAtMs,
} from './place-cache.ts';

const at = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
});
const RIDGE = at(31, 103);
/** 向北约 1.1 km */
const NEARBY = at(31.01, 103);
const ELSEWHERE = at(31.5, 103);
const reply = (text: string) => async () => new Response(text);
const fail = async () => {
  throw new TypeError('Failed to fetch');
};
const forecastAt = async (point: typeof RIDGE, request: () => Promise<Response>) =>
  (await latestFirst('预报', point, request)).text();

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000 });
  vi.stubGlobal('caches', fakeCaches());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const save = (point = RIDGE, forecast = '晴') =>
  keepPlace(point, async (keepIn) => {
    await keptFirst('瓦片', reply('山'), keepIn);
    await latestFirst('预报', point, reply(forecast), keepIn);
  });

it('没有保存过机位时，直接联网且不留存', async () => {
  expect(await (await keptFirst('瓦片', reply('山'))).text()).toBe('山');
  await expect(keptFirst('瓦片', fail)).rejects.toThrow();
  expect(await caches.keys()).toEqual([]);
});

it('断网后使用保存的瓦片与预报，并知道预报有多旧', async () => {
  await save();
  vi.setSystemTime(9_000);
  expect(await (await keptFirst('瓦片', fail)).text()).toBe('山');
  const forecast = await latestFirst('预报', RIDGE, fail);
  expect(loadedAtMs(forecast)).toBe(1_000);
});

it('附近可以借用保存的预报，远处不行', async () => {
  await save();
  expect(await forecastAt(NEARBY, fail)).toBe('晴');
  await expect(forecastAt(ELSEWHERE, fail)).rejects.toThrow();
});

it('联网时更新保存的预报', async () => {
  await save();
  expect(await forecastAt(RIDGE, reply('多云'))).toBe('多云');
  expect(await forecastAt(RIDGE, fail)).toBe('多云');
});

it('有信号但不通时，不久就改用保存的', async () => {
  await save();
  const forecast = forecastAt(RIDGE, () => new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await forecast).toBe('晴');
});

it('重新保存失败时保留原来的，成功后只留一份', async () => {
  await save();
  vi.setSystemTime(2_000);
  const interrupted = keepPlace(RIDGE, async (keepIn) => {
    await keptFirst('瓦片', reply('山'), keepIn);
    await latestFirst('预报', RIDGE, fail, keepIn);
  });
  await expect(interrupted).rejects.toThrow();
  expect(await forecastAt(RIDGE, fail)).toBe('晴');
  vi.setSystemTime(3_000);
  await save(RIDGE, '阴');
  expect(await caches.keys()).toHaveLength(1);
  expect(await forecastAt(RIDGE, fail)).toBe('阴');
});

it('清理中断的保存，不动已保存的与刚开始的', async () => {
  const savedAtMs = await save();
  vi.setSystemTime(2_000);
  await keptFirst('瓦片', reply('山'), 'hoshizora:place:1.0000,2.0000:2000');
  await forgetUnfinished([{ ...RIDGE, savedAtMs }]);
  expect(await caches.keys()).toHaveLength(2);
  vi.setSystemTime(2_000_000);
  await forgetUnfinished([{ ...RIDGE, savedAtMs }]);
  expect(await caches.keys()).toEqual([`hoshizora:place:31.0000,103.0000:${savedAtMs}`]);
});

it('删除机位只影响它自己', async () => {
  await save();
  await save(ELSEWHERE, '雨');
  await forgetPlace(RIDGE);
  await expect(forecastAt(RIDGE, fail)).rejects.toThrow();
  expect(await forecastAt(ELSEWHERE, fail)).toBe('雨');
});

it('只取留存的内容时不联网，没有则为 null', async () => {
  await keepPlace(RIDGE, async (keepIn) => {
    await keptFirst('瓦片', reply('甲'), keepIn);
  });
  expect(await (await keptOnly('瓦片'))?.text()).toBe('甲');
  expect(await keptOnly('没有留存的')).toBeNull();
});
