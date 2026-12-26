import { type ImageryTile, IMAGERY_TILE_SIZE as SIZE } from '../core/terrain/imagery-tiles.ts';

/** EOxCloudless 2020：由 Sentinel-2 影像合成，没有云 */
const TILES = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g';
const TIMEOUT_MS = 20_000;

export const mosaicUrl = ({ zoom, x, y }: ImageryTile) => `${TILES}/${zoom}/${y}/${x}.jpg`;

export async function fetchMosaic(tile: ImageryTile) {
  const url = mosaicUrl(tile);
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  // 内容也在这里读完，中途断开才会重试
  return new Response(await response.blob());
}

const context = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true });

/** 取出图中的一个正方形，放大到整块；结果为 RGBA */
export async function decodeMosaic(response: Response, left = 0, top = 0, size = SIZE) {
  const image = await createImageBitmap(await response.blob());
  if (!context) throw new Error('无法创建二维画布');
  context.drawImage(image, left, top, size, size, 0, 0, SIZE, SIZE);
  image.close();
  return new Uint8Array(context.getImageData(0, 0, SIZE, SIZE).data.buffer);
}
