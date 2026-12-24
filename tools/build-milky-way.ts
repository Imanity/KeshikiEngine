/**
 * 生成未单独绘制的恒星的弥散光，单位 cd/m²：
 * - public/data/milky-way.jpg：始终不逐颗绘制的恒星，由 NASA Deep Star Maps 2020 换算；
 * - public/data/faint-stars.jpg：public/data/stars/ 中的恒星，放大后改为逐颗绘制。
 * 标定依据见 docs/rendering.md。须在 build-faint-stars.ts 之后运行。
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FloatType } from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { decodeStarTile } from '../src/core/astro/star-tile.ts';
import { toLonLat, type Vec3 } from '../src/core/math/vec3.ts';
import { luminanceOf, magnitudeToIlluminance } from '../src/core/photometry/units.ts';
import { fetchCached } from './fetch-cached.ts';
import { loadOpenNgc } from './open-ngc.ts';
import { encodeColor, saveSkyMap } from './sky-map.ts';

const NAME = 'milkyway_2020_4k.exr';
const SOURCE = `https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/${NAME}`;
const STARS = join(import.meta.dirname, '../public/data/stars');
const [WIDTH, HEIGHT] = [4096, 2048];
/** 底图数值 → cd/m²，由 49 个天区的 Gaia DR3 暗星（G > 11.5）总流量拟合，离散 0.13 等 */
const FAINT_SCALE = 1.273e-3;
/** 底图按 Gaia 的宽波段计亮度，偏红的天区须按颜色折算到 V 波段 */
const COLOR_EXPONENT = 0.71;
/** 星表截止于 11 等，底图始于 11.5 等；中间半个星等的光量取与 10.5–11 等相同 */
const GAP_PROXY = magnitudeToIlluminance(10.5);
/** 分块恒星的光抹匀的半径，像素；约 1° */
const BLUR_RADIUS = 6;
/** 抹匀后没有更多细节，不必保留原分辨率 */
const FAINT_STARS_WIDTH = 1024;

const wrap = (x: number) => (x + WIDTH) % WIDTH;
const latitudeOf = (y: number) => (0.5 - (y + 0.5) / HEIGHT) * Math.PI;

async function loadMap() {
  const file = await fetchCached(SOURCE, `nasa/${NAME}`);
  if (!file) throw new Error(`${NAME} 不存在`);
  const loader = new EXRLoader();
  loader.setDataType(FloatType);
  return loader.parse(new Uint8Array(file).buffer).data as Float32Array;
}

/** 三次盒式模糊近似高斯；横向按纬度加宽 */
function blur(source: Float32Array) {
  let current = source;
  for (let pass = 0; pass < 3; pass++) {
    const rows = new Float32Array(source.length);
    for (let y = 0; y < HEIGHT; y++) {
      const reach = Math.min(WIDTH / 2 - 1, Math.round(BLUR_RADIUS / Math.cos(latitudeOf(y))));
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += current[y * WIDTH + wrap(i)];
      for (let x = 0; x < WIDTH; x++) {
        rows[y * WIDTH + x] = sum / (2 * reach + 1);
        sum += current[y * WIDTH + wrap(x + reach + 1)] - current[y * WIDTH + wrap(x - reach)];
      }
    }
    const columns = new Float32Array(source.length);
    const clamp = (y: number) => Math.min(HEIGHT - 1, Math.max(0, y));
    for (let x = 0; x < WIDTH; x++) {
      let sum = 0;
      for (let j = -BLUR_RADIUS; j <= BLUR_RADIUS; j++) sum += rows[clamp(j) * WIDTH + x];
      for (let y = 0; y < HEIGHT; y++) {
        columns[y * WIDTH + x] = sum / (2 * BLUR_RADIUS + 1);
        sum +=
          rows[clamp(y + BLUR_RADIUS + 1) * WIDTH + x] - rows[clamp(y - BLUR_RADIUS) * WIDTH + x];
      }
    }
    current = columns;
  }
  return current;
}

