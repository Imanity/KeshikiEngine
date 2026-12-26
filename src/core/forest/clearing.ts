import { WALL_STRIDE } from '../buildings/massing.ts';
import { KIND_SHIFT, ROAD_REACH_M, type RoadLevel, WIDTH_STEPS_PER_M } from '../roads/road-map.ts';
import { curvatureRadii } from '../terrain/geodesy.ts';
import { toMercator, windowAround, worldSize } from '../terrain/mercator.ts';
import { CROWN_REACH_M } from './canopy.ts';

/** 每格的边长，米 */
const CELL_M = 2;
/** 树干离路边与墙这么远，米 */
const VERGE_M = 1.5;
const BESIDE_WALL_M = 3;

interface Point {
  latitude: number;
  longitude: number;
}

/** 墙面，坐标以 site 为原点，每面的数值见 massing.ts */
export interface Walls {
  site: Point;
  walls: Float32Array;
}

export type RoadMap = Pick<RoadLevel, 'window' | 'distances' | 'kinds'>[];

/** 四周不能长树的地方：路面与楼。返回的函数判断墨卡托地图上某处（0–1）是否如此 */
export function clearingsAround(
  { latitude, longitude }: Point,
  roads: RoadMap | null,
  town: Walls | null,
) {
  const { zoom, left, top, size } = windowAround(latitude, longitude, CROWN_REACH_M, CELL_M);
  const world = worldSize(zoom);
  const cleared = new Uint8Array(size * size);
  if (roads)
    for (let row = 0; row < size; row++)
      for (let column = 0; column < size; column++) {
        const [x, y] = [(left + column + 0.5) / world, (top + row + 0.5) / world];
        if (isRoad(roads, x, y)) cleared[row * size + column] = 1;
      }
  if (town) {
    const mark = (x: number, y: number) => {
      const reach = Math.ceil(BESIDE_WALL_M / CELL_M);
      const [column, row] = [Math.floor(x * world) - left, Math.floor(y * world) - top];
      for (let v = Math.max(0, row - reach); v <= Math.min(size - 1, row + reach); v++)
        for (let u = Math.max(0, column - reach); u <= Math.min(size - 1, column + reach); u++)
          cleared[v * size + u] = 1;
    };
    const { site, walls } = town;
    const [x0, y0] = toMercator(site.latitude, site.longitude);
    const { primeVertical, meridional } = curvatureRadii(site.latitude);
    const perRadian = 1 / (2 * Math.PI * Math.cos(site.latitude));
    for (let i = 0; i < walls.length; i += WALL_STRIDE) {
      const [ax, ay, bx, by] = walls.subarray(i, i + 4);
      if (Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) > 2 * CROWN_REACH_M) continue;
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / CELL_M);
      for (let step = 0; step <= steps; step++) {
        const t = steps ? step / steps : 0;
        const [east, north] = [ax + t * (bx - ax), ay + t * (by - ay)];
        mark(x0 + (east / primeVertical) * perRadian, y0 - (north / meridional) * perRadian);
      }
    }
  }
  return (x: number, y: number) => {
    const [column, row] = [Math.floor(x * world) - left, Math.floor(y * world) - top];
    return (
      column >= 0 && row >= 0 && column < size && row < size && cleared[row * size + column] === 1
    );
  };
}

/** 取覆盖此处的最细一级道路图 */
function isRoad(roads: RoadMap, x: number, y: number) {
  for (const [level, { window, distances, kinds }] of roads.entries()) {
    const { zoom, left, top, size } = window;
    const world = worldSize(zoom);
    const [column, row] = [Math.floor(x * world) - left, Math.floor(y * world) - top];
    if (column < 0 || row < 0 || column >= size || row >= size) continue;
    const at = row * size + column;
    const width = kinds[at] & ((1 << KIND_SHIFT) - 1);
    if (width === 0) return false;
    const awayM = (Math.abs(distances[at] - 128) / 127) * ROAD_REACH_M * 2 ** level;
    return awayM < width / WIDTH_STEPS_PER_M + VERGE_M;
  }
  return false;
}
