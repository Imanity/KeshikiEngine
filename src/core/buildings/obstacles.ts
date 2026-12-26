import { RAD } from '../math/vec3.ts';
import { ridgeAltitude, type Skyline, skylineAltitude } from '../terrain/skyline.ts';
import { columnAt, type Silhouette } from './silhouette.ts';

/** 天际轮廓上的一栋楼 */
export interface Tower {
  /** 地图上没有名称的为 null */
  name: string | null;
  /** 离地的高度，米 */
  heightM: number;
  /** 高度是估计的 */
  guessed: boolean;
}

/** 地图上的名称，优先取简体中文 */
export function nameOf(tags: { '@name'?: string; names?: string }) {
  const { common } = JSON.parse(tags.names ?? '{}') as { common?: Record<string, string> };
  return common?.['zh-Hans'] ?? common?.zh ?? tags['@name'] ?? null;
}

export interface Townscape {
  silhouette: Silhouette;
  /** 轮廓的 owners 所指的楼 */
  towers: Tower[];
}

/** 只留下在轮廓上露面的楼：密集处有近十万栋，其余的不必传给主线程 */
export function townscapeOf(outline: Silhouette, all: Tower[]): Townscape {
  const towers: Tower[] = [];
  const kept = new Map<number, number>();
  const owners = outline.owners.map((owner) => {
    const index = kept.get(owner) ?? towers.push(all[owner]) - 1;
    kept.set(owner, index);
    return index;
  });
  return { silhouette: { ...outline, owners }, towers };
}

/** 某方位上挡住天空的东西；既不是楼也不是树时是地面 */
export interface Obstacle {
  altitude: number;
  building: Tower | null;
  trees: boolean;
}

/** 某方位上，由山脊、树与建筑中最高的一个挡住天空；没有地形数据时按平直的地平线 */
export function obstacleAt(
  skyline: Skyline | null,
  townscape: Townscape | null,
  azimuth: number,
): Obstacle {
  const altitude = skyline ? skylineAltitude(skyline, azimuth) : 0;
  if (townscape) {
    const { silhouette, towers } = townscape;
    const column = columnAt(azimuth);
    const top = silhouette.tops[column];
    if (top > altitude)
      return { altitude: top, building: towers[silhouette.owners[column]], trees: false };
  }
  const trees = skyline !== null && altitude > ridgeAltitude(skyline, azimuth);
  return { altitude, building: null, trees };
}

/** 天体露出或隐没时，越过的是什么 */
export interface Contact extends Pick<Obstacle, 'building' | 'trees'> {
  /** 越过顶端，而不是侧边 */
  overTop: boolean;
}

/** 时刻只精确到 1 秒，取稍早与稍晚处判断两侧 */
const BESIDE_MS = 3_000;
/** 其间天体至多移动 0.025°。轮廓落差比这大得多的，是楼的侧边 */
const STEEP = 0.1 * RAD;

/** 可见时段的一端越过了什么；outward 为 −1 是开始，1 是结束 */
export function contactAt(
  timeMs: number,
  outward: -1 | 1,
  azimuthAt: (timeMs: number) => number,
  obstacle: (azimuth: number) => Obstacle,
): Contact {
  const behind = obstacle(azimuthAt(timeMs + outward * BESIDE_MS));
  const beside = obstacle(azimuthAt(timeMs - outward * BESIDE_MS));
  const { building, trees } = behind;
  return { building, trees, overTop: behind.altitude - beside.altitude < STEEP };
}
