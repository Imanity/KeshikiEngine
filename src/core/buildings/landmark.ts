import { RAD, type Vec3 } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { distanceBetween, eastNorthOf } from '../terrain/geodesy.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import { seedOf } from './appearance.ts';
import { Footprints } from './footprints.ts';
import type { LandmarkShape } from './landmark-file.ts';
import catalog from './landmarks.json' with { type: 'json' };
import { areaOf, bayWidth, type Facade, floorHeight, paint, toByte } from './massing.ts';
import { type ModelMesh, type Placement, planOf, type Solid, solidsOf } from './model-mesh.ts';
import type { Ring } from './outline.ts';

/** 精细模型中的一个构件，颜色处处相同 */
export interface LandmarkPart {
  /** 顶点数；各构件的顶点依次排列 */
  vertices: number;
  /** 反照率，线性 RGB */
  color: Vec3;
  /** 整片的玻璃：映出天空，夜里亮着窗灯；窗框另有构件 */
  glass?: true;
  /** 夜间的灯光在竖直的面上的照度，lx，线性 RGB */
  lamp?: Vec3;
  /** 灯光只照到离地这么高以上，米 */
  litAboveM?: number;
}

/** 一座有精细模型的地标，画面中代替地图与城市模型中的同一座。目录文件中的经纬度为度 */
export interface Landmark extends Point {
  id: string;
  /** 中文名称 */
  name: string;
  heightM: number;
  parts: LandmarkPart[];
}

/** 目录由 tools/build-landmarks.ts 生成 */
export const LANDMARKS: Landmark[] = (catalog as Landmark[]).map((landmark) => ({
  ...landmark,
  latitude: landmark.latitude * RAD,
  longitude: landmark.longitude * RAD,
}));

/** 画出多远以内的，米。300 m 高的塔在这么远处约 0.3°，仍认得出 */
export const LANDMARK_REACH_M = 50_000;

/** 四周的地标，由近到远 */
export const landmarksAround = (point: Point) =>
  LANDMARKS.map((landmark) => ({ landmark, distanceM: distanceBetween(point, landmark) }))
    .filter(({ distanceM }) => distanceM <= LANDMARK_REACH_M)
    .sort((a, b) => a.distanceM - b.distanceM);

type Site = Point & Pick<Outlook, 'refraction'>;

/** 移到以机位的地面为原点；heightM 为它的地面相对机位地面的高度，返回值已计入地面的下弯 */
export function placeLandmark(
  { latitude, longitude, parts }: Landmark,
  { positions, normals, indices }: LandmarkShape,
  site: Site,
  heightM: number,
) {
  const center = eastNorthOf(site)({ latitude, longitude });
  const [east, north] = center;
  // 两地的正北不平行：相距 50 km 时差约 0.3°
  const angle = (longitude - site.longitude) * Math.sin((latitude + site.latitude) / 2);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const turn = (vectors: Float32Array, [dx, dy, dz]: Vec3) => {
    const turned = new Float32Array(vectors.length);
    for (let i = 0; i < vectors.length; i += 3) {
      const [x, y, z] = vectors.subarray(i, i + 3);
      turned.set([dx + x * cos - y * sin, dy + y * cos + x * sin, dz + z], i);
    }
    return turned;
  };
  const groundM = heightM - (east * east + north * north) * earthCurve(site);
  const features = new Uint8Array(positions.length / 3);
  let first = 0;
  for (const [i, { vertices }] of parts.entries()) {
    features.fill(i, first, first + vertices);
    first += vertices;
  }
  const mesh: ModelMesh = {
    positions: turn(positions, [east, north, groundM]),
    normals: turn(normals, [0, 0, 0]),
    uvs: null,
    features,
    indices,
  };
  return { mesh, center, groundM };
}

/** 夜间照明的照度，以此为 1 存入顶点，lx */
export const MOST_LAMP_LUX = 1000;
/** 灯光照到多高以上，以此为 1 存入顶点，米 */
export const HIGHEST_LAMP_M = 1020;

/** 各个构件怎样画，与 placeLandmark 的 features 对应 */
export function dressLandmark(
  { id, heightM, parts }: Landmark,
  { center, groundM }: Pick<ReturnType<typeof placeLandmark>, 'center' | 'groundM'>,
  owner: number,
): Placement[] {
  const seed = seedOf(id);
  return parts.map(({ color, glass, lamp = [0, 0, 0], litAboveM = 0 }) => {
    const facade: Facade = glass ? 'glass' : 'blank';
    return {
      center,
      raiseM: 0,
      // 悬空的构件就该悬空，墙脚不向下延伸
      baseM: Number.NEGATIVE_INFINITY,
      groundM,
      floorM: floorHeight(heightM),
      bayM: bayWidth(seed),
      seed,
      tint: paint(color, facade),
      roofTint: paint(color, 'blank'),
      glow: [...lamp.map((lux) => toByte(lux / MOST_LAMP_LUX)), toByte(litAboveM / HIGHEST_LAMP_M)],
      owner,
    };
  });
}

