import type { VectorTile, VectorTileFeature } from '@mapbox/vector-tile';
import { RAD } from '../core/math/vec3.ts';
import type { Peak } from '../core/terrain/elevation-grid.ts';
import { metersPerPixel, TERRAIN_TILE_SIZE, toPixel } from '../core/terrain/mercator.ts';
import { loadVectorTile } from './vector-tiles.ts';

/** 10 级收录方圆约 30 km 以上的主要山峰，12 级补全近处的次要山峰 */
const ZOOMS = [10, 12];
/** 图层中还有垭口、山脊等，海拔不代表峰顶 */
const SUMMIT_CLASSES = ['peak', 'volcano'];

function parseTile(tile: VectorTile, zoom: number, x: number, y: number): Peak[] {
  const layer = tile.layers.mountain_peak;
  if (!layer) return [];
  return Array.from({ length: layer.length }, (_, i) => layer.feature(i))
    .filter(isSummit)
    .map((feature) => toPeak(feature, zoom, x, y));
}

const isSummit = ({ properties }: VectorTileFeature) =>
  SUMMIT_CLASSES.includes(String(properties.class)) && typeof properties.ele === 'number';

function toPeak(feature: VectorTileFeature, zoom: number, x: number, y: number): Peak {
  const { geometry } = feature.toGeoJSON(x, y, zoom);
  if (geometry.type !== 'Point') throw new Error(`山峰应为点，实为 ${geometry.type}`);
  const [longitude, latitude] = geometry.coordinates;
  return {
    latitude: latitude * RAD,
    longitude: longitude * RAD,
    elevationM: Number(feature.properties.ele),
  };
}

/** 一块瓦片中带海拔的山峰。应用可以用它把自己的高程也抬到同样的高度，见 ElevationGrid.raise */
export const loadPeakTile = async (zoom: number, x: number, y: number, keepIn?: string) =>
  parseTile(await loadVectorTile(zoom, x, y, keepIn), zoom, x, y);

/** 机位四周带海拔的山峰，来自 OpenStreetMap。同一山峰可能出现多次。 */
export async function loadPeaks(
  latitude: number,
  longitude: number,
  marginM: number,
  keepIn?: string,
): Promise<Peak[]> {
  const jobs = ZOOMS.flatMap((zoom) => {
    const count = 2 ** zoom;
    const margin = marginM / metersPerPixel(latitude, zoom);
    // 所在的瓦片及其四周各一块
    const [columns, rows] = toPixel(latitude, longitude, zoom).map((p) => {
      const [first, last] = [p - margin, p + margin].map((q) => Math.floor(q / TERRAIN_TILE_SIZE));
      return Array.from({ length: last - first + 3 }, (_, i) => first - 1 + i);
    });
    return rows
      .filter((y) => y >= 0 && y < count)
      .flatMap((y) => columns.map((x) => loadPeakTile(zoom, (x + count) % count, y, keepIn)));
  });
  return (await Promise.all(jobs)).flat();
}
