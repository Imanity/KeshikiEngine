import { RAD } from '../core/math/vec3.ts';
import { fromMercator } from '../core/terrain/mercator.ts';
import { keptFirst } from './place-cache.ts';
import { retry } from './retry.ts';

/** 微软 Planetary Computer 由存档即时切出瓦片，不需要密钥 */
const ARCHIVE = 'https://planetarycomputer.microsoft.com/api/data/v1/item/tiles/WebMercatorQuad';
/** NASA GIBS */
const FOREST_TYPES =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual/default/2023-01-01/GoogleMapsCompatible_Level8';
const TIMEOUT_MS = 20_000;

/** 解码后的瓦片，逐行排列的 RGBA */
export type Pixels = Uint8Array | Uint8ClampedArray;
export type TileSource = (x: number, y: number) => Promise<Pixels | null>;

/** 西南角在此处的一幅存档，名称如 N36E138 */
type NameOf = (latitude: string, longitude: string) => string;

const degrees = (value: number, positive: string, negative: string, digits: number) =>
  (value < 0 ? negative : positive) + String(Math.abs(value)).padStart(digits, '0');

/** 瓦片落在哪几幅存档上；每幅为 step 度见方 */
export function scenesUnder(zoom: number, x: number, y: number, step: number, nameOf: NameOf) {
  const [north, west] = fromMercator(x / 2 ** zoom, y / 2 ** zoom).map((angle) => angle / RAD);
  const [south, east] = fromMercator((x + 1) / 2 ** zoom, (y + 1) / 2 ** zoom).map(
    (angle) => angle / RAD,
  );
  const corners = (from: number, to: number) => {
    const first = Math.floor(from / step);
    return Array.from({ length: Math.ceil(to / step) - first }, (_, i) => (first + i) * step);
  };
  return corners(south, north).flatMap((latitude) =>
    corners(west, east).map((longitude) =>
      nameOf(degrees(latitude, 'N', 'S', 2), degrees(longitude, 'E', 'W', 3)),
    ),
  );
}

/** 没有这一块时为 null：海上没有存档 */
async function loadPixels(url: string, keepIn?: string): Promise<Pixels | null> {
  const request = async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok && response.status !== 404) throw new Error(`${response.status} ${url}`);
    // 内容也在这里读完，中途断开才会重试
    return new Response(await response.blob(), { status: response.status });
  };
  const response = await retry(() => keptFirst(url, request, keepIn));
  if (!response.ok) return null;
  const image = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建二维画布');
  context.drawImage(image, 0, 0);
  image.close();
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** 由存档切出的瓦片；跨在两幅上时合为一块 */
const archived =
  (
    zoom: number,
    { step, nameOf, query, scale }: { step: number; nameOf: NameOf; query: string; scale: number },
    keepIn?: string,
  ): TileSource =>
  async (x, y) => {
    const parts = await Promise.all(
      scenesUnder(zoom, x, y, step, nameOf).map((item) =>
        loadPixels(`${ARCHIVE}/${zoom}/${x}/${y}@${scale}x.png?${query}&item=${item}`, keepIn),
      ),
    );
    const [first = null, ...others] = parts.filter((part) => part !== null);
    for (const other of others)
      for (let i = 0; i < other.length; i += 4)
        if (first && first[i + 3] === 0) first.set(other.subarray(i, i + 4), i);
    return first;
  };

/** WorldCover 的类别：树林与红树林 */
export const TREE_CLASSES = [10, 95];
export const COVER_TILE_SIZE = 512;

/** ESA WorldCover 2021 的地表分类，红色通道即类别；每块边长 COVER_TILE_SIZE 像素 */
export const landCover = (zoom: number, keepIn?: string) =>
  archived(
    zoom,
    {
      step: 3,
      scale: 2,
      nameOf: (latitude, longitude) => `ESA_WorldCover_10m_2021_v200_${latitude}${longitude}`,
      query: 'collection=esa-worldcover&assets=map',
    },
    keepIn,
  );

/** Copernicus GLO-30 的高程，含树冠；Terrarium 编码，每块 256 像素 */
export const surfaceElevations = (zoom: number, keepIn?: string) =>
  archived(
    zoom,
    {
      step: 1,
      scale: 1,
      nameOf: (latitude, longitude) => `Copernicus_DSM_COG_10_${latitude}_00_${longitude}_00_DEM`,
      query: 'collection=cop-dem-glo-30&assets=data&algorithm=terrarium',
    },
    keepIn,
  );

/** 林型，每类一种颜色，见 core/forest/forest-type.ts；每块 256 像素 */
export const forestTypes =
  (zoom: number, keepIn?: string): TileSource =>
  (x, y) =>
    loadPixels(`${FOREST_TYPES}/${zoom}/${y}/${x}.png`, keepIn);

/** 由若干瓦片拼出一块区域，坐标为该级的像素；没有瓦片处为 0 */
export async function assemble(
  { left, top, width, height }: { left: number; top: number; width: number; height: number },
  tileSize: number,
  zoom: number,
  load: TileSource,
) {
  const area = new Uint8Array(4 * width * height);
  const span = (from: number, length: number) => {
    const first = Math.floor(from / tileSize);
    const last = Math.floor((from + length - 1) / tileSize);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  };
  const world = 2 ** zoom;
  const tiles = span(top, height).flatMap((y) => span(left, width).map((x) => ({ x, y })));
  await Promise.all(
    tiles.map(async ({ x, y }) => {
      if (y < 0 || y >= world) return;
      const pixels = await load(((x % world) + world) % world, y);
      if (!pixels) return;
      const [column, row] = [x * tileSize - left, y * tileSize - top];
      const [from, to] = [Math.max(0, -column), Math.min(tileSize, width - column)];
      for (let v = Math.max(0, -row); v < Math.min(tileSize, height - row); v++)
        area.set(
          pixels.subarray(4 * (v * tileSize + from), 4 * (v * tileSize + to)),
          4 * ((row + v) * width + column + from),
        );
    }),
  );
  return area;
}
