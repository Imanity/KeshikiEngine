import { deflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { parseHead, readRaster } from './geotiff.ts';

const TILE = 16;
/** 两级影像：40×40 像素、间距 80 m，与 20×20 像素、间距 160 m */
const LEVELS = [40, 20];
const WEST_M = 200_000;
const NORTH_M = 3_500_000;
const pixelAt = (size: number, x: number, y: number) =>
  x < size && y < size ? 1 + ((x + 3 * y + size) % 200) : 0;

interface Layout {
  /** 每块的边长 */
  tile?: number;
  /** 波段数；第几个波段就比第一个大几个 10 */
  bands?: number;
}

/** 一块的内容：水平差分后以 deflate 格式存放，不压缩，大小才可以预计 */
function encodeTile(size: number, column: number, row: number, { tile = TILE, bands = 1 }: Layout) {
  const pixels = Uint8Array.from({ length: tile * tile * bands }, (_, i) => {
    const at = Math.floor(i / bands);
    const value = pixelAt(size, column * tile + (at % tile), row * tile + Math.floor(at / tile));
    return value + 10 * (i % bands);
  });
  const isFirst = (i: number) => i % (tile * bands) < bands;
  const differences = pixels.map((value, i) => (isFirst(i) ? value : value - pixels[i - bands]));
  return deflateSync(differences, { level: 0 });
}

/** 按 TIFF 6.0 拼出一个小文件；数据块从 dataAt 开始，由粗到细 */
function createTiff(dataAt: number, layout: Layout = {}) {
  const { tile = TILE, bands = 1 } = layout;
  const file = Buffer.alloc(dataAt + 1_000_000);
  file.write('II', 0, 'latin1');
  file.writeUInt16LE(42, 2);
  file.writeUInt32LE(8, 4);
  let end = dataAt;
  const levels = LEVELS.map((size) => ({ size, columns: Math.ceil(size / tile) }));
  const tiles = levels
    .toReversed()
    .map(({ size, columns }) =>
      Array.from({ length: columns ** 2 }, (_, i) => {
        const data = encodeTile(size, i % columns, Math.floor(i / columns), layout);
        const offset = end;
        end += data.copy(file, offset);
        return { offset, bytes: data.length };
      }),
    )
    .toReversed();
  let at = 8;
  levels.forEach(({ size }, i) => {
    const fields: [tag: number, type: 3 | 4 | 12, values: number[]][] = [
      [256, 3, [size]],
      [257, 3, [size]],
      [259, 3, [8]],
      ...(bands > 1 ? [[277, 3, [bands]] as [number, 3, number[]]] : []),
      [317, 3, [2]],
      [322, 3, [tile]],
      [323, 3, [tile]],
      [324, 4, tiles[i].map(({ offset }) => offset)],
      [325, 4, tiles[i].map(({ bytes }) => bytes)],
    ];
    if (i === 0) fields.push([33550, 12, [80, 80, 0]], [33922, 12, [0, 0, 0, WEST_M, NORTH_M, 0]]);
    let extra = at + 2 + fields.length * 12 + 4;
    file.writeUInt16LE(fields.length, at);
    fields.forEach(([tag, type, values], f) => {
      const entry = at + 2 + f * 12;
      const bytes = { 3: 2, 4: 4, 12: 8 }[type];
      file.writeUInt16LE(tag, entry);
      file.writeUInt16LE(type, entry + 2);
      file.writeUInt32LE(values.length, entry + 4);
      const inline = values.length * bytes <= 4;
      if (!inline) file.writeUInt32LE(extra, entry + 8);
      values.forEach((value, v) => {
        const position = (inline ? entry + 8 : extra) + v * bytes;
        if (type === 3) file.writeUInt16LE(value, position);
        else if (type === 4) file.writeUInt32LE(value, position);
        else file.writeDoubleLE(value, position);
      });
      if (!inline) extra += values.length * bytes;
    });
    file.writeUInt32LE(i === levels.length - 1 ? 0 : extra, at + 2 + fields.length * 12);
    at = extra;
  });
  return file.subarray(0, end);
}

/** 以给定内容应答分段请求，并记下请求的范围 */
function serve(file: Buffer | null) {
  const ranges: string[] = [];
  vi.stubGlobal('fetch', async (_: string, { headers }: { headers: { Range: string } }) => {
    ranges.push(headers.Range);
    if (!file) return new Response(null, { status: 404 });
    const [from, to] = headers.Range.slice('bytes='.length).split('-').map(Number);
    return new Response(new Uint8Array(file.subarray(from, to + 1)), { status: 206 });
  });
  return ranges;
}
afterEach(() => vi.unstubAllGlobals());

type Place = [eastM: number, northM: number];
const placeOf = (x: number, y: number): Place => [
  WEST_M + 80 * (x + 0.5),
  NORTH_M - 80 * (y + 0.5),
];
const everywhere = Array.from({ length: 40 ** 2 }, (_, i) => placeOf(i % 40, Math.floor(i / 40)));

it('读出各级的分辨率与左上角坐标', () => {
  const file = createTiff(2_000);
  const { westM, northM, levels } = parseHead(new Uint8Array(file).buffer);
  expect([westM, northM]).toEqual([WEST_M, NORTH_M]);
  expect(levels.map(({ spacingM }) => spacingM)).toEqual([80, 160]);
});

it('还原每个像素；小文件只需一次请求', async () => {
  const ranges = serve(createTiff(2_000));
  const raster = await readRaster('https://example.test/a.tif', 80, everywhere);
  expect(raster).toMatchObject({ width: 40, height: 40, spacingM: 80 });
  raster?.pixels.forEach((value, i) => {
    expect(value).toBe(pixelAt(40, i % 40, Math.floor(i / 40)));
  });
  expect(ranges).toHaveLength(1);
});

it('取不粗于所需间距的最粗一级', async () => {
  serve(createTiff(2_000));
  const raster = await readRaster('https://example.test/b.tif', 320, everywhere);
  expect(raster?.spacingM).toBe(160);
});

it('只下载所需位置所在的块，相邻的块合并请求', async () => {
  const ranges = serve(createTiff(60_000));
  // 第一行的前两块；影像以外的位置不影响结果
  const outside: Place[] = [placeOf(-1, 0), placeOf(40 + TILE, 0), placeOf(0, -1), placeOf(0, 99)];
  const places = [placeOf(0, 0), placeOf(20, 5), ...outside];
  const raster = await readRaster('https://example.test/c.tif', 80, places);
  expect(ranges).toHaveLength(2);
  expect(raster?.pixels[20]).toBe(pixelAt(40, 20, 0));
  expect(raster?.pixels[39 * 40]).toBe(0);
});

it('彩色影像的每个波段都还原', async () => {
  serve(createTiff(2_000, { bands: 3 }));
  const raster = await readRaster('https://example.test/color.tif', 80, everywhere);
  everywhere.forEach((_, i) => {
    const first = pixelAt(40, i % 40, Math.floor(i / 40));
    const colors = [...(raster?.pixels.subarray(3 * i, 3 * i + 3) ?? [])];
    expect(colors).toEqual([first, (first + 10) % 256, (first + 20) % 256]);
  });
});

it('很大的一块拆成几段同时下载，再拼起来', async () => {
  const ranges = serve(createTiff(60_000, { tile: 400 }));
  const raster = await readRaster('https://example.test/large.tif', 80, everywhere);
  // 索引一段；一块 160 KB，分两段
  expect(ranges).toHaveLength(3);
  expect(raster?.pixels[39 * 40 + 39]).toBe(pixelAt(40, 39, 39));
});

it('影像不存在时返回 null', async () => {
  serve(null);
  expect(await readRaster('https://example.test/d.tif', 80, everywhere)).toBeNull();
});
