import {
  COVER_SIZE,
  CROWN_REACH_M,
  coverWindow,
  HEIGHT_SIZE,
  type TreeCover,
} from '../core/forest/canopy.ts';
import { growForest } from '../core/forest/forest.ts';
import { forestTypeAt } from '../core/forest/forest-type.ts';
import { lookoutOver } from '../core/terrain/elevation-map.ts';
import { levelWindow, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import { IMAGERY_TILE_SIZE } from '../core/terrain/imagery-tiles.ts';
import {
  type MapWindow,
  metersPerPixel,
  positionIn,
  toMercator,
} from '../core/terrain/mercator.ts';
import { includesBuildings } from './elevation-tiles.ts';
import type { ForestReply, ForestRequest, Grown } from './forest.ts';
import { assemble, forestTypes, landCover, surfaceElevations } from './forest-tiles.ts';
import { decodeMosaic, fetchMosaic, mosaicUrl } from './mosaic-tiles.ts';
import { keptFirst } from './place-cache.ts';
import { retry } from './retry.ts';

/** WorldCover 的类别：树林与红树林 */
const TREE_CLASSES = [10, 95];
const COVER_TILE_SIZE = 512;
/** 高程与林型的瓦片 */
const TILE_SIZE = 256;
const TYPE_ZOOM = 8;
/** 没有影像时的颜色，影像中常见的林地 */
const PLAIN_GREEN = [40, 62, 36];

/** 林地的范围在进度中所占的比例 */
const COVER_SHARE = 0.3;

/** 每完成一步便报告进度；这几步共占 share，此前已完成 before */
function counted<T>(steps: Promise<T>[], share: number, before = 0) {
  let finished = 0;
  const report = () => {
    const progress = before + (share * ++finished) / steps.length;
    self.postMessage({ progress } satisfies ForestReply);
  };
  for (const step of steps) step.then(report, report);
}

async function loadCover(window: MapWindow, keepIn?: string): Promise<TreeCover> {
  const { zoom, left, top, size } = window;
  const area = { left, top, width: size, height: size };
  const pixels = await assemble(area, COVER_TILE_SIZE, zoom, landCover(zoom, keepIn));
  const trees = new Uint8Array(size * size);
  for (let i = 0; i < trees.length; i++) trees[i] = Number(TREE_CLASSES.includes(pixels[4 * i]));
  return { window, trees };
}

/** 含树冠的高程，见 canopyHeights。瓦片的一格与林冠高度图一样大，但可能错开半格 */
async function loadSurface({ zoom, left, top }: MapWindow, keepIn?: string) {
  // 每格合林地图的四格；瓦片的边长是林地图的一半，级数因此只少 1
  const scale = COVER_SIZE / HEIGHT_SIZE;
  const [x0, y0] = [left / scale, top / scale].map(Math.floor);
  const [fx, fy] = [left / scale - x0, top / scale - y0];
  const width = HEIGHT_SIZE + 1;
  const area = { left: x0, top: y0, width, height: width };
  const pixels = await assemble(area, TILE_SIZE, zoom - 1, surfaceElevations(zoom - 1, keepIn));
  const elevationAt = (column: number, row: number) => {
    const at = 4 * (row * width + column);
    // 没有数据处的编码为 0
    if (pixels[at + 3] === 0 || pixels[at] === 0) return Number.NaN;
    return pixels[at] * 256 + pixels[at + 1] + pixels[at + 2] / 256 - 32_768;
  };
  const surface = new Float32Array(HEIGHT_SIZE ** 2);
  for (let row = 0; row < HEIGHT_SIZE; row++)
    for (let column = 0; column < HEIGHT_SIZE; column++)
      surface[row * HEIGHT_SIZE + column] =
        (1 - fy) * ((1 - fx) * elevationAt(column, row) + fx * elevationAt(column + 1, row)) +
        fy * ((1 - fx) * elevationAt(column, row + 1) + fx * elevationAt(column + 1, row + 1));
  return surface;
}

async function loadType({ latitude, longitude, keepIn }: ForestRequest) {
  const size = 2 * 16;
  const [x, y] = toMercator(latitude, longitude).map((at) =>
    Math.floor(at * TILE_SIZE * 2 ** TYPE_ZOOM),
  );
  const area = { left: x - size / 2, top: y - size / 2, width: size, height: size };
  const pixels = await assemble(area, TILE_SIZE, TYPE_ZOOM, forestTypes(TYPE_ZOOM, keepIn));
  return forestTypeAt(pixels, size, [size / 2, size / 2], latitude);
}

/** 立着树的范围内影像的颜色；影像的一格与林地图的一格相同 */
async function loadColors(window: MapWindow, { latitude, longitude, keepIn }: ForestRequest) {
  const [x, y] = positionIn(window, ...toMercator(latitude, longitude)).map(Math.floor);
  const reach = Math.ceil(CROWN_REACH_M / metersPerPixel(latitude, window.zoom)) + 1;
  const [column0, row0, size] = [x - reach, y - reach, 2 * reach];
  // 影像瓦片的边长是林地图瓦片的一半，级数因此多 1
  const zoom = window.zoom + 1;
  const area = { left: window.left + column0, top: window.top + row0, width: size, height: size };
  const pixels = await assemble(area, IMAGERY_TILE_SIZE, zoom, async (tileX, tileY) => {
    const tile = { zoom, x: tileX, y: tileY };
    const response = await retry(() => keptFirst(mosaicUrl(tile), () => fetchMosaic(tile), keepIn));
    return decodeMosaic(response);
  });
  return (column: number, row: number) => {
    const at = 4 * ((Math.floor(row) - row0) * size + Math.floor(column) - column0);
    return pixels[at + 3] ? pixels.subarray(at, at + 3) : PLAIN_GREEN;
  };
}

/** 缺了也能种树的内容：载不到时以 fallback 代替。正在保存机位时必须齐全 */
async function orElse<T>(load: Promise<T>, fallback: T, what: string, keepIn?: string) {
  try {
    return await load;
  } catch (error) {
    if (keepIn) throw error;
    console.warn(`${what}未能载入，以一般的情形代替`, error);
    return fallback;
  }
}

async function grow(request: ForestRequest): Promise<Grown | null> {
  const { latitude, longitude, woodland, keepIn } = request;
  const level = woodland?.levels[0] ?? levelWindow(latitude, longitude, NEAREST_ZOOM);
  const window = coverWindow(level);
  const loadingCover = loadCover(window, keepIn);
  counted<unknown>([loadingCover], COVER_SHARE);
  const cover = await loadingCover;
  // 四周没有树时，其余的不必下载
  if (!cover.trees.includes(1)) return null;
  const loadingSurface = includesBuildings(latitude, longitude, keepIn).then((included) =>
    included ? null : loadSurface(window, keepIn),
  );
  const loadingType = loadType(request);
  const loadingColors = loadColors(window, request);
  counted<unknown>([loadingSurface, loadingType, loadingColors], 1 - COVER_SHARE, COVER_SHARE);
  const [surface, type, colorAt] = await Promise.all([
    orElse(loadingSurface, null, '林冠的高度', keepIn),
    orElse(loadingType, forestTypeAt(new Uint8Array(4), 1, [0, 0], latitude), '林型', keepIn),
    orElse(loadingColors, () => PLAIN_GREEN, '林地的颜色', keepIn),
  ]);
  if (!woodland) return null;
  const { levels, roads, town, place, outlook } = woodland;
  const sources = { cover, surface, type, colorAt, roads, town };
  const forest = growForest({ latitude, longitude }, levels[0], sources);
  if (!forest) return null;
  const look = lookoutOver([forest.surface, ...levels.slice(1)], forest);
  return { forest, glance: look(place, outlook, { withImagery: false }) };
}

/** 交给主线程、不必复制的内容 */
function buffersOf({ forest, glance }: Grown) {
  const { trees, tints, closeness, surface } = forest;
  const { foot, top, treetops, relief, bounds } = glance.skyline;
  const arrays = [trees, tints, closeness, surface.heights, surface.normals, surface.sky];
  return [...arrays, foot, top, relief, bounds, ...(treetops ? [treetops] : [])].map(
    ({ buffer }) => buffer as ArrayBuffer,
  );
}

self.onmessage = async ({ data }: MessageEvent<ForestRequest>) => {
  let reply: ForestReply;
  try {
    reply = { grown: await grow(data) };
  } catch (error) {
    reply = { error: String(error) };
  }
  const transfer = 'grown' in reply && reply.grown ? buffersOf(reply.grown) : [];
  self.postMessage(reply, { transfer });
};
