import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import type { SnowSurvey } from '../core/terrain/snow-survey.ts';
import { fakeCaches } from './fake-caches.ts';
import { keepPlace } from './place-cache.ts';
import { BUCKET } from './sentinel.ts';
import { latestSnow } from './snow-store.ts';

const RIDGE = { latitude: 31 * RAD, longitude: 103 * RAD };
const surveyOf = (size: number, state: number): SnowSurvey => ({
  zoom: 10,
  left: 5,
  top: 7,
  size,
  ground: new Uint8Array(size ** 2).fill(state),
  seenOn: new Uint16Array(size ** 2).fill(20_000 + state),
  fromMs: 1,
  toMs: 20_002 * DAY_MS,
});
const LATEST = {
  surveys: [surveyOf(3, 2), surveyOf(5, 1)],
  depths: { startMs: 5, groundM: 1_100, depthsCm: [0, 2.5] },
};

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
    await latestSnow(RIDGE, async () => LATEST, keepIn);
  });
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  expect(await latestSnow(RIDGE, offline)).toEqual(LATEST);
});

it('旧版保存的积雪图没有逐格的日期，按影像的日期取用', async () => {
  const [survey] = LATEST.surveys;
  const { ground, seenOn: _, ...area } = survey;
  const file = new Blob([JSON.stringify([area]), '\n', ground.slice()]);
  const former = new Response(file.stream().pipeThrough(new CompressionStream('gzip')));
  await keepPlace(RIDGE, async (keepIn) => {
    await (await caches.open(keepIn)).put(BUCKET, former);
  });
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  expect(await latestSnow(RIDGE, offline)).toEqual({
    surveys: [{ ...survey, seenOn: new Uint16Array(9).fill(20_002) }],
    depths: null,
  });
});

describe('刚载入过的机位', () => {
  const HOUR_MS = 3_600_000;
  const ELSEWHERE = { ...RIDGE, latitude: 45 * RAD };
  const load = vi.fn(async () => LATEST);
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000 });
    load.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('一小时内不重新下载，保存时也直接取用', async () => {
    await latestSnow(RIDGE, load);
    expect(await latestSnow(RIDGE, load)).toEqual(LATEST);
    await keepPlace(RIDGE, async (keepIn) => {
      await latestSnow(RIDGE, load, keepIn);
    });
    expect(load).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_000 + HOUR_MS);
    await latestSnow(RIDGE, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('缓存不可用时照常载入', async () => {
    const denied = () => Promise.reject(new DOMException('denied', 'SecurityError'));
    vi.stubGlobal('caches', { open: denied, keys: async () => [], delete: denied });
    expect(await latestSnow(RIDGE, load)).toEqual(LATEST);
  });

  it('只留最近一个机位的', async () => {
    await latestSnow(RIDGE, load);
    await latestSnow(ELSEWHERE, load);
    const [name] = await caches.keys();
    expect(await (await caches.open(name)).keys()).toHaveLength(1);
    await latestSnow(RIDGE, load);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
