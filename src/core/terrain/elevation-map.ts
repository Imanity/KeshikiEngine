import { groundsAround, settleGrounds, surveyedPatches } from '../buildings/grounds.ts';
import { type Outcrop, outcropAt } from '../buildings/outcrops.ts';
import { type Trees, treetopsOver } from '../forest/tree-line.ts';
import { type BuildingBulk, bareGround } from './bare-ground.ts';
import { ElevationGrid, type Peak, type TileLoader, wrapTile } from './elevation-grid.ts';
import { foregroundOver, patchAround } from './foreground.ts';
import {
  cutWindow,
  type ElevationWindow,
  encodeHeights,
  encodeLevel,
  FARTHEST_ZOOM,
  type GroundLevel,
  type LevelHeights,
  NEAREST_ZOOM,
  openLevel,
  sampler,
} from './ground-levels.ts';
import { type GroundImagery, imageryTiles } from './imagery-tiles.ts';
import { metersPerPixel, TERRAIN_TILE_SIZE as SIZE, toMercator, toPixel } from './mercator.ts';
import {
  computeSkyline,
  type ElevationLevel,
  FARTHEST_M,
  NEAREST_M,
  type Outlook,
  type Skyline,
  type Viewpoint,
} from './skyline.ts';

interface Point {
  latitude: number;
  longitude: number;
}

/** 每一级覆盖的半径，以瓦片边长计。越大越清晰，下载量按平方增长 */
const RING_RADIUS_TILES = 1;
const AZIMUTH_COUNT = 3600;
/** 死海湖岸；更低的数值是海底地形 */
const LOWEST_LAND_M = -430;

/** 由近到远逐级放粗，使各处的角分辨率大致相同。 */
function rings(latitude: number) {
  const result: { zoom: number; fromM: number; toM: number; spacingM: number }[] = [];
  let fromM = NEAREST_M;
  for (let zoom = NEAREST_ZOOM; zoom >= FARTHEST_ZOOM; zoom--) {
    const spacingM = metersPerPixel(latitude, zoom);
    const toM = zoom === FARTHEST_ZOOM ? FARTHEST_M : RING_RADIUS_TILES * SIZE * spacingM;
    if (toM > fromM) result.push({ zoom, fromM, toM: Math.min(toM, FARTHEST_M), spacingM });
    fromM = Math.max(fromM, toM);
  }
  return result;
}

/** 圆环内墨卡托比例相对机位处的最小与最大倍数。 */
function scaleRange(latitude: number, radiusM: number) {
  const extent = radiusM / 6.37e6;
  const scale = (lat: number) => Math.cos(latitude) / Math.max(0.05, Math.cos(lat));
  return [scale(Math.max(0, Math.abs(latitude) - extent)), scale(Math.abs(latitude) + extent)];
}

/** 瓦片与圆环 [from, to] 是否相交，单位为像素。 */
function touchesRing(dx: number, dy: number, from: number, to: number) {
  const near = Math.hypot(Math.max(0, dx, -dx - SIZE), Math.max(0, dy, -dy - SIZE));
  const far = Math.hypot(
    Math.max(Math.abs(dx), Math.abs(dx + SIZE)),
    Math.max(Math.abs(dy), Math.abs(dy + SIZE)),
  );
  return near <= to && far >= from;
}

/** 机位四周所需的高程瓦片；机位移动不超过 marginM 时仍然够用 */
export const terrainTiles = (latitude: number, longitude: number, marginM: number) =>
  rings(latitude).flatMap(({ zoom, fromM, toM, spacingM }) => {
    const [cx, cy] = toPixel(latitude, longitude, zoom);
    // 墨卡托比例随纬度变化，两侧留出余量；另加 2 像素供双线性插值。最近一级还要覆盖机位自身
    const [narrow, wide] = scaleRange(latitude, toM);
    const [from, to] = [
      zoom === NEAREST_ZOOM ? 0 : (narrow * fromM - marginM) / spacingM - 2,
      (wide * toM + marginM) / spacingM + 2,
    ];
    const [tx, ty] = [Math.floor(cx / SIZE), Math.floor(cy / SIZE)];
    const reach = Math.ceil(to / SIZE);
    const tiles: { zoom: number; x: number; y: number }[] = [];
    for (let y = Math.max(0, ty - reach); y <= Math.min(2 ** zoom - 1, ty + reach); y++)
      for (let x = tx - reach; x <= tx + reach; x++)
        if (touchesRing(x * SIZE - cx, y * SIZE - cy, from, to))
          tiles.push({ zoom, x: wrapTile(x, zoom), y });
    return tiles;
  });

/** 就现有的地形再看一次的结果 */
export interface Glance {
  /** 脚下地面的海拔，米 */
  elevationM: number;
  skyline: Skyline;
  /** 看得见的地面所需的卫星影像；没有要求时为 null */
  imagery: GroundImagery | null;
}

export interface Terrain extends Glance {
  outlook: Outlook;
  imagery: GroundImagery;
  /** 机位四周的地形，由近到远逐级放粗一倍 */
  levels: GroundLevel[];
  /** 按实测海拔抬高的山峰数；山峰数据不可用时为 null */
  raisedPeaks: number | null;
}

/**
 * 载入机位四周的高程，用已知山峰与地标处的实测修正后计算天际线。outcrops 为走得到的礁石。
 * marginM 为多载入的宽度：保存供离线使用时，在这个范围内移动机位也不缺瓦片。
 */
