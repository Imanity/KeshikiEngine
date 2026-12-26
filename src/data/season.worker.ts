import { LEVEL_REACH, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import { type ImageryTile, IMAGERY_TILE_SIZE as TILE } from '../core/terrain/imagery-tiles.ts';
import { metersPerPixel } from '../core/terrain/mercator.ts';
import {
  compareSeason,
  SEASON_LEVEL,
  SEASON_SIZE,
  seasonWindows,
} from '../core/terrain/season-colors.ts';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import { visibleCells } from '../core/terrain/snow-survey.ts';
import { decodeMosaic, fetchMosaic } from './mosaic-tiles.ts';
import { pack, unpack } from './packed-file.ts';
import { latestFirst } from './place-cache.ts';
import { retry } from './retry.ts';
import type { Season, SeasonReply, SeasonRequest } from './season.ts';
import { type Area, collectColors } from './season-scenes.ts';
import { BUCKET } from './sentinel.ts';

/** 缓存只接受网址作键；内容由多份影像拼成，借用影像的存放处 */
const KEY = `${BUCKET}/season`;
const PATIENCE_MS = 30_000;
/** 离此刻不到这么久的日期，离线时可用留存的颜色代替 */
const RECENT_MS = 15 * DAY_MS;
/** 某天的影像占不到这一比例时，不列为来源 */
const MENTIONED = 0.05;

/** 各幅需要哪些格子。近处一幅全要，移动后不必重找；远处只要看得见的，连同近处一幅的范围 */
function areasAround({ latitude, longitude, skyline }: SeasonRequest): Area[] {
  const nearReachM = LEVEL_REACH * metersPerPixel(latitude, NEAREST_ZOOM - SEASON_LEVEL);
  return seasonWindows(latitude, longitude).map((window, i) => {
    if (i === 0) return { window, wanted: new Uint8Array(SEASON_SIZE ** 2).fill(1) };
    const wanted = visibleCells(window, skyline, { latitude, longitude }, nearReachM);
    const [from, to] = [SEASON_SIZE / 4, (3 * SEASON_SIZE) / 4];
    for (let row = from; row < to; row++)
      wanted.fill(1, row * SEASON_SIZE + from, row * SEASON_SIZE + to);
    return { window, wanted };
  });
}

/** 现有影像在窗口各格中的颜色，第四项为有无 */
async function mosaicIn({ window, wanted }: Area) {
  const { left, top, size } = window;
  // 影像瓦片的边长是地形瓦片的一半，级数因此多 1
  const zoom = window.zoom + 1;
  const tiles = new Map<string, ImageryTile>();
  wanted.forEach((value, i) => {
    if (!value) return;
    const x = Math.floor((left + (i % size)) / TILE);
    const y = Math.floor((top + Math.floor(i / size)) / TILE);
    tiles.set(`${x}/${y}`, { zoom, x, y });
  });
  const mosaic = new Uint8Array(4 * size * size);
  await Promise.all(
    [...tiles.values()].map(async ({ x, y }) => {
      const world = 2 ** zoom;
      const tile = { zoom, x: ((x % world) + world) % world, y };
      const pixels = await retry(async () => decodeMosaic(await fetchMosaic(tile)));
      const [column, row] = [x * TILE - left, y * TILE - top];
      const [from, to] = [Math.max(0, -column), Math.min(TILE, size - column)];
      for (let v = Math.max(0, -row); v < Math.min(TILE, size - row); v++)
        mosaic.set(
          pixels.subarray(4 * (v * TILE + from), 4 * (v * TILE + to)),
          4 * ((row + v) * size + column + from),
        );
    }),
  );
  return mosaic;
}

async function make(request: SeasonRequest): Promise<Season | null> {
  const areas = areasAround(request);
  const [days, mosaics] = await Promise.all([
    collectColors(areas, request.dateMs, (progress) =>
      self.postMessage({ progress } satisfies SeasonReply),
    ),
    Promise.all(areas.map(mosaicIn)),
  ]);
  if (days.length === 0) return null;
  const compared = areas.map((_, i) =>
    compareSeason(
      days.map(({ samples }) => samples[i]),
      mosaics[i],
    ),
  );
  const known = compared.filter((map) => map !== null);
  if (known.length < areas.length) return null;
  return {
    maps: known.map(({ pixels }) => pixels),
    windows: areas.map(({ window }) => window),
    daysMs: days
      .filter((_, day) => known[0].shares[day] >= MENTIONED)
      .map(({ dayMs }) => dayMs)
      .sort((a, b) => a - b),
  };
}

type Index = Omit<Season, 'maps'> | null;

function packSeason(season: Season | null) {
  if (!season) return pack(null, []);
  const { maps, ...index } = season;
  return pack(index, maps);
}

async function unpackSeason(response: Response): Promise<Season | null> {
  const { index, take } = await unpack<Index>(response);
  return index && { ...index, maps: index.windows.map(({ size }) => take(4 * size ** 2)) };
}

async function load(request: SeasonRequest) {
  if (Math.abs(request.dateMs - Date.now()) > RECENT_MS) return make(request);
  const load = async () => packSeason(await make(request));
  return unpackSeason(await latestFirst(KEY, request, load, request.keepIn, PATIENCE_MS));
}

self.onmessage = async ({ data }: MessageEvent<SeasonRequest>) => {
  let reply: SeasonReply;
  try {
    reply = { season: await load(data) };
  } catch (error) {
    reply = { error: String(error) };
  }
  const maps = 'season' in reply && reply.season ? reply.season.maps : [];
  self.postMessage(reply, { transfer: maps.map(({ buffer }) => buffer as ArrayBuffer) });
};
