import {
  type DataArrayTexture,
  LinearMipmapLinearFilter,
  NearestFilter,
  RGBAFormat,
  RGIntegerFormat,
  type Texture,
  UnsignedByteType,
  Vector2,
} from 'three';
import {
  COARSEST_ZOOM,
  FINEST_ZOOM,
  type GroundImagery,
  IMAGERY_TILE_SIZE,
  type ImageryTile,
  MAX_IMAGERY_TILES,
  tileKey,
} from '../../core/terrain/imagery-tiles.ts';
import { metersPerPixel, TERRAIN_TILE_SIZE, toMercator } from '../../core/terrain/mercator.ts';
import { loadImagery } from '../../data/ground-imagery.ts';
import { createArrayTexture } from './array-texture.ts';

const ZOOMS = FINEST_ZOOM - COARSEST_ZOOM + 1;
/** 由细到粗的第 i 级，整个世界有多少块瓦片宽 */
const worldAt = (i: number) => 2 ** (FINEST_ZOOM - i);
/** 索引表的边长，瓦片数；最细一级约合 130 km，需要它的地面都在其内 */
const INDEX_SIZE = 64;
const TILE_BYTES = IMAGERY_TILE_SIZE ** 2 * 4;
/** 索引中表示没有瓦片的层号 */
const NONE = MAX_IMAGERY_TILES;
/** 瓦片陆续到达，隔这么久才更新一次纹理与缩略图 */
const BATCH_MS = 250;

/** shaders/ground.frag.glsl 所需的常数 */
export const IMAGERY_DEFINES = {
  IMAGERY_ZOOMS: ZOOMS,
  INDEX_SIZE,
  NO_TILE: `${NONE}u`,
  IMAGERY_TILE_SIZE: IMAGERY_TILE_SIZE.toFixed(1),
  IMAGERY_TILES_PER_RADIAN: (2 ** FINEST_ZOOM / (2 * Math.PI)).toExponential(8),
};

function createIndex(size: number) {
  const data = new Uint8Array(size ** 2 * ZOOMS * 2).fill(NONE);
  const texture = createArrayTexture(data, size, ZOOMS, RGIntegerFormat, UnsignedByteType);
  texture.internalFormat = 'RG8UI';
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  return texture;
}

export const createImageryUniforms = () => ({
  imagery: { value: null as Texture | null },
  // 整数纹理没有默认的占位，类型不符时整个图层都画不出来
  imageryIndex: { value: createIndex(1) },
  imageryHomes: { value: Array.from({ length: ZOOMS }, () => new Vector2()) },
  imageryOrigins: { value: new Int32Array(ZOOMS * 2) },
  imageryAngle: { value: 1 },
  imagerySpacing: { value: 1 },
});

type ImageryUniforms = ReturnType<typeof createImageryUniforms>;

interface Listener {
  invalidate(): void;
  /** 报告已载入的比例；载入完毕或不再继续时为 null */
  report(fraction: number | null): void;
}

/** 铺在地形上的影像：所有瓦片放在一个纹理数组中，另有索引表记下各处用哪一层。 */
export class ImageryAtlas {
  private readonly pixels: Uint8Array<ArrayBuffer>;
  private readonly tiles: DataArrayTexture;
  private readonly index = createIndex(INDEX_SIZE);
  /** 各级索引表左上角的瓦片编号，由细到粗 */
  private readonly origins: [x: number, y: number][];
  /** 已载入的瓦片所在的层 */
  private readonly loaded = new Map<string, number>();
  private readonly controller = new AbortController();
  private batching = 0;