/** 分块恒星抹匀后的亮度：全部恒星，以及用来代表 11–11.5 等的那一部分。各含三个颜色通道。 */
async function smearFaintStars() {
  const channels = () => [0, 1, 2].map(() => new Float32Array(WIDTH * HEIGHT));
  const [all, gap] = [channels(), channels()];
  for (const name of await readdir(STARS)) {
    const file = await readFile(join(STARS, name));
    const tile = decodeStarTile(Number.parseInt(name, 10), new Uint8Array(file).buffer);
    for (let at = 0; at < tile.count * 3; at += 3) {
      const [ra, dec] = toLonLat([...tile.directions.subarray(at, at + 3)] as Vec3);
      const light = [...tile.illuminances.subarray(at, at + 3)] as Vec3;
      const x = wrap(Math.floor((0.5 - ra / (2 * Math.PI) + 1) * WIDTH));
      const y = Math.min(HEIGHT - 1, Math.floor((0.5 - dec / Math.PI) * HEIGHT));
      const solidAngle = ((2 * Math.PI) / WIDTH) * (Math.PI / HEIGHT) * Math.cos(latitudeOf(y));
      for (const target of luminanceOf(light) < GAP_PROXY ? [all, gap] : [all])
        light.forEach((value, c) => {
          target[c][y * WIDTH + x] += value / solidAngle;
        });
    }
  }
  return { all: all.map(blur), gap: gap.map(blur) };
}

/**
 * 底图把球状星团抹成了 5′ 的光斑，而巡天影像能分辨其中的恒星，两者重叠会出现模糊的光晕。
 * 因此以周围的中位亮度填平，星团只由影像与 nebulae.jpg 表现。
 */
async function removeGlobularClusters(map: Float32Array) {
  const pixelsPerArcmin = HEIGHT / (180 * 60);
  for (const { type, ra, dec, major } of await loadOpenNgc()) {
    if (type !== 'GCl') continue;
    // 多留 1.5 像素，容纳光斑的插值边缘
    const radius = ((major ?? 5) / 2) * pixelsPerArcmin + 1.5;
    const reach = Math.ceil(radius * 2);
    const [x, y] = [(0.5 - ra / (2 * Math.PI) + 1) * WIDTH, (0.5 + dec / Math.PI) * HEIGHT];
    const near: { at: number; distance: number }[] = [];
    for (let j = -reach; j <= reach; j++) {
      const row = Math.floor(y) + j;
      if (row < 0 || row >= HEIGHT) continue;
      const stretch = 1 / Math.cos(((row + 0.5) / HEIGHT - 0.5) * Math.PI);
      const span = Math.min(WIDTH / 2, Math.ceil(reach * stretch));
      for (let i = -span; i <= span; i++) {
        const column = Math.floor(x) + i;
        const distance = Math.hypot((column + 0.5 - x) / stretch, row + 0.5 - y);
        near.push({ at: (row * WIDTH + wrap(column % WIDTH)) * 4, distance });
      }
    }
    const ring = near.filter(({ distance }) => distance > radius && distance <= reach);
    for (const c of [0, 1, 2]) {
      const background = Float32Array.from(ring, ({ at }) => map[at + c]).sort();
      for (const { at, distance } of near)
        if (distance <= radius) map[at + c] = background[background.length >> 1];
    }
  }
}

const map = await loadMap();
await removeGlobularClusters(map);
const { all, gap } = await smearFaintStars();

await saveSkyMap('milky-way.jpg', WIDTH, (x, y) => {
  const i = y * WIDTH + x;
  // EXR 解码后首行为南天极
  const at = ((HEIGHT - 1 - y) * WIDTH + x) * 4;
  const color: Vec3 = [map[at], map[at + 1], map[at + 2]];
  const toVisual = (Math.max(color[2], 1e-6) / Math.max(color[0], 1e-6)) ** COLOR_EXPONENT;
  return encodeColor(color.map((value, c) => FAINT_SCALE * toVisual * value + gap[c][i]) as Vec3);
});

const step = WIDTH / FAINT_STARS_WIDTH;
await saveSkyMap('faint-stars.jpg', FAINT_STARS_WIDTH, (x, y) => {
  const i = (y * step + step / 2) * WIDTH + x * step + step / 2;
  return encodeColor([all[0][i], all[1][i], all[2][i]]);
});
