import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixture from '../core/astro/stations.fixture.json' with { type: 'json' };
import { loadStations } from './stations.ts';

const HOUR_MS = 3_600_000;
const NOW = Date.parse('2026-11-05T12:00:00Z');
const text = JSON.stringify(fixture.elements);

let saved: Response | undefined;
const download = vi.fn<typeof fetch>();
const keep = (ageMs: number) => {
  saved = new Response(text, { headers: { 'X-Fetched-At': `${NOW - ageMs}` } });
};

beforeEach(() => {
  saved = undefined;
  download.mockReset().mockImplementation(async () => new Response(text));
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', download);
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async () => saved?.clone(),
      put: async (_: string, response: Response) => {
        saved = response;
      },
    }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('两小时内不重复下载，之后更新', async () => {
  expect(await loadStations()).toHaveLength(2);
  expect(await loadStations()).toHaveLength(2);
  expect(download).toHaveBeenCalledTimes(1);
  keep(2.1 * HOUR_MS);
  await loadStations();
  expect(download).toHaveBeenCalledTimes(2);
  expect(saved?.headers.get('X-Fetched-At')).toBe(`${NOW}`);
});

it('拒绝访问或内容不对时用上次下载的，没有则报错', async () => {
  download.mockImplementation(async () => new Response('', { status: 403 }));
  await expect(loadStations()).rejects.toThrow('403');
  keep(5 * HOUR_MS);
  expect(await loadStations()).toHaveLength(2);
  download.mockImplementation(async () => new Response('[]'));
  expect(await loadStations()).toHaveLength(2);
  expect(saved?.headers.get('X-Fetched-At')).toBe(`${NOW - 5 * HOUR_MS}`);
});
