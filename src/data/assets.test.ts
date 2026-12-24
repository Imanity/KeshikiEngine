import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadAsset, loadJson } from './assets.ts';

let failures: number;
let requests: number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  requests = 0;
  vi.stubGlobal('fetch', () => {
    if (requests++ < failures) return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve(new Response('[1,2]'));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function settle<T>(promise: Promise<T>) {
  const settled = promise.catch((error: Error) => error);
  await vi.runAllTimersAsync();
  return settled;
}

it('断线后重试', async () => {
  failures = 2;
  expect(await settle(loadJson<number[]>('a.json'))).toEqual([1, 2]);
  expect(requests).toBe(3);
});

it('一直失败则报错', async () => {
  failures = 9;
  expect(await settle(loadAsset('a.json'))).toBeInstanceOf(Error);
  expect(requests).toBe(3);
});

it('取消后不再重试', async () => {
  failures = 9;
  const signal = AbortSignal.abort();
  expect(await settle(loadAsset('a.json', signal))).toBe(signal.reason);
  expect(requests).toBe(1);
});
