import type { VectorTile, VectorTileFeature } from '@mapbox/vector-tile';
import { BLURRED_M, type Ground, groundsAround, surveyedSea } from '../core/buildings/grounds.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { LEVELS, levelWindow, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import {
  fromMercator,
  type MapWindow,
  metersPerPixel,
  TERRAIN_TILE_SIZE,
  worldSize,
} from '../core/terrain/mercator.ts';
import { loadVectorTile } from './vector-tiles.ts';
import type { Water, WaterReply, WaterRequest } from './water.ts';

const OCEAN = 'ocean';
/** 泳池太小，也不像天然的水面 */
const IGNORED_CLASS = 'swimming_pool';

/** 相邻两级共用较粗一级的瓦片：下载量减半，而水岸在它的一个像素以内仍有四格细节 */
const tileZoomOf = (zoom: number) => zoom - (zoom % 2);

const isSurface = ({ properties }: VectorTileFeature) =>
  properties.class !== IGNORED_CLASS &&
  // 时令河湖多数时候是干的；暗渠看不见
  !properties.intermittent &&
  properties.brunnel !== 'tunnel';

interface Tile {
  x: number;
  y: number;
  tile: VectorTile;
}

/** 覆盖各级窗口的瓦片，按级别归类 */
async function loadTiles(windows: MapWindow[], { latitude, marginM, keepIn }: WaterRequest) {
  // 每两级中较粗的一级范围更大，按它下载即可
  const coarser = windows.filter(({ zoom }) => zoom === tileZoomOf(zoom));
  let [started, finished] = [0, 0];
  const loadOne = async (zoom: number, x: number, y: number): Promise<Tile> => {
    started++;
    const count = 2 ** zoom;
    const tile = await loadVectorTile(zoom, ((x % count) + count) % count, y, keepIn);
    self.postMessage({ progress: ++finished / started } satisfies WaterReply);
    return { x, y, tile };
  };
  const loaded = await Promise.all(
    coarser.map(async ({ zoom, left, top, size }) => {
      const margin = marginM / metersPerPixel(latitude, zoom);
      const span = (start: number) => {
        const [first, last] = [start - margin, start + size + margin].map((p) =>
          Math.floor(p / TERRAIN_TILE_SIZE),
        );
        return Array.from({ length: last - first + 1 }, (_, i) => first + i);
      };
      const rows = span(top).filter((y) => y >= 0 && y < 2 ** zoom);
      const jobs = rows.flatMap((y) => span(left).map((x) => loadOne(zoom, x, y)));
      return [zoom, await Promise.all(jobs)] as const;
    }),
  );
  return new Map(loaded);
}

function createContext(size: number) {
  const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建二维画布');
  return context;
}

/** 把符合条件的水面填到画布上 */
function fill(
  context: OffscreenCanvasRenderingContext2D,
  window: MapWindow,
  tiles: Tile[],
  wanted: (feature: VectorTileFeature) => boolean,
) {
  const tileSize = TERRAIN_TILE_SIZE * 2 ** (window.zoom - tileZoomOf(window.zoom));
  let filled = false;
  for (const { x, y, tile } of tiles) {
    const layer = tile.layers.water;
    if (!layer) continue;
    const scale = tileSize / layer.extent;
    context.setTransform(scale, 0, 0, scale, x * tileSize - window.left, y * tileSize - window.top);
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      if (!isSurface(feature) || !wanted(feature)) continue;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        ring.forEach((point, index) => {
          if (index === 0) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        });
        context.closePath();
      }
      context.fill('evenodd');
      filled = true;
    }
  }
  return filled;
}

/** 岸线图把海中的礁石画成陆地。它们由模型代替，轮廓以内也填成海面；礁石之间量明是水面的也一样 */
function floodRocks(
  context: OffscreenCanvasRenderingContext2D,
  { zoom, left, top }: MapWindow,
  grounds: Ground[],
) {
  const world = worldSize(zoom);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.lineJoin = 'round';
  for (const { outline, worldM } of grounds.filter(({ sea }) => sea)) {
    context.beginPath();
    for (const [x, y] of outline) context.lineTo(x * world - left, y * world - top);
    context.closePath();
    context.fill();
    // 描边有一半落在轮廓以外，正好放宽这么多
    context.lineWidth = (2 * BLURRED_M * world) / worldM;
    context.stroke();
  }
  context.beginPath();
  for (const { x, y, step } of surveyedSea(grounds))
    context.rect(x * world - left, y * world - top, step * world, step * world);
  context.fill();
}

/** 画布的不透明度，也就是每格被覆盖的比例 */
function readCover(context: OffscreenCanvasRenderingContext2D, size: number) {
  const { data } = context.getImageData(0, 0, size, size);
  const cover = new Uint8Array(size * size);
  for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4 + 3];
  return cover;
}

/** 离窗口中央（机位）最近的一格水面 */
function nearestTo({ zoom, left, top, size }: MapWindow, cover: Uint8Array): Point | null {
  let [best, nearest] = [Number.POSITIVE_INFINITY, -1];
  for (let i = 0; i < cover.length; i++) {
    if (cover[i] < 255) continue;
    const distance = ((i % size) - size / 2) ** 2 + (Math.floor(i / size) - size / 2) ** 2;
    if (distance < best) [best, nearest] = [distance, i];
  }
  if (nearest < 0) return null;
  const [x, y] = [left + (nearest % size) + 0.5, top + Math.floor(nearest / size) + 0.5];
  const [latitude, longitude] = fromMercator(x / worldSize(zoom), y / worldSize(zoom));
  return { latitude, longitude };
}

async function load(request: WaterRequest): Promise<Water> {
  const { latitude, longitude } = request;
  const windows = Array.from({ length: LEVELS }, (_, i) =>
    levelWindow(latitude, longitude, NEAREST_ZOOM - i),
  );
  const tiles = await loadTiles(windows, request);
  const grounds = groundsAround(request);
  let sea: Point | null = null;
  const cover = windows.map((window) => {
    const { zoom, size } = window;
    const context = createContext(size);
    const available = tiles.get(tileZoomOf(zoom)) ?? [];
    const hasSea = fill(context, window, available, (f) => f.properties.class === OCEAN);
    floodRocks(context, window, grounds);
    if (hasSea) sea ??= nearestTo(window, readCover(context, size));
    fill(context, window, available, (f) => f.properties.class !== OCEAN);
    return readCover(context, size);
  });
  return { cover, windows, sea };
}

self.onmessage = async ({ data }: MessageEvent<WaterRequest>) => {
  let reply: WaterReply;
  try {
    reply = { water: await load(data) };
  } catch (error) {
    reply = { error: String(error) };
  }
  const buffers = 'water' in reply ? reply.water.cover.map(({ buffer }) => buffer) : [];
  self.postMessage(reply, { transfer: buffers });
};
