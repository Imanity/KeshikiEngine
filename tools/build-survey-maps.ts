/**
 * 由 3 级 DSS 瓦片的统计生成影像与其他图层衔接所需的贴图：
 * - public/data/dss-plate.jpg：底片底色。各张底片的底色与颜色不同，不扣除会看到拼板；
 * - public/data/dss-resolved.jpg：影像中的恒星占银河底图亮度的比例，避免星光重复；
 * - public/data/nebulae.jpg：星云中 Hα 以外的光与邻近星系的亮度，广角下代替影像。
 * 原理见 docs/rendering.md。须在 build-milky-way.ts 与 build-h-alpha.ts 之后运行；瓦片约 35 MB，缓存在 .cache/。
 */
import { dot, fromLonLat, RAD, type Vec3 } from '../src/core/math/vec3.ts';
import {
  DSS_PLATE_LIMIT,
  DSS_ZERO_POINT,
  dssLuminance,
  withoutGhosts,
  withoutHAlpha,
} from '../src/core/photometry/dss.ts';
import { H_ALPHA_MAP } from '../src/core/photometry/luminance-map.ts';
import { loadTiles, TILE_SIZE } from './dss-sampler.ts';
import { allTiles, locate } from './hips-tiles.ts';
import { encodeColor, loadSkyMap, saveSkyMap, skyMapDirection } from './sky-map.ts';

const ORDER = 3;
/** 每像素约 7′，与下面的小格相当，足以贴合底片的边缘 */
const WIDTH = 3072;
/** 统计亮度的小格边长，瓦片像素；约 6.9′ */
const CELL = 8;
const CELLS = TILE_SIZE / CELL;
const GALACTIC_POLE = fromLonLat(192.8595 * RAD, 27.1283 * RAD);

const toLuminance = Float64Array.from({ length: 256 }, (_, i) => dssLuminance(i / 255));

/** 瓦片中每个小格、每个颜色通道的亮度中位数与平均值 */
function summarize(image: Uint8Array) {
  const median = new Float32Array(CELLS * CELLS * 3);
  const mean = new Float32Array(CELLS * CELLS * 3);
  const values = new Uint8Array(CELL * CELL);
  for (let i = 0; i < median.length; i++) {
    const cell = Math.floor(i / 3);
    const corner = Math.floor(cell / CELLS) * CELL * TILE_SIZE + (cell % CELLS) * CELL;
    let sum = 0;
    for (let j = 0; j < values.length; j++) {
      const at = corner + Math.floor(j / CELL) * TILE_SIZE + (j % CELL);
      values[j] = image[at * 4 + (i % 3)];
      sum += toLuminance[values[j]];
    }
    median[i] = toLuminance[values.sort()[values.length >> 1]];
    mean[i] = sum / values.length;
  }
  return { median, mean };
}

const images = await loadTiles(ORDER, allTiles(ORDER));
const tiles = new Map([...images].map(([tile, image]) => [tile, summarize(image)]));
const milkyWay = await loadSkyMap('milky-way.jpg');
const hAlpha = await loadSkyMap('h-alpha.jpg', H_ALPHA_MAP);

/** 某贴图像素处的统计值与银河底图的亮度 */
function statisticsAt(x: number, y: number) {
  const { ra, dec } = skyMapDirection(x, y, WIDTH);
  const direction = fromLonLat(ra, dec);
  const { tile, ne, nw } = locate(direction, ORDER);
  const summary = tiles.get(tile);
  if (!summary) throw new Error(`缺少瓦片 ${ORDER}/${tile}`);
  const at = (Math.floor(ne / CELL) * CELLS + Math.floor(nw / CELL)) * 3;
  const colorAt = (values: Float32Array) =>
    withoutGhosts([values[at], values[at + 1], values[at + 2]], direction);
  const median = colorAt(summary.median);
  const mean = colorAt(summary.mean);
  const starlight = milkyWay(ra, dec);
  return [0, 1, 2].map((c) => ({ median: median[c], mean: mean[c], starlight: starlight[c] }));
}

type Statistics = ReturnType<typeof statisticsAt>[number];
const saveStatistics = (name: string, toValue: (statistics: Statistics) => number) =>
  saveSkyMap(name, WIDTH, (x, y) => statisticsAt(x, y).map(toValue) as Vec3);

