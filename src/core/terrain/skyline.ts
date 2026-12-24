import { groundTrack } from './geodesy.ts';
import { toMercator } from './mercator.ts';

/** 某一距离范围内使用的高程数据 */
export interface ElevationLevel {
  fromM: number;
  toM: number;
  /** 数据网格间距，决定采样步长 */
  spacingM: number;
  /** 墨卡托地图上某处（0–1）的海拔，米；没有数据时为 NaN */
  sample(x: number, y: number): number;
}

/** 从机位看到的地形全景。 */
export interface Skyline {
  azimuthCount: number;
  /** 每个方位上最近处地面的视高度，弧度 */
  foot: Float32Array;
  /** 每个方位上天际线的视高度，弧度 */
  top: Float32Array;
  /**
   * 看得见的地面有多远，[RELIEF_ROWS × 方位]，首行为 foot，末行为 top，其间均匀取样。
   * 距离取对数后编码，误差在万分之一以内。
   */
  relief: Uint16Array;
  /** 每个像素及其周围最近与最远的距离，[RELIEF_ROWS × 方位 × 2]，供着色器逐像素求交；编码较粗 */
  bounds: Uint8Array;
}

/** 怎样望出去；二者改变时，地形与建筑本身不变 */
export interface Outlook {
  /** 眼睛离地的高度 */
  eyeHeightM: number;
  /** 是否计入大气折射；不计时光线沿直线传播，只供与几何位置对照 */
  refraction: boolean;
}

/** 站着看 */
export const STANDING: Outlook = { eyeHeightM: 2, refraction: true };
/** 贴着地面的三脚架，到高楼的观景台 */
export const EYE_HEIGHT_RANGE_M = [0.1, 200] as const;

export interface Viewpoint extends Outlook {
  latitude: number;
  longitude: number;
  /** 机位地面的海拔，米 */
  elevationM: number;
}

export const RELIEF_ROWS = 256;
export const NEAREST_M = 100;
export const FARTHEST_M = 400_000;
export const EARTH_RADIUS_M = 6_371_000;
/** 地面附近光线弯曲的程度（地球半径与光线曲率半径之比），测量学常用值 */
const REFRACTION_COEFFICIENT = 0.13;
export const bendingOf = (refraction: boolean) => (refraction ? REFRACTION_COEFFICIENT : 0);
/** 地面下弯与光线弯曲合计，每米² 下沉的米数；与 shaders/terrain.glsl 的 CURVE 一致 */
export const earthCurve = ({ refraction }: Pick<Outlook, 'refraction'>) =>
  (1 - bendingOf(refraction)) / (2 * EARTH_RADIUS_M);

/** 某一距离上，地面海拔 → 视高度，计入地球曲率与地面大气折射。 */
function sightline(eyeElevationM: number, distanceM: number, refraction: boolean) {
  const theta = distanceM / EARTH_RADIUS_M;
  const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
  const eye = EARTH_RADIUS_M + eyeElevationM;
  const lift = (bendingOf(refraction) * theta) / 2;
  return (elevationM: number) => {
    const target = EARTH_RADIUS_M + elevationM;
    return Math.atan((target * cos - eye) / (target * sin)) + lift;
  };
}

export const apparentAltitude = (
  eyeElevationM: number,
  elevationM: number,
  distanceM: number,
  refraction = true,
) => sightline(eyeElevationM, distanceM, refraction)(elevationM);

/** 距离编码后跨越的对数范围 */
export const LOG_RANGE = Math.log(FARTHEST_M / NEAREST_M);
const CODES = 65_535;

const encodeDistance = (distanceM: number) =>
  Math.round((CODES * Math.log(distanceM / NEAREST_M)) / LOG_RANGE);
const decodeDistance = (code: number) => NEAREST_M * Math.exp((code / CODES) * LOG_RANGE);

/** 求范围时查看的邻域：陡峭的山脊在相邻两列间会错开好几行 */
const BOUNDS_REACH = { columns: 1, rows: 3 };

