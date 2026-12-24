/**
 * 由 SDSS DR9 的 g、r 波段生成 public/data/showpieces/*.jpg：DSS 底片上过曝的天体的亮度。
 * 原理与核对结果见 docs/rendering.md。须在 build-faint-stars.ts 之后运行；
 * 原始影像约 90 MB，缓存在 .cache/。
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { SHOWPIECES, type Showpiece, showpiecePosition } from '../src/core/astro/showpieces.ts';
import { decodeStarTile } from '../src/core/astro/star-tile.ts';
import { angleBetween, fromLonLat, RAD, toLonLat, type Vec3 } from '../src/core/math/vec3.ts';
import { encodeLuminance, SHOWPIECE_MAP } from '../src/core/photometry/luminance-map.ts';
import {
  illuminanceToMagnitude,
  surfaceBrightnessToLuminance,
} from '../src/core/photometry/units.ts';
import { fetchCached } from './fetch-cached.ts';

const DATA = join(import.meta.dirname, '../public/data');
const OUTPUT = join(DATA, 'showpieces');
const SERVICE = 'https://alasky.cds.unistra.fr/hips-image-services/hips2fits';
/** 影像的原始像素边长，角秒；像素值为每个原始像素的流量，nanomaggie */
const SDSS_PIXEL = 0.396;
/** 太阳的 g − r（AB 星等），以它为白色 */
const SOLAR_COLOR = 0.44;

async function fetchBand({ id, center, size }: Showpiece, band: 'g' | 'r', width: number) {
  const [ra, dec] = toLonLat(center).map((angle) => angle / RAD);
  const query = new URLSearchParams({
    hips: `CDS/P/SDSS9/${band}`,
    width: `${width}`,
    height: `${width}`,
    fov: `${size / RAD}`,
    ra: `${ra}`,
    dec: `${dec}`,
    projection: 'TAN',
    coordsys: 'icrs',
    format: 'fits',
  });
  const file = await fetchCached(`${SERVICE}?${query}`, `sdss/${id}-${band}-${width}.fits`);
  if (!file) throw new Error(`没有 ${id} 的 ${band} 波段影像`);
  return readFits(file, width);
}

/** 读取单精度浮点的 FITS 图像；翻转为首行在北 */
function readFits(file: Buffer, width: number) {
  const end = file.indexOf('END     ', 0, 'latin1');
  const start = Math.ceil((end + 80) / 2880) * 2880;
  return Float32Array.from({ length: width * width }, (_, i) =>
    file.readFloatBE(start + 4 * ((width - 1 - Math.floor(i / width)) * width + (i % width))),
  );
}

/** g、r 流量 → 各颜色通道的亮度。与 DSS 一致：红、蓝取两个波段，绿取其间 */
function toLuminance(g: number, r: number): Vec3 {
  const [blue, red] = [g, r].map((flux) => Math.max(1e-4, flux) / SDSS_PIXEL ** 2);
  const warm = red * 10 ** (-0.4 * SOLAR_COLOR);
  const color: Vec3 = [warm, Math.sqrt(warm * blue), blue];
  // V = g − 0.59(g − r) − 0.01（Jester 等 2005）
  const visual = blue ** 0.41 * red ** 0.59 * 10 ** 0.004;
  const scale = visual / (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]);
  return color.map((value) => value * scale * surfaceBrightnessToLuminance(22.5)) as Vec3;
}

/** 星表中亮于 11 等的恒星：它们由恒星图层按真实亮度绘制，影像中的须抹去 */
async function loadCatalog() {
  const directions: { direction: Vec3; magnitude: number }[] = [];
  const stars = await readFile(join(DATA, 'stars.bin'));
  for (let at = 0; at < stars.length; at += 12)
    directions.push({
      direction: fromLonLat(stars.readFloatLE(at), stars.readFloatLE(at + 4)),
      magnitude: stars.readInt16LE(at + 8) / 1000,
    });
  for (const name of await readdir(join(DATA, 'stars'))) {
    const file = await readFile(join(DATA, 'stars', name));
    const tile = decodeStarTile(Number.parseInt(name, 10), new Uint8Array(file).buffer);
    for (let i = 0; i < tile.count; i++)
      directions.push({
        direction: [...tile.directions.subarray(i * 3, i * 3 + 3)] as Vec3,
        magnitude: illuminanceToMagnitude(tile.illuminances[i * 3 + 1]),
      });
  }
  return directions;
}

/** 星像在影像中的半径，角秒：越亮越大，上限约为最亮星的晕 */
const starRadius = (magnitude: number) => Math.min(30, 4 + 3 * Math.max(0, 11 - magnitude));

/** 以周围一圈的中位数填补恒星所在的圆 */
function eraseStar(image: Float32Array, width: number, [x, y]: [number, number], radius: number) {
  const pixels: { at: number; distance: number }[] = [];
  const reach = Math.ceil(radius * 1.5);
  for (let j = -reach; j <= reach; j++)
    for (let i = -reach; i <= reach; i++) {
      const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
      if (px >= 0 && py >= 0 && px < width && py < width)
        pixels.push({ at: (py * width + px) * 3, distance: Math.hypot(i, j) });
    }
  const ring = pixels.filter(({ distance }) => distance > radius && distance <= reach);
  if (ring.length === 0) return;
  for (const c of [0, 1, 2]) {
    const values = Float32Array.from(ring, ({ at }) => image[at + c]).sort();
    for (const { at, distance } of pixels)
      if (distance <= radius) image[at + c] = values[values.length >> 1];
  }
}

const catalog = await loadCatalog();
await mkdir(OUTPUT, { recursive: true });
for (const showpiece of SHOWPIECES) {
  const width = showpiece.size > 0.5 * RAD ? 1536 : 768;
  const [g, r] = await Promise.all([
    fetchBand(showpiece, 'g', width),
    fetchBand(showpiece, 'r', width),
  ]);
  const image = new Float32Array(width * width * 3);
  for (let i = 0; i < width * width; i++) image.set(toLuminance(g[i], r[i]), i * 3);

  const pixelsPerArcsec = width / ((showpiece.size / RAD) * 3600);
  for (const { direction, magnitude } of catalog) {
    if (angleBetween(direction, showpiece.center) > showpiece.size) continue;
    const position = showpiecePosition(showpiece, direction).map((p) => p * width);
    eraseStar(image, width, position as [number, number], starRadius(magnitude) * pixelsPerArcsec);
  }

  const pixels = Buffer.alloc(width * width * 4);
  for (let i = 0; i < width * width; i++)
    for (const c of [0, 1, 2])
      pixels[i * 4 + c] = Math.round(255 * encodeLuminance(image[i * 3 + c], SHOWPIECE_MAP));
  const { data } = jpeg.encode({ data: pixels, width, height: width }, 88);
  await writeFile(join(OUTPUT, `${showpiece.id}.jpg`), data);
  console.log(`${showpiece.id} ${width} 像素见方，${(data.length / 1e3).toFixed(0)} kB`);
}
