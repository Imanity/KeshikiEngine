import type { Point } from '../photometry/pollution-atlas.ts';
import type { ElevationWindow } from '../terrain/ground-levels.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { landmarksAround } from './landmark.ts';

/** 高程数据把礁石抹开到轮廓以外这么远，米；岸线图中的轮廓也有这么大的出入 */
export const BLURRED_M = 10;
/** 被高程数据抹平的小丘，由占地往外以此坡度落回原来的地面。取自爪木埼四周的激光点云：20 m 外低 13 m */
const MOUND_SLOPE = 0.7;

/** 地标的占地，坐标为墨卡托地图上的位置（0–1） */
export interface Ground {
  outline: [x: number, y: number][];
  /** 立在海中：地形、岸线与林地中的同一座礁石都由模型代替 */
  sea: boolean;
  /** 占地以外这么远以内不长树，米 */
  clearM: number;
  /** 实测的地面海拔，米 */
  groundM?: number;
  /** 墨卡托地图的边长在此处折合多少米 */
  worldM: number;
}

/** 四周登记了占地的地标 */
export function groundsAround(point: Point): Ground[] {
  return landmarksAround(point).flatMap(({ landmark: { latitude, longitude, ground } }) => {
    if (!ground) return [];
    const [x, y] = toMercator(latitude, longitude);
    // 0 级整张地图宽 worldSize(0) 像素
    const worldM = metersPerPixel(latitude, 0) * worldSize(0);
    const outline = ground.outline.map(([east, north]): [number, number] => [
      x + east / worldM,
      y - north / worldM,
    ]);
    return [{ ...ground, outline, sea: ground.sea === true, worldM }];
  });
}

/** 某处离凸的占地多远，米；在占地以内为 0 */
export function awayFrom({ outline, worldM }: Ground, x: number, y: number) {
  let [inside, nearest] = [true, Number.POSITIVE_INFINITY];
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[(i + 1) % outline.length];
    const [dx, dy] = [bx - ax, by - ay];
    // 占地自上而下看逆时针绕行，而 y 轴朝南
    if (dx * (y - ay) - dy * (x - ax) > 0) inside = false;
    const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
    const along = Math.min(1, Math.max(0, t));
    nearest = Math.min(nearest, Math.hypot(x - ax - along * dx, y - ay - along * dy));
  }
  return inside ? 0 : nearest * worldM;
}

/** 离占地 reachM 以内的一块，墨卡托地图上的位置 */
function boundsOf({ outline, worldM }: Ground, reachM: number) {
  const [xs, ys] = [0, 1].map((k) => outline.map((corner) => corner[k]));
  const margin = reachM / worldM;
  return {
    left: Math.min(...xs) - margin,
    right: Math.max(...xs) + margin,
    top: Math.min(...ys) - margin,
    bottom: Math.max(...ys) + margin,
  };
}

/** 离占地很近、不长树之处 */
export function clearedGrounds(grounds: Ground[]) {
  const plots = grounds.map((ground) => ({ ground, ...boundsOf(ground, ground.clearM) }));
  return (x: number, y: number) =>
    plots.some(
      ({ ground, left, right, top, bottom }) =>
        x >= left &&
        x <= right &&
        y >= top &&
        y <= bottom &&
        awayFrom(ground, x, y) <= ground.clearM,
    );
}

/**
 * 使地形与地标相合：海中的礁石由模型代替，地形削到海面；几十米见方的小丘会被高程数据抹平，抬到实测的海拔。
 * 削低时，往外每远 1 米许可高 1 米，旁边的陆地不致被切出一道立壁。
 */
export function settleGrounds(window: ElevationWindow, grounds: Ground[]) {
  const { zoom, left, top, size, spacingM, elevations } = window;
  const world = worldSize(zoom);
  for (const ground of grounds) {
    const { sea, groundM } = ground;
    if (!sea && groundM === undefined) continue;
    // 占地四周的一圈格子也须改动，插值后占地以内才处处相合
    const marginM = sea ? Math.max(BLURRED_M, spacingM) : 0.75 * spacingM;
    const bounds = boundsOf(
      ground,
      marginM + (groundM === undefined ? 3 * marginM : groundM / MOUND_SLOPE),
    );
    const [firstRow, firstColumn] = [bounds.top * world - top, bounds.left * world - left];
    const [lastRow, lastColumn] = [bounds.bottom * world - top, bounds.right * world - left];
    for (let row = Math.max(0, Math.floor(firstRow)); row < Math.min(size, lastRow); row++)
      for (
        let column = Math.max(0, Math.floor(firstColumn));
        column < Math.min(size, lastColumn);
        column++
      ) {
        const [x, y] = [(left + column + 0.5) / world, (top + row + 0.5) / world];
        const beyondM = Math.max(0, awayFrom(ground, x, y) - marginM);
        const at = row * size + column;
        elevations[at] =
          groundM === undefined
            ? Math.min(elevations[at], beyondM)
            : Math.max(elevations[at], groundM - MOUND_SLOPE * beyondM);
      }
  }
}
