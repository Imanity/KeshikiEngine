import type { Raster } from '../core/terrain/snow-survey.ts';
import { createQueue } from './queue.ts';
import { retry } from './retry.ts';

/** 文件开头的这一段含全部索引；这类文件把最粗的几级放在最前，320 米的一级也在其中 */
const HEAD_BYTES = 49_152;
/** 相邻的块之间隔着不超过这么多字节时，合并成一次请求 */
const GAP_BYTES = 16_384;
/** 服务器在美国西部，单个连接很慢：约 500 KB 的一块，拆成几段同时下载由 15 s 减到 3 s */
const PIECE_BYTES = 131_072;
const TIMEOUT_MS = 20_000;
const enqueue = createQueue(8);

/** TIFF 6.0 与 GeoTIFF 1.1 的字段编号 */
const TAG = {
  width: 256,
  height: 257,
  compression: 259,
  bands: 277,
  predictor: 317,
  tileSize: 322,
  tileOffsets: 324,
  tileBytes: 325,
  pixelScale: 33550,
  tiePoint: 33922,
};
const DEFLATE = 8;
const HORIZONTAL_DIFFERENCE = 2;

type Fields = Map<number, number[]>;

interface Level {
  spacingM: number;
  width: number;
  height: number;
  tileSize: number;
  bands: number;
  offsets: number[];
  lengths: number[];
}

/** 字段的数值；只解析用得到的几种类型 */
function readValues(view: DataView, entry: number) {
  const [type, count] = [view.getUint16(entry + 2, true), view.getUint32(entry + 4, true)];
  const readers: Record<number, [bytes: number, read: (at: number) => number]> = {
    3: [2, (at) => view.getUint16(at, true)],
    4: [4, (at) => view.getUint32(at, true)],
    12: [8, (at) => view.getFloat64(at, true)],
  };
  const reader = readers[type];
  if (!reader) return null;
  const [bytes, read] = reader;
  const start = count * bytes <= 4 ? entry + 8 : view.getUint32(entry + 8, true);
  return Array.from({ length: count }, (_, i) => read(start + i * bytes));
}

function readDirectories(view: DataView): Fields[] {
  if (view.getUint16(0) !== 0x4949 || view.getUint16(2, true) !== 42)
    throw new Error('不是小端序的 TIFF 文件');
  const directories: Fields[] = [];
  for (let at = view.getUint32(4, true); at !== 0; ) {
    const count = view.getUint16(at, true);
    const fields: Fields = new Map();
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      const values = readValues(view, entry);
      if (values) fields.set(view.getUint16(entry, true), values);
    }
    directories.push(fields);
    at = view.getUint32(at + 2 + count * 12, true);
  }
  return directories;
}

/** 索引 → 左上角坐标与各级分辨率，由细到粗 */
export function parseHead(head: ArrayBuffer) {
  const directories = readDirectories(new DataView(head));
  const field = (fields: Fields, tag: number) => {
    const values = fields.get(tag);
    if (!values) throw new Error(`影像缺少字段 ${tag}`);
    return values;
  };
  const [full] = directories;
  const [, , , westM, northM] = field(full, TAG.tiePoint);
  const fullWidth = field(full, TAG.width)[0];
  const levels = directories.map((fields): Level => {
    const [compression, predictor] = [TAG.compression, TAG.predictor].map(
      (t) => field(fields, t)[0],
    );
    if (compression !== DEFLATE || predictor !== HORIZONTAL_DIFFERENCE)
      throw new Error('影像的压缩方式不受支持');
    const width = field(fields, TAG.width)[0];
    return {
      spacingM: (field(full, TAG.pixelScale)[0] * fullWidth) / width,
      width,
      height: field(fields, TAG.height)[0],
      tileSize: field(fields, TAG.tileSize)[0],
      // 只有一个波段时可以省略
      bands: fields.get(TAG.bands)?.[0] ?? 1,
      offsets: field(fields, TAG.tileOffsets),
      lengths: field(fields, TAG.tileBytes),
    };
  });
  return { westM, northM, levels };
}

