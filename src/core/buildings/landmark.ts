import type { Point } from '../photometry/pollution-atlas.ts';
import { eastNorthOf } from '../terrain/geodesy.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import type { LookTags } from './appearance.ts';
import { Footprints } from './footprints.ts';
import { areaOf } from './massing.ts';
import type { ModelMesh } from './model-mesh.ts';
import type { Ring } from './outline.ts';

/** 应用自带的一座精细模型，代替地图与城市模型中的同一座 */
export interface Landmark extends Point {
  id: string;
  name: string;
  /** 每个顶点的东、北、上，以 latitude、longitude 处的地面为原点，米 */
  positions: Float32Array;
  /** 每三个为一个三角形，由外侧看去为逆时针 */
  indices: Uint32Array;
  /** 外观；没有写明的按大小估计，与其他楼相同 */
  looks: LookTags;
}

type Site = Point & Pick<Outlook, 'refraction'>;

/** 移到以机位的地面为原点；heightM 为它的地面相对机位地面的高度，返回值已计入地面的下弯 */
export function placeLandmark(landmark: Landmark, site: Site, heightM: number) {
  const { positions, indices, latitude, longitude } = landmark;
  const [east, north] = eastNorthOf(site)(landmark);
  // 两地的正北不平行：相距 50 km 时差约 0.3°
  const turn = (longitude - site.longitude) * Math.sin((latitude + site.latitude) / 2);
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const groundM = heightM - (east * east + north * north) * earthCurve(site);
  const placed = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3);
    placed.set([east + x * cos - y * sin, north + y * cos + x * sin, groundM + z], i);
  }
  const features = new Uint8Array(positions.length / 3);
  const mesh: ModelMesh = { positions: placed, uvs: null, features, indices };
  return { mesh, groundM };
}

/**
 * 俯视的凸包，用来认出地图上的同一座。铁塔的塔脚之间是空的，
 * 只看构件本身会漏掉。Andrew 1979 的单调链算法。
 */
export function hullOf(positions: Float32Array): Ring {
  const points = Array.from({ length: positions.length / 3 }, (_, i) => ({
    x: positions[3 * i],
    y: positions[3 * i + 1],
  })).sort((a, b) => a.x - b.x || a.y - b.y);
  const chain = (ordered: Ring) => {
    const kept: Ring = [];
    for (const point of ordered) {
      while (kept.length > 1) {
        const [a, b] = kept.slice(-2);
        if ((b.x - a.x) * (point.y - a.y) > (b.y - a.y) * (point.x - a.x)) break;
        kept.pop();
      }
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...chain(points), ...chain(points.reverse())];
}

/** 四周放宽 marginM 的凸包 */
function widen(hull: Ring, marginM: number): Ring {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / hull.length;
  const [east, north] = [mean(hull.map(({ x }) => x)), mean(hull.map(({ y }) => y))];
  return hull.map(({ x, y }) => {
    const scale = 1 + marginM / Math.hypot(x - east, y - north);
    return { x: east + (x - east) * scale, y: north + (y - north) * scale };
  });
}

/** 地图上的位置与精细模型略有出入，米 */
const MARGIN_M = 8;
/** 部件不到这么大，平方米；更大的是邻楼 */
const TRIMMING_M2 = 40;

/**
 * 地图把塔脚、尖塔等另画成小片，常落在模型的占地之外。
 * 照样画出便成了旁边的一根细柱，因此紧邻模型的小片都算它的一部分。
 */
export class Trimmings {
  private readonly around = new Footprints();

  add(hull: Ring, owner: number) {
    this.around.fill(widen(hull, MARGIN_M), owner);
  }

  /** 细长的小片取样时可能一处也取不到，因此逐个顶点判断 */
  has(outline: Ring) {
    const isInside = ({ x, y }: Ring[number]) => this.around.ownerAt(x, y) !== null;
    return areaOf([outline]) < TRIMMING_M2 && outline.every(isInside);
  }
}