await saveStatistics('dss-plate.jpg', ({ median }) => median / DSS_PLATE_LIMIT);

/** 比例按约 20′ 见方统计：更小的范围内恒星太少，起伏很大 */
const SHARE_STEP = 3;
await saveSkyMap('dss-resolved.jpg', WIDTH / SHARE_STEP, (x, y) => {
  const block = Array.from({ length: SHARE_STEP ** 2 }, (_, i) =>
    statisticsAt(x * SHARE_STEP + (i % SHARE_STEP), y * SHARE_STEP + Math.floor(i / SHARE_STEP)),
  );
  return [0, 1, 2].map((c) => {
    const resolved = block.reduce(
      (sum, cell) => sum + cell[c].mean - Math.min(cell[c].median, DSS_PLATE_LIMIT),
      0,
    );
    const starlight = block.reduce((sum, cell) => sum + cell[c].starlight, 0);
    return resolved / Math.max(1e-7, starlight);
  }) as Vec3;
});

/** Hα 底图更细，取像素内 3×3 点的平均，瑞利 */
function hAlphaAt(x: number, y: number) {
  const values = Array.from({ length: 9 }, (_, i) => {
    const { ra, dec } = skyMapDirection(
      x + ((i % 3) - 1) / 3,
      y + (Math.floor(i / 3) - 1) / 3,
      WIDTH,
    );
    return hAlpha(ra, dec)[0];
  });
  return values.reduce((a, b) => a + b) / values.length;
}
const nebulaAt = (x: number, y: number) =>
  statisticsAt(x, y).map(({ median, starlight }) => median - DSS_PLATE_LIMIT - starlight) as Vec3;

await saveSkyMap('nebulae.jpg', WIDTH, (x, y) => {
  const nebula = withoutHAlpha(nebulaAt(x, y), hAlphaAt(x, y));
  return encodeColor(nebula.map((c) => Math.max(0, c)) as Vec3);
});

// DSS_PLATE_LIMIT 的依据：银纬 30° 以上底色的分布
const HIGH_LATITUDE = 0.5; // sin 30°
const plates: number[] = [];
for (let y = 0; y < WIDTH / 2; y += 2)
  for (let x = 0; x < WIDTH; x += 2) {
    const { ra, dec } = skyMapDirection(x, y, WIDTH);
    if (Math.abs(dec) < 1 && Math.abs(dot(fromLonLat(ra, dec), GALACTIC_POLE)) > HIGH_LATITUDE)
      plates.push(...statisticsAt(x, y).map(({ median }) => median / DSS_ZERO_POINT));
  }
const sorted = Float32Array.from(plates).sort();
const quantiles = [0.5, 0.9, 0.97, 0.99, 0.999].map(
  (q) => `${q * 100}% ${sorted[Math.floor(q * (sorted.length - 1))].toFixed(3)}`,
);
console.log(`银纬 30° 以上的底色，以 22 等为单位：${quantiles.join('，')}`);

// DSS_H_ALPHA 的依据：发射星云在影像中的亮度随 Hα 强度的变化。更亮处底片饱和，更暗处淹没在底色中
const bins = Map.groupBy(
  Array.from({ length: (WIDTH * WIDTH) / 2 }, (_, i) => [i % WIDTH, Math.floor(i / WIDTH)])
    .filter(([x, y]) => skyMapDirection(x, y, WIDTH).dec > -10 * RAD)
    .map(([x, y]) => ({ x, y, intensity: hAlphaAt(x, y) }))
    .filter(({ intensity }) => intensity > 300 && intensity < 2000),
  ({ intensity }) => Math.round(Math.log2(intensity / 100) * 3),
);
for (const [bin, cells] of [...bins].sort(([a], [b]) => a - b)) {
  const nebulae = cells.map(({ x, y }) => nebulaAt(x, y));
  const typical = [0, 1, 2].map((c) => {
    const values = nebulae.map((nebula) => nebula[c]).sort((a, b) => a - b);
    return (values[values.length >> 1] * 1e5).toFixed(1);
  });
  const intensity = (100 * 2 ** (bin / 3)).toFixed(0);
  console.log(
    `Hα ${intensity} R（${cells.length} 格）：影像亮度 ${typical.join('，')} ×10⁻⁵ cd/m²`,
  );
}
