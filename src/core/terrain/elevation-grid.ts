import { metersPerPixel, TERRAIN_TILE_SIZE as SIZE, toPixel } from './mercator.ts';

/** 载入一块 Terrarium 瓦片，返回 512×512 的海拔（米）；失败时抛出 */
export type TileLoader = (zoom: number, x: number, y: number) => Promise<Float32Array>;

/** 海拔已知的山峰 */
export interface Peak {
  latitude: number;
  longitude: number;
  elevationM: number;
}

type Pixel = [x: number, y: number];

/** 越过 180° 经线时回到另一侧 */
export const wrapTile = (x: number, zoom: number) => ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom;

/** 山峰点与高程数据中的峰顶常有偏差，在此半径内寻找 */
const SUMMIT_RADIUS_M = 150;
/**
 * 需要抬高得更多时，多半是山峰点有误，不予采用。
 * 对九个山区 1478 座山峰的统计见 docs/rendering.md。
 */
const MAX_LIFT_M = 450;
/**
 * 抬升量自峰顶向外每米减少的高度。叠加在原地形上而不是另立一座锥体，
 * 山脊因此保持连续；取值使山坡只比原来略陡。
 */
const LIFT_SLOPE = 0.5;

/** 某一级已载入的瓦片，按双线性插值取海拔。 */
export class ElevationGrid {
  private readonly tiles = new Map<number, Float32Array>();
  private readonly count: number;

  constructor(private readonly zoom: number) {
    this.count = 2 ** zoom;
  }

  async load(x: number, y: number, loader: TileLoader) {
    this.tiles.set(this.key(x, y), await loader(this.zoom, x, y));
  }

  sample(latitude: number, longitude: number) {
    const [x, y] = toPixel(latitude, longitude, this.zoom);
    const [x0, y0] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
    const [fx, fy] = [x - 0.5 - x0, y - 0.5 - y0];
    return (
      (1 - fy) * ((1 - fx) * this.at(x0, y0) + fx * this.at(x0 + 1, y0)) +
      fy * ((1 - fx) * this.at(x0, y0 + 1) + fx * this.at(x0 + 1, y0 + 1))
    );
  }

  /** 取出一块正方形区域，逐行排列；未载入的瓦片处为 NaN。 */
  cut(left: number, top: number, size: number) {
    const window = new Float32Array(size * size).fill(Number.NaN);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; ) {
        const [px, py] = [left + x, top + y];
        const run = Math.min(size - x, SIZE - (px & (SIZE - 1)));
        const from = pixelIndex(px, py);
        const tile = this.tileAt(px, py);
        if (tile) window.set(tile.subarray(from, from + run), y * size + x);
        x += run;
      }
    return window;
  }

  /** 把被数据削平的峰顶抬到实测海拔，返回是否有改动。只抬高，不降低。 */
  raise({ latitude, longitude, elevationM }: Peak) {
    const scale = metersPerPixel(latitude, this.zoom);
    const summit = this.findSummit(toPixel(latitude, longitude, this.zoom), scale);
    const lift = elevationM - summit.elevationM;
    if (!(lift > 0 && lift <= MAX_LIFT_M)) return false;

    this.edit(summit.pixel, 1 + lift / LIFT_SLOPE / scale, (original, distance) => {
      // 峰顶周围一个像素取平，避免沿方位采样时错过尖顶
      if (distance <= 1) return Math.max(original, elevationM);
      const raised = original + lift - LIFT_SLOPE * (distance - 1) * scale;
      return Math.max(original, Math.min(raised, elevationM));
    });
    return true;
  }

  /**
   * 山峰点附近的峰顶。每远 1 m 须高出 1 m 以上才采用：
   * 点位落在陡坡上时能找到峰顶，又不会把卫峰误认成旁边更高的主峰。
   */
  private findSummit(center: Pixel, scale: number) {
    let best = Number.NEGATIVE_INFINITY;
    const summit = { pixel: center, elevationM: Number.NEGATIVE_INFINITY };
    this.edit(center, SUMMIT_RADIUS_M / scale, (elevationM, distance, pixel) => {
      const score = elevationM - distance * scale;
      if (score > best) {
        best = score;
        Object.assign(summit, { pixel, elevationM });
      }
      return elevationM;
    });
    return summit;
  }

  /** 逐个改写某点周围的像素，距离以像素计；未载入的瓦片跳过。 */
  private edit(
    [cx, cy]: Pixel,
    radius: number,
    change: (elevationM: number, distance: number, pixel: Pixel) => number,
  ) {
    const reach = Math.max(1, radius);
    for (let y = Math.floor(cy - reach); y <= cy + reach; y++)
      for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
        const tile = this.tileAt(x, y);
        if (!tile) continue;
        const [i, pixel] = [pixelIndex(x, y), [x + 0.5, y + 0.5] satisfies Pixel];
        tile[i] = change(tile[i], Math.hypot(pixel[0] - cx, pixel[1] - cy), pixel);
      }
  }

  private at(px: number, py: number) {
    return this.tileAt(px, py)?.[pixelIndex(px, py)] ?? Number.NaN;
  }

  private tileAt(px: number, py: number) {
    return this.tiles.get(this.key(Math.floor(px / SIZE), Math.floor(py / SIZE)));
  }

  private key(x: number, y: number) {
    return y * this.count + wrapTile(x, this.zoom);
  }
}

const pixelIndex = (px: number, py: number) => (py & (SIZE - 1)) * SIZE + (px & (SIZE - 1));
