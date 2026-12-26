import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadKpForecast } from './aurora.ts';

const FORECAST = [{ time_tag: '2026-11-11T03:00:00', kp: 5.33, observed: 'predicted' }];
const OUTLOOK = '2026 Nov 12     120          10          3\n';
let replies: { json: () => Response; txt: () => Response };

beforeEach(() => {
  replies = { json: () => Response.json(FORECAST), txt: () => new Response(OUTLOOK) };
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string) => replies[url.endsWith('json') ? 'json' : 'txt']());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const load = () => loadKpForecast(new AbortController().signal);
const failed = () => new Response(null, { status: 503 });

it('三小时的预报在前，27 天展望在后', async () => {
  expect((await load()).map(({ kind }) => kind)).toEqual(['predicted', 'outlook']);
});

it('展望不可用时仍返回预报', async () => {
  replies.txt = failed;
  expect(await load()).toHaveLength(1);
  expect(console.warn).toHaveBeenCalled();
});

it('预报不可用时报错', async () => {
  replies.json = failed;
  await expect(load()).rejects.toThrow('503');
});
