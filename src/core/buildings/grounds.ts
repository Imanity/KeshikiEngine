import type { Point } from '../photometry/pollution-atlas.ts';
import type { SurveyedPatch } from '../terrain/foreground.ts';
import type { ElevationWindow } from '../terrain/ground-levels.ts';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { alongDeck, type Landmark, landmarksAround, type Shore } from './landmark.ts';

/** 高程数据把礁石抹开到轮廓以外这么远，米；岸线图中的轮廓也有这么大的出入 */
export const BLURRED_M = 10;
/** 被高程数据抹平的小丘，由占地往外以此坡度落回原来的地面。取自爪木埼四周的激光点云：20 m 外低 13 m */
const MOUND_SLOPE = 0.7;

/** 地标的占地，坐标为墨卡托地图上的位置（0–1）；长桥分作几块 */
export interface Ground {
  outline: [x: number, y: number][];
  /** 立在海中：地形、岸线与林地中的同一座礁石都由模型代替 */
  sea: boolean;
  /** 占地以外这么远以内不长树，米 */
  clearM: number;
  /** 实测的地面海拔，米 */
  groundM?: number;
  /** 脚下的地由另一座地标的模型画出，地形不必抬高 */
  onModel?: boolean;
  /** 岸上实测的海拔 */
  shore?: Shore;
  /** 地标的坐标 */
  origin: [x: number, y: number];
  /** 墨卡托地图的边长在此处折合多少米 */
  worldM: number;
}

