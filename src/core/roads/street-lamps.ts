import { GrowingArray } from '../math/growing-array.ts';
import { smoothstep } from '../math/smoothstep.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { eastNorthOf } from '../terrain/geodesy.ts';
import { fromMercator, type MapWindow, metersPerPixel, worldSize } from '../terrain/mercator.ts';
import type { MapLine, RoadLine } from './road-line.ts';

/**
 * 路灯的位置由道路推算，是示意：OpenStreetMap 登记的路灯在日本与中国很少（函馆山下 1.5 km 内 67 盏，
 * 外滩一盏也没有），瓦片中也没有这一项。
 *
 * 干道的灯杆高约 10 m、相隔 35–40 m，路面约 15 lx，相当于亮度 1 cd/m²；住宅区的灯高约 5 m，
 * 每隔 30–38 m 一盏，路面 3–5 lx。前者见 CIE 115 与日本国土交通省的设计例，后者见日本防犯設備協会的标准。
 */
const LAMPS = {
  main: { heightM: 10, everyM: 35, candela: 2000 },
  minor: { heightM: 5, everyM: 35, candela: 240 },
};
type Kind = keyof typeof LAMPS;
/** 桥上的灯与干道相同，颜色取中间 */
export const DECK_LAMP = { ...LAMPS.main, tone: 0.5 };

/** 灯杆离路缘多远；干道的灯由横臂伸到路面上方，米 */
const POLE_ASIDE_M = 0.6;
const ARM_M = { main: 2, minor: 0.6 };

/**
 * 四周的路有多密，才沿路点灯，每平方公里的公里数：由一盏不亮到处处都亮。
 * 由地图算得：涩谷、函馆与京都 22–30，白马与白川乡约 13，野边山 8，上高地 2
 */
const LIT_DENSITY = { main: [6, 14], minor: [10, 18] } as const;
const CELL_M = 250;
/** 桥上亮不亮灯不能逐盏地看，以一半为界 */
export const isLitRoad = (density: number) =>
  smoothstep(LIT_DENSITY.main[0], LIT_DENSITY.main[1], density) > 0.5;

export const lampKindOf = ({
  surface,
  halfWidthM,
  onFoot,
}: Omit<RoadLine, 'points'>): Kind | null => {
  if (onFoot) return null;
  if (surface === 'twoWay' || surface === 'oneWay') return 'main';
  // 通往停车场与院内的窄路多半没有灯
  return surface === 'plain' && halfWidthM > 2 ? 'minor' : null;
};

/** 一盏灯，相对原点：东、北、上，米 */
export interface Light {
  x: number;
  y: number;
  z: number;
  /** 光强，cd；路灯为正下方的 */
  candela: number;
  /** 光的颜色由暖到冷，0–1 */
  tone: number;
}

/** 路灯；地面上的，z 从脚下的地面算起 */
export interface Lamp extends Light {
  /** 离路面多高，米 */
  heightM: number;
  /** 灯杆立在哪里 */
  pole: [x: number, y: number];
}

/** 由地图推算的路灯；onMap 为它在墨卡托地图上的位置 */
export interface StreetLamp extends Lamp {
  onMap: MapLine[number];
}

/** 由位置得出的随机数，0–1：两个 worker 各自推算时结果相同，走开几步再算也不变 */
function chanceAt([x, y]: MapLine[number], salt: number) {
  // 瓦片中的坐标以 1/4096 块为单位，约 0.5 m
  const [i, j] = [x, y].map((value) => Math.round(value * 2 ** 26));
  let hash = Math.imul(i, 0x9e3779b1) ^ Math.imul(j + salt, 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 15), 0xc2b2ae35);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

/** 一米在地图上有多长。纬度取整到约 0.6°：走开几步，算出的灯位才完全相同 */
const mercatorPerM = (latitude: number) =>
  1 / (metersPerPixel(Math.round(100 * latitude) / 100, 0) * worldSize(0));

const lengthBetween = ([ax, ay]: MapLine[number], [bx, by]: MapLine[number]) =>
  Math.hypot(bx - ax, by - ay);

/** 各处行车的路有多密，公里每平方公里：取所在一格与相邻八格的平均 */
export function roadDensity(lines: RoadLine[], latitude: number) {
  const perM = mercatorPerM(latitude);
  const cell = CELL_M * perM;
  const lengths = new Map<string, number>();
  for (const line of lines) {
    if (line.onFoot || line.surface === 'ballast' || line.surface === 'unpaved') continue;
    for (let i = 1; i < line.points.length; i++) {
      const [from, to] = [line.points[i - 1], line.points[i]];
      const pieces = Math.ceil(lengthBetween(from, to) / cell);
      const lengthM = lengthBetween(from, to) / perM / pieces;
      for (let piece = 0; piece < pieces; piece++) {
        const t = (piece + 0.5) / pieces;
        const [x, y] = from.map((value, axis) => value + t * (to[axis] - value));
        const key = `${Math.floor(x / cell)}/${Math.floor(y / cell)}`;
        lengths.set(key, (lengths.get(key) ?? 0) + lengthM);
      }
    }
  }
  return ([x, y]: MapLine[number]) => {
    const [column, row] = [Math.floor(x / cell), Math.floor(y / cell)];
    let total = 0;
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1]) total += lengths.get(`${column + dx}/${row + dy}`) ?? 0;
    return total / 1000 / (9 * (CELL_M / 1000) ** 2);
  };
}

