import { smoothstep } from '../math/smoothstep.ts';
import { columnAt, type Silhouette } from './silhouette.ts';
import { FULL_SHARE, type WallPatch } from './walls-in-view.ts';

/**
 * 外墙的平均反照率，以及玻璃映出的天空与对面的楼折合多少天光，由 shaders/building.frag.glsl
 * 的窗墙比例、玻璃反射率与常见墙面求得。幕墙多为玻璃，日光大多反射到别处，因此看上去较暗。
 */
export const WALL_ALBEDO = { curtain: 0.11, windows: 0.35 };
const MIRRORED = { curtain: 0.12, windows: 0.03 };

/** 街道两侧的楼互相遮挡，越低处见到的天空越少；以及地面反射的光。与 building.frag.glsl 一致 */
const STREET_CANYON = { least: 0.45, clearM: 25 };
const BOUNCED = 0.5 * 0.15;

/** 由墙面朝太阳走这么远，查看有没有楼挡住日光，米 */
const STEPS_M = Array.from({ length: 28 }, (_, i) => 3 * 1.25 ** i);
/** 逐片查看太慢，每隔几片取一片；与每列的片数互质，各个高度都取得到 */
const EVERY = 7;

/** 天光的照度由这么多到这么多，墙面逐渐计入测光，lx：民用昏影终与日落时地面的照度 */
const DUSK = [3.4, 400];

export interface Sun {
  azimuth: number;
  altitude: number;
  angularRadius: number;
  /** 垂直于光线的照度，lx */
  illuminance: number;
}

/**
 * 墙上某处照到日光的程度，0–1；heightM 相对眼睛，tallM 为这一片的高度。
 * 只知道四周建筑的轮廓，因此朝太阳逐步走去，走到轮廓上的楼以后时，比较光线与楼顶的高低。
 */
function sunlit(
  { distances, tops }: Silhouette,
  { azimuth, altitude }: Sun,
  [east, north, heightM]: [number, number, number],
  tallM: number,
) {
  const [toEast, toNorth, slope] = [Math.sin(azimuth), Math.cos(azimuth), Math.tan(altitude)];
  let spareM = Number.POSITIVE_INFINITY;
  let passed = 0;
  for (const step of STEPS_M) {
    const before = passed;
    passed = step;
    const [x, y] = [east + step * toEast, north + step * toNorth];
    const range = Math.hypot(x, y);
    const column = columnAt(Math.atan2(x, y));
    const distance = distances[column];
    if (distance === 0 || range < distance) continue;
    // 由墙面到这栋楼的正面
    const crossing =
      ((x / range) * distance - east) * toEast + ((y / range) * distance - north) * toNorth;
    if (crossing <= 0) continue;
    // 由楼的侧面绕过去的，走到那里时已升得更高
    const riseM = Math.max(crossing, before) * slope;
    spareM = Math.min(spareM, heightM + riseM - distance * Math.tan(tops[column]));
  }
  return Math.min(1, Math.max(0, 0.5 + spareM / tallM));
}

/**
 * 画面中的外墙在日光与天光下的亮度，对数平均，cd/m²，以及占画面的比例，供测光。
 * skylight 为天光在水平面上的照度，lx；入夜后不计，照旧按天空曝光。
 */
export function daylitWalls(
  walls: WallPatch[],
  silhouette: Silhouette,
  skylight: number,
  sun: Sun,
) {
  const { bottoms, curtains, distances, facings } = silhouette;
  const [dark, bright] = DUSK.map(Math.log);
  const day = smoothstep(dark, bright, Math.log(skylight));
  if (day === 0) return { share: 0, luminance: 0 };
  let [weight, logLight] = [0, 0];
  for (let i = 0; i < walls.length; i += EVERY) {
    const { azimuth, altitude, span, share } = walls[i];
    // 各片依次对应日面上不同的位置（黄金分割序列），合起来便是影子模糊的边缘。
    // 否则日光贴着墙面时，整面墙会在一帧之内由暗变亮
    const aside = 2 * (((i / EVERY) * 0.618034 + 0.5) % 1) - 1;
    const from = sun.azimuth + (aside * sun.angularRadius) / Math.cos(sun.altitude);
    const column = columnAt(azimuth);
    const distance = distances[column];
    const heightM = distance * Math.tan(altitude);
    const aboveGround = heightM - distance * Math.tan(bottoms[column]);
    const { least, clearM } = STREET_CANYON;
    const open = 0.5 * (least + (1 - least) * smoothstep(0, clearM, aboveGround));
    let illuminance = skylight * (open + BOUNCED);
    const facing = Math.cos(sun.altitude) * Math.cos(sun.azimuth - facings[column]);
    if (facing > 0 && sun.illuminance > 0) {
      const spot: [number, number, number] = [
        distance * Math.sin(azimuth),
        distance * Math.cos(azimuth),
        heightM,
      ];
      const tallM = (distance * span) / Math.cos(altitude) ** 2;
      const lit = sunlit(silhouette, { ...sun, azimuth: from }, spot, tallM);
      illuminance += sun.illuminance * facing * lit;
    }
    const kind = curtains[column] ? 'curtain' : 'windows';
    const reflected = WALL_ALBEDO[kind] * illuminance + MIRRORED[kind] * skylight;
    weight += share;
    logLight += share * Math.log(reflected / Math.PI);
  }
  const covered = walls.reduce((sum, { share }) => sum + share, 0) / FULL_SHARE;
  return {
    share: weight > 0 ? day * Math.min(1, covered) : 0,
    luminance: weight > 0 ? Math.exp(logLight / weight) : 0,
  };
}