/** 四周登记了占地的地标 */
export function groundsAround(point: Point): Ground[] {
  return landmarksAround(point).flatMap(({ landmark: { latitude, longitude, ground, deck } }) => {
    if (!ground) return [];
    const [x, y] = toMercator(latitude, longitude);
    // 0 级整张地图宽 worldSize(0) 像素
    const worldM = metersPerPixel(latitude, 0) * worldSize(0);
    const plots = deck
      ? alongDeck(deck).map((ring) => ring.map((corner) => [corner.x, corner.y] as const))
      : [ground.outline];
    const { clearings = [], ...rest } = ground;
    const settle = (
      plot: (typeof plots)[number],
      what: Pick<Ground, 'sea' | 'clearM'>,
    ): Ground => ({
      ...what,
      outline: plot.map(([east, north]) => [x + east / worldM, y - north / worldM]),
      origin: [x, y],
      worldM,
    });
    return [
      ...plots.map((plot) => settle(plot, { ...rest, sea: ground.sea === true })),
      ...clearings.map((plot) => settle(plot, { sea: false, clearM: 0 })),
    ];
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

type Bounds = ReturnType<typeof boundsOf>;

/** 逐格改动一块范围以内的海拔 */
function reshape(
  { zoom, left, top, size, elevations }: ElevationWindow,
  bounds: Bounds,
  change: (elevationM: number, x: number, y: number) => number,
) {
  const world = worldSize(zoom);
  const [firstRow, lastRow] = [bounds.top * world - top, bounds.bottom * world - top];
  const [firstColumn, lastColumn] = [bounds.left * world - left, bounds.right * world - left];
  for (let row = Math.max(0, Math.floor(firstRow)); row < Math.min(size, lastRow); row++)
    for (
      let column = Math.max(0, Math.floor(firstColumn));
      column < Math.min(size, lastColumn);
      column++
    ) {
      const at = row * size + column;
      const [x, y] = [(left + column + 0.5) / world, (top + row + 0.5) / world];
      elevations[at] = change(elevations[at], x, y);
    }
}

/** 岸上有实测海拔的一块 */
function shoreBounds({ origin: [x0, y0], worldM }: Ground, shore: Shore): SurveyedPatch {
  const { west, north, stepM, columns, elevationsM } = shore;
  const rows = elevationsM.length / columns;
  return {
    left: x0 + west / worldM,
    right: x0 + (west + (columns - 1) * stepM) / worldM,
    top: y0 - north / worldM,
    bottom: y0 - (north - (rows - 1) * stepM) / worldM,
  };
}

export const surveyedPatches = (grounds: Ground[]) =>
  grounds.flatMap((ground) => (ground.shore ? [shoreBounds(ground, ground.shore)] : []));

/** 某处实测的海拔，坐标以地标为原点，米；出了量过的一块为 null */
function shoreAt({ west, north, stepM, columns, elevationsM }: Shore, east: number, up: number) {
  const [across, down] = [(east - west) / stepM, (north - up) / stepM];
  const [column, row] = [Math.floor(across), Math.floor(down)];
  const rows = elevationsM.length / columns;
  if (column < 0 || row < 0 || column >= columns - 1 || row >= rows - 1) return null;
  const [fx, fy, i] = [across - column, down - row, row * columns + column];
  return (
    (1 - fy) * ((1 - fx) * elevationsM[i] + fx * elevationsM[i + 1]) +
    fy * ((1 - fx) * elevationsM[i + columns] + fx * elevationsM[i + columns + 1])
  );
}

/** 实测为海面的格子，四角的海拔都是 0；墨卡托地图上的位置 */
export const surveyedSea = (grounds: Ground[]) =>
  grounds.flatMap((ground) => {
    if (!ground.shore) return [];
    const { stepM, columns, elevationsM } = ground.shore;
    const { left, top } = shoreBounds(ground, ground.shore);
    const step = stepM / ground.worldM;
    return elevationsM.flatMap((_, i) => {
      const corners = [i, i + 1, i + columns, i + columns + 1];
      const [column, row] = [i % columns, Math.floor(i / columns)];
      return column < columns - 1 && corners.every((corner) => elevationsM[corner] === 0)
        ? [{ x: left + column * step, y: top + row * step, step }]
        : [];
    });
  });

/** 岸上以实测的海拔代替全球高程 */
function layShore(window: ElevationWindow, ground: Ground, shore: Shore) {
  const { worldM } = ground;
  const [x0, y0] = ground.origin;
  reshape(
    window,
    shoreBounds(ground, shore),
    (elevationM, x, y) => shoreAt(shore, (x - x0) * worldM, (y0 - y) * worldM) ?? elevationM,
  );
}

/** 地标的原点实测的海拔，山头的在海平面；没有登记时为 null。地形十几米一格，会把窄的台地抹低几米，地标不能跟着陷下去 */
export function surveyedFoot({ ground }: Pick<Landmark, 'ground'>) {
  if (!ground || ground.sea) return null;
  if (ground.hill) return 0;
  return ground.groundM ?? (ground.shore ? shoreAt(ground.shore, 0, 0) : null);
}

/**
 * 使地形与地标相合：海中的礁石由模型代替，地形削到海面；几十米见方的小丘会被高程数据抹平，抬到实测的海拔。
 * 削低时，往外每远 1 米许可高 1 米，旁边的陆地不致被切出一道立壁。
 */
export function settleGrounds(window: ElevationWindow, grounds: Ground[]) {
  for (const ground of grounds) {
    const { sea, groundM, onModel, shore } = ground;
    // 先铺岸上再削：护岸的边沿会被格子抹成伸进海里的斜坡，挡住礁石的脚
    if (shore) layShore(window, ground, shore);
    // 占地四周的一圈格子也须改动，插值后占地以内才处处相合
    const marginM = sea ? Math.max(BLURRED_M, window.spacingM) : 0.75 * window.spacingM;
    const beyond = (x: number, y: number) => Math.max(0, awayFrom(ground, x, y) - marginM);
    if (groundM !== undefined && !onModel)
      reshape(window, boundsOf(ground, marginM + groundM / MOUND_SLOPE), (elevationM, x, y) =>
        Math.max(elevationM, groundM - MOUND_SLOPE * beyond(x, y)),
      );
    else if (sea)
      reshape(window, boundsOf(ground, 4 * marginM), (elevationM, x, y) =>
        Math.min(elevationM, beyond(x, y)),
      );
  }
}