  constructor(
    uniforms: ImageryUniforms,
    private readonly wanted: GroundImagery,
    { latitude, longitude }: { latitude: number; longitude: number },
    private readonly listener: Listener,
    /** 移动机位之前的影像，两处都需要的瓦片直接沿用 */
    former: ImageryAtlas | null,
  ) {
    const depth = Math.max(1, wanted.tiles.length);
    this.pixels = new Uint8Array(TILE_BYTES * depth);
    this.tiles = createArrayTexture(
      this.pixels,
      IMAGERY_TILE_SIZE,
      depth,
      RGBAFormat,
      UnsignedByteType,
    );
    this.tiles.minFilter = LinearMipmapLinearFilter;
    this.tiles.generateMipmaps = true;
    this.tiles.anisotropy = 8;

    const center = toMercator(latitude, longitude);
    this.origins = Array.from({ length: ZOOMS }, (_, i) => {
      const [left, top] = center.map((p) => Math.floor(p * worldAt(i)) - INDEX_SIZE / 2);
      return [left, top];
    });
    // 着色器只用低位求瓦片在上级中的位置
    uniforms.imageryOrigins.value.set(this.origins.flat().map((value) => value & 0xff));
    uniforms.imageryAngle.value = wanted.angle;
    uniforms.imagerySpacing.value =
      (metersPerPixel(latitude, FINEST_ZOOM) * TERRAIN_TILE_SIZE) / IMAGERY_TILE_SIZE;
    uniforms.imagery.value = this.tiles;
    uniforms.imageryIndex.value = this.index;
    if (former) this.adopt(former);
    void this.load();
  }

  /** 站在哪里；行走时不必换影像 */
  setHome({ imageryHomes }: ImageryUniforms, latitude: number, longitude: number) {
    const [x, y] = toMercator(latitude, longitude);
    this.origins.forEach(([left, top], i) => {
      imageryHomes.value[i].set(x * worldAt(i) - left, y * worldAt(i) - top);
    });
  }

  private adopt({ loaded, pixels }: ImageryAtlas) {
    this.wanted.tiles.forEach((tile, layer) => {
      const former = loaded.get(tileKey(tile));
      if (former === undefined) return;
      this.pixels.set(
        pixels.subarray(former * TILE_BYTES, (former + 1) * TILE_BYTES),
        layer * TILE_BYTES,
      );
      // 只要有一层登记过更新，three 首次上传时就只传登记过的，因此沿用的也要登记
      this.tiles.addLayerUpdate(layer);
      this.loaded.set(tileKey(tile), layer);
    });
    this.updateIndex();
  }

  /** 载入还没有的瓦片；失败的等网络恢复后再试 */
  private readonly load = async () => {
    const { signal } = this.controller;
    const missing = this.wanted.tiles.filter((tile) => !this.loaded.has(tileKey(tile)));
    if (missing.length === 0) return;
    this.listener.report(this.fraction);
    try {
      await loadImagery({ tiles: missing }, this.receive, signal);
    } catch (error) {
      if (signal.aborted) return;
      console.warn('部分地表影像未能载入', error);
      window.addEventListener('online', this.load, { once: true, signal });
    }
    this.listener.report(null);
  };

  private get fraction() {
    return this.loaded.size / this.wanted.tiles.length;
  }

  private readonly receive = (tile: ImageryTile, pixels: Uint8Array) => {
    const layer = this.wanted.tiles.findIndex((wanted) => tileKey(wanted) === tileKey(tile));
    this.pixels.set(pixels, layer * TILE_BYTES);
    this.tiles.addLayerUpdate(layer);
    this.loaded.set(tileKey(tile), layer);
    this.batching ||= window.setTimeout(() => {
      this.batching = 0;
      this.tiles.needsUpdate = true;
      this.updateIndex();
      this.listener.invalidate();
      if (this.fraction < 1) this.listener.report(this.fraction);
    }, BATCH_MS);
  };

  private updateIndex() {
    const data = this.index.image.data as Uint8Array;
    data.fill(NONE);
    this.origins.forEach(([left, top], i) => {
      for (let cell = 0; cell < INDEX_SIZE ** 2; cell++) {
        const x = left + (cell % INDEX_SIZE);
        const y = top + Math.floor(cell / INDEX_SIZE);
        const found = this.find(FINEST_ZOOM - i, x, y);
        if (found) data.set(found, (i * INDEX_SIZE ** 2 + cell) * 2);
      }
    });
    this.index.needsUpdate = true;
  }

  /** 某块瓦片，还没有时用更粗的代替；返回所在的层与粗几级 */
  private find(zoom: number, x: number, y: number): [layer: number, up: number] | null {
    for (let up = 0; zoom - up >= COARSEST_ZOOM; up++) {
      const world = 2 ** (zoom - up);
      const column = ((x >> up) + world) % world;
      const layer = this.loaded.get(tileKey({ zoom: zoom - up, x: column, y: y >> up }));
      if (layer !== undefined) return [layer, up];
    }
    return null;
  }

  dispose() {
    this.controller.abort();
    window.clearTimeout(this.batching);
    this.tiles.dispose();
    this.index.dispose();
  }
}