/** 从眼睛平视四周，看有多少个方位被近处的构件挡住 */
const DIRECTIONS = 90;
const SURROUNDED = 0.95;

/**
 * 眼睛是否在它的塔身或墙里：四面都被挡住，不如当它不存在。
 * 站在铁塔的塔脚之间、开敞的平台上时，仍看得见四周，照样画出。
 */
export function surroundsEye({ positions, indices }: ModelMesh, eyeHeightM: number) {
  const blocked = new Uint8Array(DIRECTIONS);
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [0, 1, 2].map((k) => {
      const corner = 3 * indices[i + k];
      return positions.subarray(corner, corner + 3);
    });
    /** 与眼睛等高的水平面相交的线段的两端，所在的方位 */
    const ends = corners.flatMap(([ax, ay, az], k) => {
      const [bx, by, bz] = corners[(k + 1) % 3];
      if (az < eyeHeightM === bz < eyeHeightM) return [];
      const t = (eyeHeightM - az) / (bz - az);
      return [Math.atan2(ax + t * (bx - ax), ay + t * (by - ay))];
    });
    if (ends.length < 2) continue;
    const [from, to] = ends.map((azimuth) => (azimuth / (2 * Math.PI)) * DIRECTIONS);
    // 取较短的一边
    const span = ((((to - from) / DIRECTIONS + 1.5) % 1) - 0.5) * DIRECTIONS;
    const [low, high] = [Math.min(from, from + span), Math.max(from, from + span)];
    for (let k = Math.ceil(low); k <= high; k++) blocked[(k + 2 * DIRECTIONS) % DIRECTIONS] = 1;
  }
  return blocked.reduce((sum, value) => sum + value, 0) >= SURROUNDED * DIRECTIONS;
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

  has(outline: Ring) {
    const isInside = ({ x, y }: Ring[number]) => this.ownerAt(x, y) !== null;
    return areaOf([outline]) < TRIMMING_M2 && outline.every(isInside);
  }

  /** 某处紧邻哪一座地标，没有时为 null */
  ownerAt(east: number, north: number) {
    return this.around.ownerAt(east, north);
  }
}

/** 实测的一栋楼，占地有这么多在地标以内，便是同一座 */
const MOSTLY = 0.5;
/** 高度到地标的这么多，便是地标与别的楼连成的一栋 */
const RISING = 0.5;

/**
 * 由实测的城市模型中去掉地标，返回余下各栋的大小与位置。占地大半在地标以内的整栋去掉；
 * 晴空塔与脚下的商场登记为一栋，这样连成一片的只去掉地标处的三角形。
 */
export function removeLandmarks(
  meshes: ModelMesh[],
  footprints: Footprints,
  trimmings: Trimmings,
  heightOf: (owner: number) => number,
) {
  const solids = solidsOf(meshes);
  const coveredM2 = new Map<number, number>();
  for (const { positions, features, indices } of meshes)
    for (let i = 0; i < indices.length; i += 3) {
      const corners = [indices[i], indices[i + 1], indices[i + 2]];
      const mean = (k: number) =>
        corners.reduce((sum, corner) => sum + positions[3 * corner + k], 0) / 3;
      if (footprints.ownerAt(mean(0), mean(1)) === null) continue;
      const { twice } = planOf(positions, corners[0], corners[1], corners[2]);
      const feature = features[corners[0]];
      coveredM2.set(feature, (coveredM2.get(feature) ?? 0) + Math.max(0, twice) / 2);
    }
  let removed = false;
  for (const mesh of meshes) {
    const { positions, features, indices } = mesh;
    const isLandmark = (corner: number, solid: Solid) => {
      const owner = trimmings.ownerAt(positions[3 * corner], positions[3 * corner + 1]);
      return owner !== null && solid.top - solid.bottom > RISING * heightOf(owner);
    };
    const kept = indices.filter((_, i) => {
      const corners = indices.subarray(i - (i % 3), i - (i % 3) + 3);
      const feature = features[corners[0]];
      const solid = solids[feature];
      if (!solid) return true;
      if ((coveredM2.get(feature) ?? 0) > MOSTLY * solid.areaM2) return false;
      return !corners.every((corner) => isLandmark(corner, solid));
    });
    removed ||= kept.length < indices.length;
    mesh.indices = kept;
  }
  return removed ? solidsOf(meshes) : solids;
}
