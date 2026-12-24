import { toMercator } from './mercator.ts';
import { type Skyline, type Viewpoint, visitGround } from './skyline.ts';

/** 影像瓦片的编号，网页墨卡托，每块 256 像素 */
export interface ImageryTile {
  zoom: number;
  x: number;
  y: number;
}

/** 一个机位所需的影像；angle 为影像像素对应的视角，据此决定各处用哪一级 */
export interface GroundImagery {
  angle: number;
  /** 按载入的先后：先是粗略而铺满画面的几块，再由近到远 */
  tiles: ImageryTile[];
}

export const IMAGERY_TILE_SIZE = 256;
/** 14 级在中纬度约 8 m 一像素，已达到 Sentinel-2 的 10 m 分辨率 */
export const FINEST_ZOOM = 14;
export const COARSEST_ZOOM = 8;
/** 一个机位最多使用的瓦片数，即纹理数组的层数；WebGL2 保证至少 256 层，留一个层号表示没有 */
export const MAX_IMAGERY_TILES = 255;
/** 影像像素对应的视角。0.02° 相当于 24 mm 镜头在 4K 屏幕上的一个像素 */
const FINEST_ANGLE = (0.02 * Math.PI) / 180;
const EQUATOR_M = 40_075_016.686;

/** 先载入粗这么多级的瓦片铺满画面 */
const OVERVIEW_UP = 3;

export const tileKey = ({ zoom, x, y }: ImageryTile) => `${zoom}/${x}/${y}`;

/** 同一处粗 up 级的瓦片；没有那么粗的级别时为 null */
export const ancestorOf = ({ zoom, x, y }: ImageryTile, up: number): ImageryTile | null =>
  zoom - up >= COARSEST_ZOOM ? { zoom: zoom - up, x: x >> up, y: y >> up } : null;

const unique = (tiles: ImageryTile[]) => [
  ...new Map(tiles.map((tile) => [tileKey(tile), tile])).values(),
];

/** 连同各块所有更粗的瓦片，不重复 */
export const withAncestors = (tiles: ImageryTile[]) =>
  unique(
    tiles.flatMap((tile) =>
      Array.from(
        { length: tile.zoom - COARSEST_ZOOM + 1 },
        (_, up) => ancestorOf(tile, up) ?? [],
      ).flat(),
    ),
  );

/** 影像在某一距离上应取的级别；angle 为期望的像素视角 */
export const imageryZoomAt = (distanceM: number, latitude: number, angle: number) =>
  Math.min(
    FINEST_ZOOM,
    Math.max(
      COARSEST_ZOOM,
      Math.ceil(
        Math.log2((EQUATOR_M * Math.cos(latitude)) / (IMAGERY_TILE_SIZE * distanceM * angle)),
      ),
    ),
  );

/** 机位看得见的地面所需的影像。瓦片太多时整体降低分辨率。 */
export function imageryTiles(
  skyline: Skyline,
  viewpoint: Pick<Viewpoint, 'latitude' | 'longitude'>,
): GroundImagery {
  // 先按最细一级记下各处，降低分辨率时不必重新计算
  const nearest = new Map<number, number>();
  const world = 2 ** FINEST_ZOOM;
  visitGround(skyline, viewpoint, (_, distanceM, latitude, longitude) => {
    const [x, y] = toMercator(latitude, longitude).map((p) => Math.floor(p * world));
    const key = y * world + (((x % world) + world) % world);
    if (distanceM < (nearest.get(key) ?? Number.POSITIVE_INFINITY)) nearest.set(key, distanceM);
  });
  for (let angle = FINEST_ANGLE; ; angle *= Math.SQRT2) {
    const chosen = new Map<string, { tile: ImageryTile; distanceM: number }>();
    for (const [key, distanceM] of nearest) {
      const zoom = imageryZoomAt(distanceM, viewpoint.latitude, angle);
      const shrink = 2 ** (FINEST_ZOOM - zoom);
      const tile = {
        zoom,
        x: Math.floor((key % world) / shrink),
        y: Math.floor(Math.floor(key / world) / shrink),
      };
      const id = tileKey(tile);
      const former = chosen.get(id);
      if (!former || former.distanceM > distanceM) chosen.set(id, { tile, distanceM });
    }
    const nearFirst = [...chosen.values()]
      .sort((a, b) => a.distanceM - b.distanceM)
      .map(({ tile }) => tile);
    const overview = nearFirst.flatMap(
      (tile) => ancestorOf(tile, Math.min(OVERVIEW_UP, tile.zoom - COARSEST_ZOOM)) ?? [],
    );
    const tiles = unique([...overview, ...nearFirst]);
    if (tiles.length <= MAX_IMAGERY_TILES) return { angle, tiles };
  }
}