function findBounds(relief: Uint16Array, azimuthCount: number) {
  const bounds = new Uint8Array(relief.length * 2);
  const { columns, rows } = BOUNDS_REACH;
  /** 各列自身上下若干行内的最近与最远 */
  const [nearest, farthest] = [relief.slice(), relief.slice()];
  for (let row = 0; row < RELIEF_ROWS; row++)
    for (let a = 0; a < azimuthCount; a++) {
      const i = row * azimuthCount + a;
      const [from, to] = [Math.max(0, row - rows), Math.min(RELIEF_ROWS - 1, row + rows)];
      for (let r = from; r <= to; r++) {
        const code = relief[r * azimuthCount + a];
        if (code < nearest[i]) nearest[i] = code;
        if (code > farthest[i]) farthest[i] = code;
      }
    }
  for (let row = 0; row < RELIEF_ROWS; row++)
    for (let a = 0; a < azimuthCount; a++) {
      let [near, far] = [CODES, 0];
      for (let d = -columns; d <= columns; d++) {
        const i = row * azimuthCount + ((a + d + azimuthCount) % azimuthCount);
        near = Math.min(near, nearest[i]);
        far = Math.max(far, farthest[i]);
      }
      const i = (row * azimuthCount + a) * 2;
      bounds[i] = Math.floor((near * 255) / CODES);
      bounds[i + 1] = Math.ceil((far * 255) / CODES);
    }
  return bounds;
}

/** 每隔这么多步精确定位一次，其间按直线插值；误差远小于数据间距 */
const KNOT_STEPS = 16;

/** 步长略小于数据间距；所有方位共用。 */
const marchingSteps = (levels: ElevationLevel[]) =>
  levels.flatMap((level) => {
    const count = Math.ceil((level.toM - level.fromM) / (0.8 * level.spacingM));
    return Array.from({ length: count }, (_, i) => ({
      distance: level.fromM + ((i + 0.5) / count) * (level.toM - level.fromM),
      level,
    }));
  });

/** 沿每个方位由近及远推进，记下所有未被前方遮住的地面点，再均匀取样成浮雕。 */
export function computeSkyline(
  viewpoint: Viewpoint,
  levels: ElevationLevel[],
  azimuthCount: number,
): Skyline {
  const foot = new Float32Array(azimuthCount);
  const top = new Float32Array(azimuthCount);
  const relief = new Uint16Array(RELIEF_ROWS * azimuthCount);
  const steps = marchingSteps(levels);
  const altitudes = new Float64Array(steps.length);
  /** 未被遮住的各点，值为步数 */
  const visible = new Uint32Array(steps.length);
  const eyeElevationM = viewpoint.elevationM + viewpoint.eyeHeightM;
  const altitudeAt = steps.map(({ distance }) =>
    sightline(eyeElevationM, distance, viewpoint.refraction),
  );

  for (let a = 0; a < azimuthCount; a++) {
    const track = groundTrack(viewpoint, (2 * Math.PI * a) / azimuthCount);
    let count = 0;
    let highest = Number.NEGATIVE_INFINITY;
    for (let start = 0; start < steps.length; start += KNOT_STEPS) {
      const end = Math.min(start + KNOT_STEPS, steps.length) - 1;
      const [from, to] = [steps[start].distance, steps[end].distance];
      const [x, y] = toMercator(...track(from));
      const [endX, endY] = toMercator(...track(to));
      for (let i = start; i <= end; i++) {
        const { distance, level } = steps[i];
        const t = to > from ? (distance - from) / (to - from) : 0;
        const altitude = altitudeAt[i](level.sample(x + t * (endX - x), y + t * (endY - y)));
        altitudes[i] = altitude;
        // 缺少数据时为 NaN，比较结果为假，自然跳过
        if (altitude > highest) {
          highest = altitude;
          visible[count++] = i;
        }
      }
    }
    if (count === 0) throw new Error('该方位没有任何高程数据');
    const lowest = altitudes[visible[0]];
    foot[a] = lowest;
    top[a] = highest;

    let v = 0;
    for (let row = 0; row < RELIEF_ROWS; row++) {
      // 不能用 foot：它舍入为单精度后可能略高于首点，使首行错取到远处
      const altitude = lowest + (row / (RELIEF_ROWS - 1)) * (highest - lowest);
      while (v < count - 1 && altitudes[visible[v]] < altitude) v++;
      const i = visible[v];
      // 视线在前一步与这一步之间触地：前一步的地面总是低于视线
      const rise = v > 0 ? (altitude - altitudes[i - 1]) / (altitudes[i] - altitudes[i - 1]) : 1;
      const distance = steps[i].distance;
      relief[row * azimuthCount + a] = encodeDistance(
        rise >= 0 && rise < 1
          ? distance - (1 - rise) * (distance - steps[i - 1].distance)
          : distance,
      );
    }
  }
  return { azimuthCount, foot, top, relief, bounds: findBounds(relief, azimuthCount) };
}

