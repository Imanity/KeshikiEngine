import {
  ancestorOf,
  type ImageryTile,
  IMAGERY_TILE_SIZE as SIZE,
} from '../core/terrain/imagery-tiles.ts';
import type { ImageryReply, ImageryRequest } from './ground-imagery.ts';
import { keep, keptFirst, keptOnly } from './place-cache.ts';
import { retry } from './retry.ts';

/** EOxCloudless 2020：由 Sentinel-2 影像合成，没有云 */
const TILES = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g';
const TIMEOUT_MS = 20_000;

const urlOf = ({ zoom, x, y }: ImageryTile) => `${TILES}/${zoom}/${y}/${x}.jpg`;

async function request(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  // 内容也在这里读完，中途断开才会重试
  return new Response(await response.blob());
}

const context = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true });

/** 取出图中的一个正方形，放大到整块 */
async function decode(response: Response, left: number, top: number, size: number) {
  const image = await createImageBitmap(await response.blob());
  if (!context) throw new Error('无法创建二维画布');
  context.drawImage(image, left, top, size, size, 0, 0, SIZE, SIZE);
  image.close();
  return new Uint8Array(context.getImageData(0, 0, SIZE, SIZE).data.buffer);
}

/** 在已保存的机位附近移动时，新看到的地方没有留存，由更粗的瓦片放大代替 */
async function enlargeKept(tile: ImageryTile) {
  for (let up = 1, coarser = ancestorOf(tile, up); coarser; coarser = ancestorOf(tile, ++up)) {
    const kept = await keptOnly(urlOf(coarser));
    if (!kept) continue;
    const size = SIZE >> up;
    const offset = (position: number) => (position & ((1 << up) - 1)) * size;
    return decode(kept, offset(tile.x), offset(tile.y), size);
  }
  return null;
}

async function loadTile(tile: ImageryTile, keepIn?: string) {
  const url = urlOf(tile);
  try {
    return await retry(async () => {
      const response = await keptFirst(url, () => request(url));
      const pixels = await decode(response.clone(), 0, 0, SIZE);
      // 偶尔会收到解不开的内容：重新下载，也不能留在保存的机位里
      if (keepIn) await keep(keepIn, url, response);
      return pixels;
    });
  } catch (error) {
    const enlarged = keepIn ? null : await enlargeKept(tile);
    if (enlarged) return enlarged;
    throw error;
  }
}

self.onmessage = async ({ data: { tiles, keepIn } }: MessageEvent<ImageryRequest>) => {
  await Promise.all(
    tiles.map(async (tile) => {
      try {
        const pixels = await loadTile(tile, keepIn);
        self.postMessage({ tile, pixels } satisfies ImageryReply, { transfer: [pixels.buffer] });
      } catch (error) {
        self.postMessage({ error: String(error) } satisfies ImageryReply);
      }
    }),
  );
};
