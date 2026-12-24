import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import type { SnowSurvey } from '../core/terrain/snow-survey.ts';
import { fakeCaches } from './fake-caches.ts';
import { keepPlace } from './place-cache.ts';
import { latestSurveys } from './snow-store.ts';

const RIDGE = { latitude: 31 * RAD, longitude: 103 * RAD };
const surveyOf = (size: number, state: number): SnowSurvey => ({
  zoom: 10,
  left: 5,
  top: 7,
  size,
  ground: new Uint8Array(size ** 2).fill(state),
  fromMs: 1,
  toMs: 2,
});
const SURVEYS = [surveyOf(3, 2), surveyOf(5, 1)];

beforeEach(() => {
  vi.stubGlobal('caches', fakeCaches());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('保存过的积雪图，没有网络时原样取回', async () => {
  await keepPlace(RIDGE, async (keepIn) => {
    await latestSurveys(RIDGE, async () => SURVEYS, keepIn);
  });
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  expect(await latestSurveys(RIDGE, offline)).toEqual(SURVEYS);
});

describe('刚载入过的机位', () => {
  const HOUR_MS = 3_600_000;
  const ELSEWHERE = { ...RIDGE, latitude: 45 * RAD };
  const load = vi.fn(async () => SURVEYS);
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000 });
    load.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('一小时内不重新下载，保存时也直接取用', async () => {
    await latestSurveys(RIDGE, load);
    expect(await latestSurveys(RIDGE, load)).toEqual(SURVEYS);
    await keepPlace(RIDGE, async (keepIn) => {
      await latestSurveys(RIDGE, load, keepIn);
    });
    expect(load).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_000 + HOUR_MS);
    await latestSurveys(RIDGE, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('缓存不可用时照常载入', async () => {
    const denied = () => Promise.reject(new DOMException('denied', 'SecurityError'));
    vi.stubGlobal('caches', { open: denied, keys: async () => [], delete: denied });
    expect(await latestSurveys(RIDGE, load)).toEqual(SURVEYS);
  });

  it('只留最近一个机位的', async () => {
    await latestSurveys(RIDGE, load);
    await latestSurveys(ELSEWHERE, load);
    const [name] = await caches.keys();
    expect(await (await caches.open(name)).keys()).toHaveLength(1);
    await latestSurveys(RIDGE, load);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
