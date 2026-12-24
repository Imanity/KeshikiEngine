import { RAD } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { curvatureRadii } from '../terrain/geodesy.ts';

/** 3D Tiles 目录中的一块，见 https://docs.ogc.org/cs/22-025r4/22-025r4.html */
export interface TilesetNode {
  /** region 为西、南、东、北，弧度，以及最低与最高处，米 */
  boundingVolume: { region?: number[] };
  content?: { uri: string };
  children?: TilesetNode[];
}

/** 城市模型的一块瓦片，或一座城市的目录 */
export interface ModelTile {
  url: string;
  /** 其中最高的楼看上去有多高，约数，弧度 */
  prominence: number;
}

/** 粗略覆盖日本，以外的地方不必查询目录 */
const JAPAN = { south: 20 * RAD, north: 46 * RAD, west: 122 * RAD, east: 154 * RAD };
/** 对马以西、日本海中央的一条斜线，与朝鲜半岛、俄罗斯隔开：经过的一点，与经度随纬度的变化 */
const STRAIT = { latitude: 34.5 * RAD, longitude: 129 * RAD, slope: 0.9 };

export const mayHaveModels = ({ latitude, longitude }: Point) =>
  latitude > JAPAN.south &&
  latitude < JAPAN.north &&
  longitude > JAPAN.west &&
  longitude < JAPAN.east &&
  longitude > STRAIT.longitude + STRAIT.slope * (latitude - STRAIT.latitude);

/** 看上去不到这么高的不必换成模型，弧度：30 m 高的楼在 600 m 以外，200 m 高的在 4 km 以外 */
const LEAST_PROMINENCE = 0.05;
/** 近处看得见的多是墙脚，这个距离以内一视同仁，米 */
const NEAR_M = 100;

function prominenceOf(region: number[], { latitude, longitude }: Point) {
  const [west, south, east, north, lowestM, highestM] = region;
  const { primeVertical, meridional } = curvatureRadii(latitude);
  const distanceM = Math.hypot(
    Math.max(0, west - longitude, longitude - east) * primeVertical * Math.cos(latitude),
    Math.max(0, south - latitude, latitude - north) * meridional,
  );
  return (highestM - lowestM) / Math.max(NEAR_M, distanceM);
}

/**
 * 目录中值得载入的各块；base 为目录的网址。只取最细的一级：
 * 实测较粗的各级每级丢掉约一半三角形，高楼多半缺了墙，晴空塔只剩几个悬空的环。
 */
export function prominentTiles(node: TilesetNode, base: string, site: Point): ModelTile[] {
  const { boundingVolume, content, children = [] } = node;
  if (!boundingVolume.region) throw new Error('城市模型的目录没有给出经纬度范围');
  const prominence = prominenceOf(boundingVolume.region, site);
  if (prominence < LEAST_PROMINENCE) return [];
  if (children.length > 0) return children.flatMap((child) => prominentTiles(child, base, site));
  return content ? [{ url: new URL(content.uri, base).href, prominence }] : [];
}
