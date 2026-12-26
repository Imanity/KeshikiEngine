export const TERRAIN_TILE_SIZE = 512;
const EQUATOR_M = 40_075_016.686;

/** 经纬度（弧度）→ 墨卡托地图上的位置：整个世界为 0–1，左上角为原点 */
export const toMercator = (latitude: number, longitude: number): [x: number, y: number] => [
  longitude / (2 * Math.PI) + 0.5,
  0.5 - Math.asinh(Math.tan(latitude)) / (2 * Math.PI),
];

export const fromMercator = (x: number, y: number): [latitude: number, longitude: number] => [
  Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)),
  (x - 0.5) * 2 * Math.PI,
];

/** 某一级整个世界的边长，像素 */
export const worldSize = (zoom: number) => TERRAIN_TILE_SIZE * 2 ** zoom;

/** 经纬度（弧度）→ 某一级的全局像素坐标 */
export function toPixel(latitude: number, longitude: number, zoom: number): [number, number] {
  const [x, y] = toMercator(latitude, longitude);
  return [x * worldSize(zoom), y * worldSize(zoom)];
}

/** 某一级在该纬度处每像素对应的地面距离 */
export const metersPerPixel = (latitude: number, zoom: number) =>
  (EQUATOR_M * Math.cos(latitude)) / (TERRAIN_TILE_SIZE * 2 ** zoom);

/** 墨卡托地图上的一块正方形区域，坐标为 zoom 级的像素；级数不必是整数 */
export interface MapWindow {
  zoom: number;
  left: number;
  top: number;
  /** 边长，像素 */
  size: number;
}

/** 墨卡托地图上某处（0–1）在窗口中的位置，像素 */
export const positionIn = (
  { zoom, left, top }: MapWindow,
  x: number,
  y: number,
): [column: number, row: number] => [x * worldSize(zoom) - left, y * worldSize(zoom) - top];

/** 以某点为中心、覆盖 radiusM 的区域，每格对应地面 spacingM。 */
export function windowAround(
  latitude: number,
  longitude: number,
  radiusM: number,
  spacingM: number,
): MapWindow {
  const zoom = Math.log2(metersPerPixel(latitude, 0) / spacingM);
  const [x, y] = toPixel(latitude, longitude, zoom);
  const half = Math.ceil(radiusM / spacingM);
  return { zoom, left: Math.floor(x) - half, top: Math.floor(y) - half, size: 2 * half };
}

/** 各列中心的经度与各行中心的纬度，弧度 */
export function windowAxes({ zoom, left, top, size }: MapWindow) {
  const world = worldSize(zoom);
  const axis = (convert: (i: number) => number) =>
    Float64Array.from({ length: size }, (_, i) => convert(i + 0.5));
  return {
    longitudes: axis((i) => fromMercator((left + i) / world, 0)[1]),
    latitudes: axis((i) => fromMercator(0, (top + i) / world)[0]),
  };
}
