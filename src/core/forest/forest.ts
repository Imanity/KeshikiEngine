import { clearedGrounds, groundsAround } from '../buildings/grounds.ts';
import {
  decodeElevations,
  encodeLevel,
  type GroundLevel,
  type LevelHeights,
} from '../terrain/ground-levels.ts';
import { positionIn, toMercator, worldSize } from '../terrain/mercator.ts';
import { canopyHeights, canopyLift, closenessOf, INCLUDED_M, type TreeCover } from './canopy.ts';
import { clearingsAround, type RoadMap, type Walls } from './clearing.ts';
import { crowdingAt, plant, type Stand } from './planting.ts';
import type { Trees } from './tree-line.ts';

/** 四周的树林。树的位置与样子为示意 */
export interface Forest extends Trees, Omit<ReturnType<typeof plant>, 'trees'> {
  /** 把远处的地面抬到林冠高度以后，最近的一级地形 */
  surface: GroundLevel;
  /** 林下有多荫蔽，与最近一级地形逐格对应，见 closenessOf */
  closeness: Uint8Array;
  /** 树高由两种高程之差推算；否则取一般的高度 */
  measured: boolean;
}

export interface ForestSources extends Pick<Stand, 'cover' | 'type' | 'colorAt'> {
  /** 含树冠的高程，见 canopyHeights；当地的地面高程没有去掉树冠时为 null */
  surface: Float32Array | null;
  roads: RoadMap | null;
  town: Walls | null;
}

/** 在 home 四周种树，并抬高远处的林冠；没有树林时为 null。level 为最近的一级地形 */
export function growForest(
  home: { latitude: number; longitude: number },
  level: LevelHeights,
  { surface, roads, town, ...sources }: ForestSources,
): Forest | null {
  const { cover } = sources;
  if (!cover.trees.includes(1)) return null;
  const { zoom, left, top, size, spacingM, outcrops } = level;
  const ground = { zoom, left, top, size, spacingM, outcrops, elevations: decodeElevations(level) };
  const here = toMercator(home.latitude, home.longitude);
  const center = positionIn(ground, ...here);
  const heightAt = canopyHeights(cover, ground, surface);
  const isClearing = clearingsAround(home, roads, town);
  const isGround = clearedGrounds(groundsAround(home));
  const isCleared = (x: number, y: number) => isClearing(x, y) || isGround(x, y);
  // 高程里含有树冠时，站在林中的人也一同被抬高，只有林外的人才看得出差别
  const includedM = surface ? 0 : INCLUDED_M * (1 - crowdingOver(cover, here));
  const world = worldSize(zoom);
  const lift = canopyLift(cover, heightAt, ground, {
    center,
    includedM,
    isCleared: (column, row) => isCleared((left + column + 0.5) / world, (top + row + 0.5) / world),
  });
  const planted = plant({
    ...home,
    ...sources,
    heightAt,
    lift,
    liftWindow: ground,
    includedM,
    isCleared,
  });
  if (planted.trees.length === 0 && !lift.some((height) => height > 0)) return null;
  for (let i = 0; i < lift.length; i++) ground.elevations[i] += lift[i];
  return {
    site: { latitude: home.latitude, longitude: home.longitude },
    ...planted,
    surface: encodeLevel(ground, level.groundElevationM),
    closeness: closenessOf(cover, ground, center),
    measured: surface !== null,
  };
}

const crowdingOver = (cover: TreeCover, [x, y]: [x: number, y: number]) =>
  crowdingAt(cover, ...positionIn(cover.window, x, y));
