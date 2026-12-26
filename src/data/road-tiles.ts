import type { VectorTile } from '@mapbox/vector-tile';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { clipLine } from '../core/roads/clip-line.ts';
import {
  describeRoad,
  type MapLine,
  type RoadLine,
  type RoadTags,
} from '../core/roads/road-line.ts';
import { metersPerPixel, TERRAIN_TILE_SIZE, toPixel } from '../core/terrain/mercator.ts';
import { loadVectorTile } from './vector-tiles.ts';

/** 这一级才有小路，折线也没有简化 */
const ZOOM = 14;
const COUNT = 2 ** ZOOM;
/** 矢量要素中的折线 */
const LINE = 2;

/** 地图上的道路，以及河流的中线 */
export interface RoadsMap {
  lines: RoadLine[];
  rivers: MapLine[];
}

/** 瓦片某一图层中的各条折线，连同标签 */
function* linesIn(tile: VectorTile, name: string, tileX: number, tileY: number) {
  const layer = tile.layers[name];
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const feature = layer.feature(i);
    if (feature.type !== LINE) continue;
    const { extent, properties } = feature;
    for (const line of feature.loadGeometry())
      for (const piece of clipLine(line, extent)) {
        const points: MapLine = piece.map(([x, y]) => [
          (tileX + x / extent) / COUNT,
          (tileY + y / extent) / COUNT,
        ]);
        yield { points, properties };
      }
  }
}

function readTile(tile: VectorTile, x: number, y: number): RoadsMap {
  const lines: RoadLine[] = [];
  for (const { points, properties } of linesIn(tile, 'transportation', x, y)) {
    const road = describeRoad(properties as RoadTags);
    if (road) lines.push({ ...road, points });
  }
  const rivers = [...linesIn(tile, 'waterway', x, y)]
    .filter(({ properties }) => /^(river|canal)$/.test(String(properties.class)))
    .map(({ points }) => points);
  return { lines, rivers };
}

/** 四周 radiusM 以内，以及 also 所在的几块瓦片中的道路、桥与河流 */
export async function loadRoadLines(
  { latitude, longitude, keepIn }: Point & { keepIn?: string },
  radiusM: number,
  onProgress: (fraction: number) => void = () => {},
  also: Point[] = [],
): Promise<RoadsMap> {
  const [x, y] = toPixel(latitude, longitude, ZOOM).map((value) => value / TERRAIN_TILE_SIZE);
  const reach = radiusM / metersPerPixel(latitude, ZOOM) / TERRAIN_TILE_SIZE;
  const span = (center: number) => {
    const first = Math.floor(center - reach);
    return Array.from({ length: Math.floor(center + reach) - first + 1 }, (_, i) => first + i);
  };
  const rows = span(y).filter((row) => row >= 0 && row < COUNT);
  const names = new Set(rows.flatMap((row) => span(x).map((column) => `${column}/${row}`)));
  for (const point of also)
    names.add(
      toPixel(point.latitude, point.longitude, ZOOM)
        .map((value) => Math.floor(value / TERRAIN_TILE_SIZE))
        .join('/'),
    );
  const wanted = [...names].map((name) => name.split('/').map(Number));
  let finished = 0;
  const tiles = await Promise.all(
    wanted.map(async ([column, row]) => {
      const tile = await loadVectorTile(ZOOM, ((column % COUNT) + COUNT) % COUNT, row, keepIn);
      onProgress(++finished / wanted.length);
      return readTile(tile, column, row);
    }),
  );
  return {
    lines: tiles.flatMap(({ lines }) => lines),
    rivers: tiles.flatMap(({ rivers }) => rivers),
  };
}
