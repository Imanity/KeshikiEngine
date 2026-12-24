import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MissingError } from '../data/mirrors.ts';
import { TileCache } from './tile-cache.ts';

const LOAD_MS = 100;
let started: string[];
let disposed: string[];
let failure: Error | null;

beforeEach(() => {
  vi.useFakeTimers();
  [started, disposed, failure] = [[], [], null];
});
afterEach(() => vi.useRealTimers());

/** 像图层那样，每次变化后重新声明所需的瓦片 */
function createCache(wanted: () => string[], limits = { concurrency: 2, capacity: 3 }) {
  const cache: TileCache<string> = new TileCache<string>({
    ...limits,
    load: (key, signal) =>
      new Promise((resolve, reject) => {
        started.push(key);
        signal.addEventListener('abort', () => reject(signal.reason));
        setTimeout(() => (failure ? reject(failure) : resolve(key)), LOAD_MS);
      }),
    dispose: (tile) => disposed.push(tile),
    onChange: () => cache.request(wanted()),
  });
  cache.request(wanted());
  return cache;
}

it('按优先级载入，且不超过并发上限', async () => {
  const cache = createCache(() => ['a', 'b', 'c']);
  expect(started).toEqual(['a', 'b']);
  await vi.advanceTimersByTimeAsync(LOAD_MS * 3);
  expect(['a', 'b', 'c'].every(cache.has)).toBe(true);
});

it('不再需要的瓦片取消载入，让位给新的', async () => {
  let wanted = ['a', 'b'];
  const cache = createCache(() => wanted);
  wanted = ['c'];
  cache.request(wanted);
  await vi.advanceTimersByTimeAsync(LOAD_MS * 3);
  expect(cache.has('a')).toBe(false);
  expect(cache.has('c')).toBe(true);
});

it('超出容量时丢弃最久未用的，但保留正在使用的', async () => {
  let wanted = ['a', 'b', 'c'];
  const cache = createCache(() => wanted);
  await vi.advanceTimersByTimeAsync(LOAD_MS * 3);
  cache.use('a');
  wanted = ['d'];
  cache.request(wanted);
  await vi.advanceTimersByTimeAsync(LOAD_MS * 2);
  expect(disposed).toEqual(['b']);
});

it('故障后逐次延长间隔重试，恢复后不再报告故障', async () => {
  failure = new TypeError('Failed to fetch');
  const cache = createCache(() => ['a']);
  await vi.advanceTimersByTimeAsync(LOAD_MS + 1_900);
  expect(started.length).toBe(1);
  expect(cache.failing).toBe(true);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(started.length).toBe(4);
  failure = null;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(cache.has('a')).toBe(true);
  expect(cache.failing).toBe(false);
});

it('不存在的瓦片不重试，也不算故障', async () => {
  failure = new MissingError();
  const cache = createCache(() => ['a']);
  await vi.advanceTimersByTimeAsync(200_000);
  expect(started).toEqual(['a']);
  expect(cache.failing).toBe(false);
});