const fetchPiece = (url: string, from: number, bytes: number) =>
  enqueue(() =>
    retry(async () => {
      const response = await fetch(url, {
        headers: { Range: `bytes=${from}-${from + bytes - 1}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${response.status} ${url}`);
      return response.arrayBuffer();
    }),
  );

/** 文件的一段；文件不存在时为 null */
async function fetchRange(url: string, from: number, bytes: number) {
  const pieces = await Promise.all(
    Array.from({ length: Math.ceil(bytes / PIECE_BYTES) }, (_, i) => {
      const skipped = i * PIECE_BYTES;
      return fetchPiece(url, from + skipped, Math.min(PIECE_BYTES, bytes - skipped));
    }),
  );
  const found = pieces.filter((piece) => piece !== null);
  return found.length === pieces.length ? new Blob(found).arrayBuffer() : null;
}

/** 同一景影像会为远近几幅图各读一次 */
const heads = new Map<string, Promise<ArrayBuffer | null>>();
function fetchHead(url: string) {
  const head = heads.get(url) ?? fetchRange(url, 0, HEAD_BYTES);
  heads.set(url, head);
  return head;
}

/** 解压一块，并还原水平差分 */
async function decodeTile(data: ArrayBuffer, { tileSize, bands }: Level) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  const pixels = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = tileSize * bands;
  for (let i = 0; i < pixels.length; i++) if (i % stride >= bands) pixels[i] += pixels[i - bands];
  return pixels;
}

/**
 * 读取 8 位云优化 GeoTIFF 中 places 所在的各块，places 为影像投影中的坐标，
 * 取不粗于 spacingM 的最粗一级。没有读取的像素为 0；文件不存在时为 null。
 */
export async function readRaster(
  url: string,
  spacingM: number,
  places: Iterable<[eastM: number, northM: number]>,
): Promise<Raster | null> {
  const head = await fetchHead(url);
  if (!head) return null;
  const { westM, northM, levels } = parseHead(head);
  // 各级的边长取整，间距略有出入
  const level = levels.findLast((candidate) => candidate.spacingM < 1.05 * spacingM) ?? levels[0];
  const { width, height, tileSize, bands, offsets, lengths } = level;
  const columns = Math.ceil(width / tileSize);
  const raster = new Uint8Array(width * height * bands);

  const addTile = async (index: number, data: ArrayBuffer) => {
    const pixels = await decodeTile(data, level);
    const [left, top] = [(index % columns) * tileSize, Math.floor(index / columns) * tileSize];
    const visible = Math.min(tileSize, width - left);
    for (let y = 0; y < Math.min(tileSize, height - top); y++) {
      const from = y * tileSize * bands;
      raster.set(pixels.subarray(from, from + visible * bands), ((top + y) * width + left) * bands);
    }
  };
  const spanM = tileSize * level.spacingM;
  const wanted = new Set<number>();
  for (const [east, north] of places) {
    const [column, row] = [(east - westM) / spanM, (northM - north) / spanM].map(Math.floor);
    if (column >= 0 && column < columns && row >= 0) wanted.add(row * columns + column);
  }
  const end = (index: number) => offsets[index] + lengths[index];
  const addRun = async (run: number[]) => {
    const [from, to] = [offsets[run[0]], end(run[run.length - 1])];
    const [data, start] =
      to <= head.byteLength ? [head, 0] : [await fetchRange(url, from, to - from), from];
    if (!data) throw new Error(`影像已被移除：${url}`);
    await Promise.all(
      run.map((index) => addTile(index, data.slice(offsets[index] - start, end(index) - start))),
    );
  };
  const runs: number[][] = [];
  for (const index of [...offsets.keys()].filter((i) => wanted.has(i) && lengths[i] > 0)) {
    const run = runs.at(-1);
    const gap = run && offsets[index] - end(run[run.length - 1]);
    if (run && gap !== undefined && gap >= 0 && gap <= GAP_BYTES) run.push(index);
    else runs.push([index]);
  }
  await Promise.all(runs.map(addRun));
  return { westM, northM, spacingM: level.spacingM, width, height, pixels: raster };
}