export async function surveyTerrain(
  latitude: number,
  longitude: number,
  outlook: Outlook,
  loader: TileLoader,
  peaks: Promise<Peak[] | null>,
  outcrops: Promise<Outcrop[]>,
  marginM = 0,
): Promise<Terrain> {
  const levels = rings(latitude).map((ring) => ({ ...ring, grid: new ElevationGrid(ring.zoom) }));
  await Promise.all(
    terrainTiles(latitude, longitude, marginM).map(({ zoom, x, y }) =>
      levels.find((level) => level.zoom === zoom)?.grid.load(x, y, loader),
    ),
  );

  // 逐级修正，每一级都要抬高，不能在首个成功后停下
  const raise = (peak: Peak) => levels.filter(({ grid }) => grid.raise(peak)).length > 0;
  const raisedPeaks = (await peaks)?.filter(raise).length ?? null;

  const windows = levels.map(({ grid, zoom }) => cutWindow(grid, zoom, latitude, longitude));
  const grounds = groundsAround({ latitude, longitude });
  for (const window of windows) settleGrounds(window, grounds);
  windows[0].patches = surveyedPatches(grounds);
  windows[0].outcrops = await outcrops;
  const elevationM = settle(windows, { latitude, longitude });
  const skyline = skylineOf(windows, { latitude, longitude, elevationM, ...outlook });
  return {
    elevationM,
    outlook,
    skyline,
    imagery: imageryTiles(skyline, { latitude, longitude }),
    levels: windows.map((window) => encodeLevel(window, elevationM)),
    raisedPeaks,
  };
}

/** 求机位脚下的海拔；地形低于下限与缺少数据之处，在原处改为下限 */
function settle(windows: ElevationWindow[], site: Point) {
  const raw = sampler(windows[0])(...toMercator(site.latitude, site.longitude));
  const elevationM = raw < LOWEST_LAND_M ? 0 : raw;
  if (Number.isNaN(elevationM)) throw new Error('机位处没有高程数据');
  // 海面以海拔 0 计；机位本身在洼地时保留负海拔
  const floor = Math.min(0, elevationM);
  for (const { elevations } of windows)
    elevations.forEach((value, i) => {
      // 缺少瓦片处为 NaN，也取下限
      if (!(value > floor)) elevations[i] = floor;
    });
  return Math.max(elevationM, outcropAt(windows[0].outcrops, site));
}

/** 其中最高处的海拔；缺少数据之处须已填好 */
function highestIn({ elevations }: ElevationWindow) {
  let highest = elevations[0];
  for (let i = 1; i < elevations.length; i++) if (elevations[i] > highest) highest = elevations[i];
  return highest;
}

function skylineOf(windows: ElevationWindow[], viewpoint: Viewpoint) {
  const levels: ElevationLevel[] = rings(viewpoint.latitude).map(({ fromM, toM, spacingM }, i) => ({
    fromM,
    toM,
    spacingM,
    sample: sampler(windows[i]),
    highestM: highestIn(windows[i]),
  }));
  const patch = patchAround(windows[0].patches, viewpoint);
  const foreground = patch && foregroundOver(levels[0].sample, viewpoint, patch);
  return computeSkyline(viewpoint, levels, AZIMUTH_COUNT, foreground);
}

/**
 * 地形不变，换个位置、高度或光路再看。返回的函数可以反复使用；不能走出 isWithin 的范围。
 * trees 为立在地面上的树，没有时为 null
 */
export function lookoutOver(levels: LevelHeights[], trees: Trees | null) {
  const windows = levels.map(openLevel);
  const terrainAt = sampler(windows[0]);
  return (
    { latitude, longitude }: Point,
    outlook: Outlook,
    { withImagery }: { withImagery: boolean },
  ): Glance => {
    const elevationM = Math.max(
      terrainAt(...toMercator(latitude, longitude)),
      outcropAt(windows[0].outcrops, { latitude, longitude }),
    );
    const viewpoint = { latitude, longitude, elevationM, ...outlook };
    const skyline = skylineOf(windows, viewpoint);
    if (trees) {
      const patch = patchAround(windows[0].patches, viewpoint);
      skyline.treetops = treetopsOver(trees, viewpoint, terrainAt, AZIMUTH_COUNT, patch);
    }
    const imagery = withImagery ? imageryTiles(skyline, { latitude, longitude }) : null;
    return { elevationM, skyline, imagery };
  };
}

/** 去掉楼高以后，地形中有变化的部分 */
export interface LoweredTerrain extends Pick<Terrain, 'elevationM' | 'skyline'> {
  /** 由近到远；只有最近的一级重新计算了法线与天光 */
  levels: (Pick<GroundLevel, 'groundElevationM' | 'heights' | 'highestM'> & Partial<GroundLevel>)[];
}

/** 去掉混在高程中的楼高，见 bare-ground.ts；几乎没有改动时为 null */
export function lowerTowns(
  levels: LevelHeights[],
  bulk: BuildingBulk,
  { latitude, longitude }: Point,
  outlook: Outlook,
): LoweredTerrain | null {
  const windows = levels.map(openLevel);
  const elevations = bareGround(windows[0], bulk);
  if (!elevations) return null;
  windows[0].elevations = elevations;
  const elevationM = settle(windows, { latitude, longitude });
  return {
    elevationM,
    skyline: skylineOf(windows, { latitude, longitude, elevationM, ...outlook }),
    levels: windows.map((window, i) =>
      i === 0 ? encodeLevel(window, elevationM) : encodeHeights(window, elevationM),
    ),
  };
}
