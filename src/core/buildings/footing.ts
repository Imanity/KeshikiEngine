import { fromHalf } from '../math/half-float.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { groundTrack } from '../terrain/geodesy.ts';
import type { LevelHeights } from '../terrain/ground-levels.ts';
import { toMercator, worldSize } from '../terrain/mercator.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import type { Solid } from './model-mesh.ts';

/** 楼脚的高度取占地四周这么宽范围内的最低处：高程数据混有楼高，占地之内偏高，米 */
const AROUND_M = 15;

/** 轮廓四周的地面有多低，相对机位地面；cells 为外接矩形的西、东、北、南，以一级地形的格计 */
export function lowestGround(level: LevelHeights, [west, east, north, south]: number[]) {
  const margin = AROUND_M / level.spacingM;
  const cell = (value: number) => Math.min(level.size - 1, Math.max(0, Math.floor(value)));
  let lowest = Number.POSITIVE_INFINITY;
  for (let y = cell(north - margin); y <= cell(south + margin); y++)
    for (let x = cell(west - margin); x <= cell(east + margin); x++)
      lowest = Math.min(lowest, fromHalf(level.heights[y * level.size + x]));
  return lowest;
}

/** 城市模型中的一栋楼，地面应当在多高处，相对机位地面；取覆盖此处的最细一级地形 */
export function groundUnder(
  levels: LevelHeights[],
  site: Point & Pick<Outlook, 'refraction'>,
  solid: Solid,
) {
  const { west, east, south, north } = solid;
  const at = (x: number, y: number) =>
    toMercator(...groundTrack(site, Math.atan2(x, y))(Math.hypot(x, y)));
  const [[left, top], [right, bottom]] = [at(west, north), at(east, south)];
  const [x, y] = [(west + east) / 2, (south + north) / 2];
  for (const level of levels) {
    const world = worldSize(level.zoom);
    const cells = [left, right].map((value) => value * world - level.left);
    cells.push(...[top, bottom].map((value) => value * world - level.top));
    if (Math.min(...cells) < 0 || Math.max(...cells) >= level.size) continue;
    return lowestGround(level, cells) - (x * x + y * y) * earthCurve(site);
  }
  throw new Error('城市模型在地形的范围以外');
}

/**
 * 一座城市的模型须整体移动多少，米。模型的高度自椭球面量起，地形自海平面量起，两者之差
 * （日本约 37 m）在一座城市中几乎不变，因此取各栋的底面与地面之差的中位数。
 * 不逐栋移到地面：有的楼底面画到了地下，有的邻近下沉的街道，楼顶会因此差出几米。
 */
export function settlingOf(buildings: { solid: Solid; groundM: number }[]) {
  const gaps = buildings.map(({ solid, groundM }) => groundM - solid.bottom).sort((a, b) => a - b);
  return gaps[gaps.length >> 1] ?? 0;
}
