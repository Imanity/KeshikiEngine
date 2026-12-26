import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import { loadSnowDepths } from './weather.ts';

const NOW = Date.parse('2026-12-26T06:00:00Z');
const VILLAGE = { latitude: 36.2632, longitude: 136.9075 };
const TIMES = [0, 1, 2].map((hour) => NOW / 1000 + 3600 * hour);

const reply = vi.fn<(url: URL) => unknown>();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('fetch', async (url: string | URL) => Response.json(reply(new URL(url))));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  reply.mockReset();
});

const load = (daysAgo: number) =>
  loadSnowDepths(
    VILLAGE,
    [NOW - (daysAgo + 45) * DAY_MS, NOW - daysAgo * DAY_MS],
    new AbortController().signal,
  );

it('换算为厘米，并去掉末尾还没有数据的几小时', async () => {
  reply.mockReturnValue({
    elevation: 1101,
    hourly: { time: TIMES, snow_depth: [0.5, 1.25, null] },
  });
  expect(await load(0)).toEqual({ startMs: NOW, groundM: 1101, depthsCm: [50, 125] });
});

it('近来的取自预报，更早的取自再分析', async () => {
  reply.mockReturnValue({ elevation: 1101, hourly: { time: TIMES, snow_depth: [0, 0, 0] } });
  await load(0);
  await load(300);
  const [recent, earlier] = reply.mock.calls.map(([url]) => url);
  expect(recent.hostname).toBe('api.open-meteo.com');
  expect(recent.searchParams.get('start_date')).toBe('2026-11-11');
  expect(earlier.hostname).toBe('archive-api.open-meteo.com');
  expect(earlier.searchParams.get('models')).toBe('era5_land');
});

it('海上没有雪深', async () => {
  reply.mockReturnValue({ elevation: 0, hourly: { time: TIMES, snow_depth: [null, null, null] } });
  await expect(load(0)).rejects.toThrow('没有逐时的雪深');
});
