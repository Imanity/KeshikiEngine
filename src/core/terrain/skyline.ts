import { groundTrack, mercatorTrack } from './geodesy.ts';

/** 某一距离范围内使用的高程数据 */
export interface ElevationLevel {
  fromM: number;
  toM: number;
  /** 数据网格间距，决定采样步长 */
  spacingM: number;
  /** 墨卡托地图上某处（0–1）的海拔，米；没有数据时为 NaN */
  sample(x: number, y: number): number;
  /** 其中最高处的海拔，米；不知道时照常看到最远处 */
  highestM?: number;
}

/** 从机位看到的地形全景。 */
export interface Skyline {
  azimuthCount: number;
  /** 每个方位上最近处地面的视高度，弧度 */
  foot: Float32Array;
  /** 每个方位上天际线的视高度，弧度 */
  top: Float32Array;
  /** 每个方位上近处树梢的视高度，弧度；没有画出树林时为 null */
  treetops: Float32Array | null;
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

/** 地面某处的视高度，计入地球曲率与地面大气折射。 */
export function apparentAltitude(
  eyeElevationM: number,
  elevationM: number,
  distanceM: number,
  refraction = true,
) {
  const theta = distanceM / EARTH_RADIUS_M;
  const target = EARTH_RADIUS_M + elevationM;
  const rise = target * Math.cos(theta) - (EARTH_RADIUS_M + eyeElevationM);
  return Math.atan(rise / (target * Math.sin(theta))) + (bendingOf(refraction) * theta) / 2;
}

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

/** 同一级地形上相连的若干步，末端即下一段的起点 */
interface Leg {
  sample: ElevationLevel['sample'];
  /** 步数的范围，不含 end */
  start: number;
  end: number;
  fromM: number;
  toM: number;
  /** 从这里起，更远处的视高度不会超过此值 */
  ceiling: number;
}

/** 步长略小于数据间距；所有方位共用。每一步在自身那一小段的正中 */
function marchingLegs(levels: ElevationLevel[], eyeElevationM: number, refraction: boolean) {
  const legs: Leg[] = [];
  let start = 0;
  for (const { fromM, toM, spacingM, sample, highestM = Number.POSITIVE_INFINITY } of levels) {
    const count = Math.ceil((toM - fromM) / (0.8 * spacingM));
    const at = (step: number) => fromM + (step / count) * (toM - fromM);
    for (let step = 0; step < count; step += KNOT_STEPS) {
      const last = Math.min(step + KNOT_STEPS, count);
      const [near, far] = [at(step), at(last)];
      // 比眼睛高的地方，越远视高度越低；都比眼睛低时，总在水平以下
      const ceiling =
        highestM > eyeElevationM ? apparentAltitude(eyeElevationM, highestM, near, refraction) : 0;
      legs.push({
        sample,
        start: start + step,
        end: start + last,
        fromM: near,
        toM: far,
        ceiling: Number.isFinite(highestM) ? ceiling : Number.POSITIVE_INFINITY,
      });
    }
    start += count;
  }
  for (let i = legs.length - 2; i >= 0; i--)
    legs[i].ceiling = Math.max(legs[i].ceiling, legs[i + 1].ceiling);
  return legs;
}

/** 在 NEAREST_M 以内寻找最高处时的步长，米 */
const NEAR_STEP_M = 2;

/** 眼前 NEAREST_M 以内的地面在某个方位上的最高处，弧度。这么近，不必计入地球曲率 */
function foregroundTop(
  groundAt: (eastM: number, northM: number) => number,
  eyeElevationM: number,
  azimuth: number,
) {
  const [east, north] = [Math.sin(azimuth), Math.cos(azimuth)];
  let steepest = Number.NEGATIVE_INFINITY;
  for (let away = NEAR_STEP_M; away < NEAREST_M; away += NEAR_STEP_M)
    steepest = Math.max(steepest, (groundAt(east * away, north * away) - eyeElevationM) / away);
  return Math.atan(steepest);
}

/**
 * 沿每个方位由近及远推进，记下所有未被前方遮住的地面点，再均匀取样成浮雕。
 * foreground 为眼前 NEAREST_M 以内的地面，坐标为机位以东、以北的米数；只在它不是平坡时给出。
 */
export function computeSkyline(
  viewpoint: Viewpoint,
  levels: ElevationLevel[],
  azimuthCount: number,
  foreground: ((eastM: number, northM: number) => number) | null = null,
): Skyline {
  const foot = new Float32Array(azimuthCount);
  const top = new Float32Array(azimuthCount);
  const relief = new Uint16Array(RELIEF_ROWS * azimuthCount);
  const eyeElevationM = viewpoint.elevationM + viewpoint.eyeHeightM;
  const eye = EARTH_RADIUS_M + eyeElevationM;
  const legs = marchingLegs(levels, eyeElevationM, viewpoint.refraction);
  const stepCount = legs[legs.length - 1].end;
  // 各步的距离，所张地心角的正弦与余弦，以及光线弯曲抬高的角度与它的正切
  const [distances, sines, cosines, lifts, liftTangents] = Array.from(
    { length: 5 },
    () => new Float64Array(stepCount),
  );
  for (const { start, end, fromM, toM } of legs)
    for (let i = start; i < end; i++) {
      distances[i] = fromM + ((i - start + 0.5) / (end - start)) * (toM - fromM);
      const theta = distances[i] / EARTH_RADIUS_M;
      sines[i] = Math.sin(theta);
      cosines[i] = Math.cos(theta);
      lifts[i] = (bendingOf(viewpoint.refraction) * theta) / 2;
      liftTangents[i] = Math.tan(lifts[i]);
    }
  /** 各步地面的几何高度角的正切；反正切较慢，用到时才求 */
  const slopes = new Float64Array(stepCount);
  const altitudeAt = (i: number) => Math.atan(slopes[i]) + lifts[i];
  /** 未被遮住的各点：步数与视高度 */
  const visible = new Uint32Array(stepCount);
  const altitudes = new Float64Array(stepCount);

  for (let a = 0; a < azimuthCount; a++) {
    const track = mercatorTrack(viewpoint, (2 * Math.PI * a) / azimuthCount);
    let count = 0;
    let highest = Number.NEGATIVE_INFINITY;
    /** highest 的正切 */
    let tangent = Number.NEGATIVE_INFINITY;
    let [endX, endY] = track(legs[0].fromM);
    for (const { sample, start, end, toM, ceiling } of legs) {
      if (highest >= ceiling) break;
      let [x, y] = [endX, endY];
      [endX, endY] = track(toM);
      const [dx, dy] = [(endX - x) / (end - start), (endY - y) / (end - start)];
      x += dx / 2;
      y += dy / 2;
      for (let i = start; i < end; i++) {
        const slope = (cosines[i] - eye / (EARTH_RADIUS_M + sample(x, y))) / sines[i];
        x += dx;
        y += dy;
        slopes[i] = slope;
        // 即 atan(slope) + lift > highest。缺少数据时为 NaN，比较结果为假，自然跳过
        const lift = liftTangents[i];
        if (count === 0 ? slope > tangent : slope * (1 + tangent * lift) > tangent - lift) {
          highest = altitudeAt(i);
          tangent = Math.tan(highest);
          altitudes[count] = highest;
          visible[count++] = i;
        }
      }
    }
    if (count === 0) throw new Error('该方位没有任何高程数据');
    const lowest = altitudes[0];
    const hidden = foreground
      ? foregroundTop(foreground, eyeElevationM, (2 * Math.PI * a) / azimuthCount)
      : Number.NEGATIVE_INFINITY;
    highest = Math.max(highest, hidden);
    foot[a] = lowest;
    top[a] = highest;

    let v = 0;
    for (let row = 0; row < RELIEF_ROWS; row++) {
      // 不能用 foot：它舍入为单精度后可能略高于首点，使首行错取到远处
      const altitude = lowest + (row / (RELIEF_ROWS - 1)) * (highest - lowest);
      // 被眼前的坡挡住了。最近只能记到 NEAREST_M
      if (altitude <= hidden) {
        relief[row * azimuthCount + a] = 0;
        continue;
      }
      while (v < count - 1 && altitudes[v] < altitude) v++;
      const i = visible[v];
      // 视线在前一步与这一步之间触地：前一步的地面总是低于视线
      const before = v > 0 ? altitudeAt(i - 1) : 0;
      const rise = v > 0 ? (altitude - before) / (altitudes[v] - before) : 1;
      const distance = distances[i];
      relief[row * azimuthCount + a] = encodeDistance(
        rise >= 0 && rise < 1 ? distance - (1 - rise) * (distance - distances[i - 1]) : distance,
      );
    }
  }
  const bounds = findBounds(relief, azimuthCount);
  return { azimuthCount, foot, top, treetops: null, relief, bounds };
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

/** 某方位上的数值，在相邻两个方位之间插值 */
function interpolate(values: Float32Array, azimuth: number) {
  const position = ((azimuth / (2 * Math.PI)) % 1) * values.length;
  const i = Math.floor(position);
  const [a, b] = [values[i % values.length], values[(i + 1) % values.length]];
  return a + (position - i) * (b - a);
}

/** 某方位上地面的视高度，弧度；不计近处的树 */
export const ridgeAltitude = ({ top }: Pick<Skyline, 'top'>, azimuth: number) =>
  interpolate(top, azimuth);

/** 某方位的天际线视高度，弧度：山与树梢中较高的一个 */
export const skylineAltitude = (
  { top, treetops }: Pick<Skyline, 'top' | 'treetops'>,
  azimuth: number,
) =>
  Math.max(
    interpolate(top, azimuth),
    treetops ? interpolate(treetops, azimuth) : Number.NEGATIVE_INFINITY,
  );
