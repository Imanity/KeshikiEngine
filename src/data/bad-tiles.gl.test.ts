import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { STANDING } from '../core/terrain/skyline.ts';
import type { TerrainJob } from './terrain.ts';

// 解码图片要用浏览器，因此与 GL 测试一起运行。worker 的代码直接载入本页，答复由 postMessage 截取
const KEPT = 'hoshizora:place:1.0000,2.0000:1';

async function plainTile(size: number, color: string) {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建二维画布');
  context.fillStyle = color;
  context.fillRect(0, 0, size, size);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** 每块瓦片第一次的内容都残缺，第二次才完整；其他请求一律失败。返回各网址的请求次数 */
function serveBrokenFirst(host: string, tile: Blob) {
  const counts = new Map<string, number>();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (!url.includes(host)) throw new TypeError('Failed to fetch');
    const count = (counts.get(url) ?? 0) + 1;
    counts.set(url, count);
    return new Response(count === 1 ? tile.slice(0, 40) : tile);
  });
  return counts;
}

/** 发出请求，等到含有 key 的答复 */
const ask = (data: object, key: string) =>
  new Promise<Record<string, unknown>>((resolve) => {
    vi.spyOn(self, 'postMessage').mockImplementation((reply) => {
      if (key in reply || 'error' in reply) resolve(reply);
    });
    self.onmessage?.(new MessageEvent('message', { data }));
  });

async function keptSizes() {
  const cache = await caches.open(KEPT);
  const replies = await Promise.all((await cache.keys()).map((key) => cache.match(key)));
  return Promise.all(replies.map(async (reply) => (await reply?.blob())?.size));
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await caches.delete(KEPT);
});

it('地表影像解不开时重新下载，留存的是好的那一份', async () => {
  const tile = await plainTile(256, 'rgb(0 200 0)');
  const counts = serveBrokenFirst('tiles.maps.eox.at', tile);
  await import('./ground-imagery.worker.ts');
  const tiles = [{ zoom: 14, x: 12_800, y: 6_700 }];
  const { pixels } = await ask({ tiles, keepIn: KEPT }, 'pixels');
  expect([...(pixels as Uint8Array).slice(0, 4)]).toEqual([0, 200, 0, 255]);
  expect([...counts.values()]).toEqual([2]);
  expect(await keptSizes()).toEqual([tile.size]);
});

it('地形瓦片解不开时重新下载，不退回平地', async () => {
  // 红 131、绿 232：海拔 131 × 256 + 232 − 32768 = 1000 米
  const tile = await plainTile(512, 'rgb(131 232 0)');
  const counts = serveBrokenFirst('tiles.mapterhorn.com', tile);
  await import('./terrain.worker.ts');
  const place = { latitude: 30 * RAD, longitude: 100 * RAD, marginM: 0 };
  const job: TerrainJob = { kind: 'survey', ...place, outlook: STANDING, keepIn: KEPT, root: '/' };
  expect(await ask(job, 'terrain')).toMatchObject({ terrain: { elevationM: 1000 } });
  expect(new Set(counts.values())).toEqual(new Set([2]));
  expect(new Set(await keptSizes())).toEqual(new Set([tile.size]));
});
