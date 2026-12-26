import {
  ancestorOf,
  type ImageryTile,
  IMAGERY_TILE_SIZE as SIZE,
} from '../core/terrain/imagery-tiles.ts';
import type { ImageryReply, ImageryRequest } from './ground-imagery.ts';
import { decodeMosaic, fetchMosaic, mosaicUrl } from './mosaic-tiles.ts';
import { keep, keptFirst, keptOnly } from './place-cache.ts';
import { retry } from './retry.ts';

/** 在已保存的机位附近移动时，新看到的地方没有留存，由更粗的瓦片放大代替 */
async function enlargeKept(tile: ImageryTile) {
  for (let up = 1, coarser = ancestorOf(tile, up); coarser; coarser = ancestorOf(tile, ++up)) {
    const kept = await keptOnly(mosaicUrl(coarser));
    if (!kept) continue;
    const size = SIZE >> up;
    const offset = (position: number) => (position & ((1 << up) - 1)) * size;
    return decodeMosaic(kept, offset(tile.x), offset(tile.y), size);
  }
  return null;
}

async function loadTile(tile: ImageryTile, keepIn?: string) {
  const url = mosaicUrl(tile);
  try {
    return await retry(async () => {
      const response = await keptFirst(url, () => fetchMosaic(tile));
      const pixels = await decodeMosaic(response.clone());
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
