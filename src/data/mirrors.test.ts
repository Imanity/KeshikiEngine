import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Mirrors, MissingError } from './mirrors.ts';

type Reply = { status?: number; afterMs?: number };

let replies: Record<string, Reply | 'offline'>;
let requested: string[];

beforeEach(() => {
  vi.useFakeTimers();
  requested = [];
  vi.stubGlobal('fetch', (url: string, { signal }: RequestInit) => {
    const host = new URL(url).host;
    requested.push(host);
    const reply = replies[host];
    if (reply === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
    return new Promise((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
      setTimeout(() => resolve(new Response(host, { status: reply.status })), reply.afterMs ?? 10);
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function fetchOnce(mirrors: Mirrors, signal = new AbortController().signal) {
  const result = mirrors.fetch('tile.jpg', signal).then(
    (blob) => blob.text(),
    (error) => error,
  );
  await vi.advanceTimersByTimeAsync(30_000);
  return result;
}

it('首选镜像正常时不打扰备用镜像', async () => {
  replies = { a: {}, b: {} };
  expect(await fetchOnce(new Mirrors(['http://a', 'http://b']))).toBe('a');
  expect(requested).toEqual(['a']);
});

it('首选镜像出错时立即切换，随后一段时间直接使用备用镜像', async () => {
  replies = { a: { status: 503 }, b: {} };
  const mirrors = new Mirrors(['http://a', 'http://b']);
  expect(await fetchOnce(mirrors)).toBe('b');
  expect(await fetchOnce(mirrors)).toBe('b');
  expect(requested).toEqual(['a', 'b', 'b']);
});

it('首选镜像过慢时并行请求备用镜像，先到者胜出', async () => {
  replies = { a: { afterMs: 15_000 }, b: { afterMs: 100 } };
  expect(await fetchOnce(new Mirrors(['http://a', 'http://b']))).toBe('b');
});

it('全部失败时抛出错误，资源不存在时可以辨认', async () => {
  replies = { a: 'offline', b: 'offline' };
  expect(await fetchOnce(new Mirrors(['http://a', 'http://b']))).toBeInstanceOf(TypeError);
  replies = { a: { status: 404 }, b: 'offline' };
  expect(await fetchOnce(new Mirrors(['http://a', 'http://b']))).toBeInstanceOf(MissingError);
});
