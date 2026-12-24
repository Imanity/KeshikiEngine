/** 由 NASA CGI Moon Kit 生成月面反照率与坡度贴图：public/data/moon-{albedo,slope}.jpg。 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { TIFFLoader } from 'three/addons/loaders/TIFFLoader.js';
import { fetchCached } from './fetch-cached.ts';

const SOURCE =
  'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720';
const [WIDTH, HEIGHT] = [4096, 2048];
const ELEVATION = { width: 5760, height: 2880, metersPerUnit: 0.5 };
const MOON_RADIUS_M = 1_737_400;
/** 坡度编码范围，与 shaders/moon.frag.glsl 一致；约 31°，超出者极少 */
const MAX_SLOPE = 0.6;

async function download(name: string) {
  const file = await fetchCached(`${SOURCE}/${name}`, `nasa/${name}`);
  if (!file) throw new Error(`${name} 不存在`);
  return file;
}

async function save(name: string, pixels: Buffer) {
  const { data } = jpeg.encode({ data: pixels, width: WIDTH, height: HEIGHT }, 85);
  await writeFile(join(import.meta.dirname, '../public/data', name), data);
  console.log(`${name} ${(data.length / 1e6).toFixed(1)} MB`);
}

const color = new TIFFLoader().parse(
  new Uint8Array(await download('lroc_color_poles_4k.tif')).buffer,
);
if (color.width !== WIDTH) throw new Error(`彩色贴图宽度为 ${color.width}`);
const colorData = color.data as Uint8Array;
await save('moon-albedo.jpg', Buffer.from(colorData));

/** 正面圆盘的平均反照率（线性），着色时据此归一化，使整个月面的总亮度等于星历给出的星等 */
let [sum, weight] = [0, 0];
for (let y = 0; y < HEIGHT; y++)
  for (let x = WIDTH / 4; x < (WIDTH * 3) / 4; x++) {
    const [longitude, latitude] = [(x / WIDTH - 0.5) * 2 * Math.PI, (0.5 - y / HEIGHT) * Math.PI];
    const facing = Math.cos(latitude) * Math.cos(longitude);
    const area = facing * Math.cos(latitude);
    const [r, g, b] = [0, 1, 2].map((c) => {
      const value = colorData[(y * WIDTH + x) * 4 + c] / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    sum += area * (0.2126 * r + 0.7152 * g + 0.0722 * b);
    weight += area;
  }
console.log(`正面平均反照率 ${(sum / weight).toFixed(3)}（贴图的线性值）`);

/** 16 位无压缩高程，像素从文件第 8 字节起连续存放 */
const elevation = await download('ldem_16_uint.tif');
const elevationAt = (x: number, y: number) => {
  const column = (Math.round(x) + ELEVATION.width) % ELEVATION.width;
  const row = Math.min(ELEVATION.height - 1, Math.max(0, Math.round(y)));
  return elevation.readUInt16LE(8 + (row * ELEVATION.width + column) * 2) * ELEVATION.metersPerUnit;
};
const encodeSlope = (slope: number) =>
  Math.round(255 * (0.5 + 0.5 * Math.min(1, Math.max(-1, slope / MAX_SLOPE))));

const slopes = Buffer.alloc(WIDTH * HEIGHT * 4);
const metersPerRow = (Math.PI * MOON_RADIUS_M) / ELEVATION.height;
for (let y = 0; y < HEIGHT; y++) {
  const row = ((y + 0.5) / HEIGHT) * ELEVATION.height - 0.5;
  const shrink = Math.max(0.02, Math.cos((0.5 - (y + 0.5) / HEIGHT) * Math.PI));
  for (let x = 0; x < WIDTH; x++) {
    const column = ((x + 0.5) / WIDTH) * ELEVATION.width - 0.5;
    const east = elevationAt(column + 1, row) - elevationAt(column - 1, row);
    const north = elevationAt(column, row - 1) - elevationAt(column, row + 1);
    slopes.set(
      [
        encodeSlope(east / (2 * metersPerRow * shrink)),
        encodeSlope(north / (2 * metersPerRow)),
        128,
        255,
      ],
      (y * WIDTH + x) * 4,
    );
  }
}
await save('moon-slope.jpg', slopes);