/** 沿一条路的各盏灯。都由它在地图上的位置决定，与机位无关 */
function* alongLine(line: RoadLine, perM: number, densityAt: ReturnType<typeof roadDensity>) {
  const kind = lampKindOf(line);
  if (!kind) return;
  const { heightM, everyM, candela } = LAMPS[kind];
  const { points, halfWidthM, surface } = line;
  const lengths = points.slice(1).map((to, i) => lengthBetween(points[i], to) / perM);
  const totalM = lengths.reduce((sum, length) => sum + length, 0);
  const chance = chanceAt(points[0], 1);
  // 短的路按长度折算，多半一盏也没有
  const count = Math.floor(totalM / everyM + chance);
  const tone = chanceAt(points[points.length - 1], 2);
  let [segment, passedM] = [0, 0];
  for (let i = 0; i < count; i++) {
    const atM = ((i + 0.5) / count) * totalM;
    while (segment < lengths.length - 1 && passedM + lengths[segment] < atM)
      passedM += lengths[segment++];
    const [[ax, ay], [bx, by]] = [points[segment], points[segment + 1]];
    const lengthM = Math.max(1e-6, lengths[segment]);
    const t = (atM - passedM) / lengthM;
    const center: MapLine[number] = [ax + t * (bx - ax), ay + t * (by - ay)];
    if (
      chanceAt(center, 3) >=
      smoothstep(LIT_DENSITY[kind][0], LIT_DENSITY[kind][1], densityAt(center))
    )
      continue;
    // 双向的路左右交错，单向的只在一侧
    const side = surface === 'oneWay' || i % 2 === 0 ? 1 : -1;
    const [acrossX, acrossY] = [(by - ay) / lengthM, (ax - bx) / lengthM];
    const aside = (offsetM: number): MapLine[number] => [
      center[0] + side * offsetM * acrossX,
      center[1] + side * offsetM * acrossY,
    ];
    const poleM = halfWidthM + POLE_ASIDE_M;
    const at = aside(poleM - ARM_M[kind]);
    yield { at, pole: aside(poleM), z: heightM, heightM, candela, tone };
  }
}

/** 沿路的灯，坐标相对 site */
export function lampsAlong(
  lines: RoadLine[],
  site: Point,
  densityAt = roadDensity(lines, site.latitude),
): StreetLamp[] {
  const perM = mercatorPerM(site.latitude);
  const toLocal = eastNorthOf(site);
  const place = ([x, y]: MapLine[number]) => {
    const [latitude, longitude] = fromMercator(x, y);
    return toLocal({ latitude, longitude });
  };
  const lamps: StreetLamp[] = [];
  for (const line of lines)
    for (const { at, pole, ...lamp } of alongLine(line, perM, densityAt)) {
      const [x, y] = place(at);
      lamps.push({ ...lamp, x, y, pole: place(pole), onMap: at });
    }
  return lamps;
}

/** 每盏灯的数值个数，依次见 Light */
export const LIGHT_STRIDE = 5;

/** 供绘制的灯 */
export function packLights(lights: Light[]) {
  const packed = new GrowingArray(new Float32Array(1 << 12));
  for (const { x, y, z, candela, tone } of lights) packed.push(x, y, z, candela, tone);
  return packed.finish();
}

/** 路灯图能记下的最大照度，lx；以平方根编码，暗处才分得细 */
export const MOST_STREET_LUX = 60;
/** 灯光照到离灯脚多远处，以灯高的倍数计：由开始减弱到完全照不到 */
const THROW = [2, 4] as const;

/**
 * 一盏灯在平地上的照度，lx。路灯的光强随偏离正下方的角度增大（1/cosθ），使路面的明暗更均匀，
 * 到接近水平时截断。shaders/light.vert.glsl 中的光强与此一致
 */
export function lampLux(candela: number, heightM: number, distanceM: number) {
  const away = distanceM / heightM;
  return (candela / (heightM ** 2 * (1 + away ** 2))) * (1 - smoothstep(...THROW, away));
}

/** 与一级道路图同样大小的路灯图 */
export function drawLampLight(window: MapWindow, lamps: StreetLamp[], latitude: number) {
  const { zoom, left, top, size } = window;
  const [world, spacingM] = [worldSize(zoom), metersPerPixel(latitude, zoom)];
  const lux = new Float32Array(size * size);
  for (const { onMap, heightM, candela } of lamps) {
    const [column, row] = [onMap[0] * world - left - 0.5, onMap[1] * world - top - 0.5];
    const reach = (THROW[1] * heightM) / spacingM;
    const [x0, x1] = [Math.max(0, Math.ceil(column - reach)), Math.min(size - 1, column + reach)];
    const [y0, y1] = [Math.max(0, Math.ceil(row - reach)), Math.min(size - 1, row + reach)];
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++)
        lux[j * size + i] += lampLux(
          candela,
          heightM,
          spacingM * Math.sqrt((i - column) ** 2 + (j - row) ** 2),
        );
  }
  const codes = new Uint8Array(lux.length);
  for (let i = 0; i < lux.length; i++)
    if (lux[i] > 0) codes[i] = Math.round(255 * Math.sqrt(Math.min(1, lux[i] / MOST_STREET_LUX)));
  return codes;
}
