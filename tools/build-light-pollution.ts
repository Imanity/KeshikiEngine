/**
 * 由 New World Atlas 2015（Falchi 等 2016）生成 public/data/light-pollution/*.bin。
 * 分块格式见 src/core/photometry/pollution-atlas.ts。
 *
 * 需先从 https://doi.org/10.5880/GFZ.1.4.2016.001 下载 World_Atlas_2015.zip（653 MB），
 * 放到 .cache/light-pollution/。解开后有 2.9 GB，因此边解压边处理，不写到磁盘。
 */
import { createReadStream } from 'node:fs';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createInflateRaw, gzip } from 'node:zlib';
import {
  CELLS_PER_DEGREE,
  encodeLuminance,
  packTile,
  TILE_CELLS,
  TILE_ROWS,
  tileName,
} from '../src/core/photometry/pollution-atlas.ts';

const ZIP = join(import.meta.dirname, '../.cache/light-pollution/World_Atlas_2015.zip');
const OUTPUT = join(import.meta.dirname, '../public/data/light-pollution');
const ENTRY = 'World_Atlas_2015.tif';

/** 原图为 30″ 网格的 32 位浮点数，未压缩，按 128×128 分块依次存放；数值单位 mcd/m² */
const WIDTH = 43_200;
const HEIGHT = 17_406;
const BLOCK = 128;
const BLOCK_BYTES = BLOCK * BLOCK * 4;
const FIRST_BLOCK = 368_166;
const BLOCKS_ACROSS = Math.ceil(WIDTH / BLOCK);
const BLOCKS_DOWN = Math.ceil(HEIGHT / BLOCK);

/** 每个输出格合并的原像素数 */
const FACTOR = 120 / CELLS_PER_DEGREE;
const COLUMNS = WIDTH / FACTOR;
const ROWS = 180 * CELLS_PER_DEGREE;
/** 原图第 7 行的像素中心恰在北纬 85° */
const ROW_AT_85 = 6;

/** 在压缩包中找到条目，返回压缩数据的起点。 */
async function findEntry() {
  const file = await open(ZIP);
  try {
    const head = Buffer.alloc(4096);
    await file.read(head, 0, head.length, 0);
    for (let at = 0; head.readUInt32LE(at) === 0x04034b50; ) {
      const [nameLength, extraLength] = [head.readUInt16LE(at + 26), head.readUInt16LE(at + 28)];
      const data = at + 30 + nameLength + extraLength;
      if (head.toString('latin1', at + 30, at + 30 + nameLength) === ENTRY) return data;
      at = data + head.readUInt32LE(at + 18);
    }
    throw new Error(`压缩包中没有 ${ENTRY}`);
  } finally {
    await file.close();
  }
}

/** 依次给出原图的每一块。 */
async function* readBlocks() {
  const stream = createReadStream(ZIP, { start: await findEntry(), highWaterMark: 1 << 20 }).pipe(
    createInflateRaw({ chunkSize: 1 << 20 }),
  );
  const block = Buffer.alloc(BLOCK_BYTES);
  let [position, filled, index] = [0, 0, 0];
  for await (const chunk of stream) {
    let at = Math.max(0, FIRST_BLOCK - position);
    position += chunk.length;
    while (at < chunk.length && index < BLOCKS_ACROSS * BLOCKS_DOWN) {
      const copied = chunk.copy(block, filled, at);
      at += copied;
      filled += copied;
      if (filled < BLOCK_BYTES) continue;
      yield { index, values: new Float32Array(block.buffer, block.byteOffset, BLOCK * BLOCK) };
      filled = 0;
      index++;
    }
  }
  if (index !== BLOCKS_ACROSS * BLOCKS_DOWN) throw new Error(`原图不完整，只读到 ${index} 块`);
}

/** 输出格的纬度落在网格线上，因此上下边缘的一行原像素由两格平分。 */
async function downsample() {
  const sums = new Float32Array(COLUMNS * ROWS);
  const offset = 5 * CELLS_PER_DEGREE - ROW_AT_85 / FACTOR;
  for await (const { index, values } of readBlocks()) {
    const left = (index % BLOCKS_ACROSS) * BLOCK;
    const top = Math.floor(index / BLOCKS_ACROSS) * BLOCK;
    for (let y = 0; y < BLOCK && top + y < HEIGHT; y++) {
      const row = (top + y) / FACTOR + offset;
      const targets = row % 1 === 0.5 ? [Math.floor(row), Math.ceil(row)] : [Math.round(row)];
      for (let x = 0; x < BLOCK && left + x < WIDTH; x++) {
        const value = values[y * BLOCK + x];
        if (value <= 0) continue;
        const column = Math.floor((left + x) / FACTOR);
        for (const target of targets) sums[target * COLUMNS + column] += value / targets.length;
      }
    }
  }
  return sums.map((sum) => (sum / FACTOR ** 2) * 1e-3);
}

const luminance = await downsample();
await rm(OUTPUT, { recursive: true, force: true });
await mkdir(OUTPUT, { recursive: true });
let [files, bytes] = [0, 0];
for (let row = 0; row < TILE_ROWS; row++)
  for (let column = 0; column * TILE_CELLS < COLUMNS; column++) {
    const cells = new Uint8Array(TILE_CELLS ** 2).map((_, i) => {
      const x = column * TILE_CELLS + (i % TILE_CELLS);
      const y = row * TILE_CELLS + Math.floor(i / TILE_CELLS);
      return encodeLuminance(luminance[y * COLUMNS + x]);
    });
    const packed = await promisify(gzip)(packTile(cells), { level: 9 });
    await writeFile(join(OUTPUT, `${tileName(column, row)}.bin`), packed);
    files++;
    bytes += packed.length;
  }
console.log(`写入 ${files} 块，共 ${(bytes / 1e6).toFixed(1)} MB`);