/** 逐一访问浮雕各像素对应的地面点，index 为像素序号。同一方位上相邻像素可能是同一点。 */
export function visitGround(
  { azimuthCount, relief }: Skyline,
  viewpoint: Pick<Viewpoint, 'latitude' | 'longitude'>,
  visit: (index: number, distanceM: number, latitude: number, longitude: number) => void,
) {
  for (let a = 0; a < azimuthCount; a++) {
    const track = groundTrack(viewpoint, (2 * Math.PI * a) / azimuthCount);
    for (let row = 0; row < RELIEF_ROWS; row++) {
      const index = row * azimuthCount + a;
      const distanceM = decodeDistance(relief[index]);
      visit(index, distanceM, ...track(distanceM));
    }
  }
}

/** 最下一行只记录 NEAREST_M 处；由此到脚下还有这些地方可能被看见，以占该距离的比例表示 */
const FOREGROUND = [0.1, 0.4, 1];

/** 浮雕某个像素对应的地面点；最下一行对应由脚下到 NEAREST_M 之间的几处 */
export function groundPointsAt(
  { azimuthCount, relief }: Skyline,
  viewpoint: Pick<Viewpoint, 'latitude' | 'longitude'>,
  index: number,
) {
  const track = groundTrack(viewpoint, (2 * Math.PI * (index % azimuthCount)) / azimuthCount);
  const distanceM = decodeDistance(relief[index]);
  return (index < azimuthCount ? FOREGROUND : [1]).map((share) => track(share * distanceM));
}

/** 无高程数据时的平地。 */
export const flatSkyline = (outlook: Outlook) =>
  computeSkyline(
    { latitude: 0, longitude: 0, elevationM: 0, ...outlook },
    [{ fromM: NEAREST_M, toM: FARTHEST_M, spacingM: 2000, sample: () => 0 }],
    120,
  );

/** 某方向上看到的地面在浮雕中的像素序号；在天际线以上时为 null。 */
export function groundIndexAt(skyline: Skyline, azimuth: number, altitude: number) {
  const { azimuthCount, foot, top } = skyline;
  const a = Math.floor(((azimuth / (2 * Math.PI)) % 1) * azimuthCount);
  if (altitude > top[a]) return null;
  const height = Math.max(0, altitude - foot[a]) / (top[a] - foot[a] || 1);
  return Math.round(height * (RELIEF_ROWS - 1)) * azimuthCount + a;
}

/** 某方向上看到的地面有多远，米；在天际线以上时为无穷远 */
export function groundDistanceAt(skyline: Skyline, azimuth: number, altitude: number) {
  const index = groundIndexAt(skyline, azimuth, altitude);
  return index === null ? Number.POSITIVE_INFINITY : decodeDistance(skyline.relief[index]);
}

/** 某方位的天际线视高度，弧度。 */
export function skylineAltitude({ azimuthCount, top }: Skyline, azimuth: number) {
  const position = ((azimuth / (2 * Math.PI)) % 1) * azimuthCount;
  const i = Math.floor(position);
  const [a, b] = [top[i % azimuthCount], top[(i + 1) % azimuthCount]];
  return a + (position - i) * (b - a);
}
