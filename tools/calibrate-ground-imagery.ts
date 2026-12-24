/**
 * 标定 EOxCloudless 影像的显示曲线：与同一生长季的 Sentinel-2 L2A 地表反射率逐点比较。
 * 结论见 docs/rendering.md。
 */
import { decode } from 'jpeg-js';
import { RAD } from '../src/core/math/vec3.ts';
import { fromMercator, toMercator } from '../src/core/terrain/mercator.ts';
import { utmProjection } from '../src/core/terrain/utm.ts';
import { fetchCached } from './fetch-cached.ts';

async function download(url: string, name: string, init?: RequestInit) {
  const data = await fetchCached(url, `calibration/${name}`, init);
  if (!data) throw new Error(`没有 ${url}`);
  return data;
}

const SITES = [
  { name: '四姑娘山', latitude: 31.05, longitude: 102.9 },
  { name: '秦岭', latitude: 33.9, longitude: 107.8 },
  { name: '敦煌', latitude: 40.0, longitude: 94.6 },
  { name: '华北平原', latitude: 37.4, longitude: 116.0 },
  { name: '采尔马特', latitude: 46.1, longitude: 7.7 },
];
const BANDS = ['B04', 'B03', 'B02'];
const SCENES = 4;
const ZOOM = 9;
const TILE = 256;
/** 最粗的一级 160 米，不超过这么大 */
const HEAD_BYTES = 1_200_000;
const SEARCH = 'https://earth-search.aws.element84.com/v1/search';
const BUCKET = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs';

interface Image {
  westM: number;
  northM: number;
  spacingM: number;
  width: number;
  height: number;
  data: Uint16Array;
}

const TAGS = {
  width: 256,
  height: 257,
  tile: 322,
  offsets: 324,
  lengths: 325,
  scale: 33550,
  tie: 33922,
  bits: 258,
};

/** 读取最粗的一级；各级由粗到细排列，它在文件开头 */
async function readCoarsest(url: string): Promise<Image> {
  const bytes = await download(url, url.split('/').slice(-2).join('_'), {
    headers: { Range: `bytes=0-${HEAD_BYTES - 1}` },
  });
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const view = new DataView(buffer as ArrayBuffer);
  const directories: Map<number, number[]>[] = [];
  for (let at = view.getUint32(4, true); at !== 0; ) {
    const count = view.getUint16(at, true);
    const fields = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      const [type, length] = [view.getUint16(entry + 2, true), view.getUint32(entry + 4, true)];
      const size = { 3: 2, 4: 4, 12: 8 }[type];
      if (!size) continue;
      const start = length * size <= 4 ? entry + 8 : view.getUint32(entry + 8, true);
      fields.set(
        view.getUint16(entry, true),
        Array.from({ length }, (_, k) => {
          const position = start + k * size;
          if (type === 3) return view.getUint16(position, true);
          return type === 4 ? view.getUint32(position, true) : view.getFloat64(position, true);
        }),
      );
    }
    directories.push(fields);
    at = view.getUint32(at + 2 + count * 12, true);
  }
  const [full, last] = [directories[0], directories[directories.length - 1]];
  const get = (fields: Map<number, number[]>, tag: number) => fields.get(tag) ?? [];
  const [width, height, tile] = [TAGS.width, TAGS.height, TAGS.tile].map((t) => get(last, t)[0]);
  const wide = get(last, TAGS.bits)[0] > 8;
  const data = new Uint16Array(width * height);
  const columns = Math.ceil(width / tile);
  const offsets = get(last, TAGS.offsets);
  for (const [index, offset] of offsets.entries()) {
    const length = get(last, TAGS.lengths)[index];
    if (!length) continue;
    if (offset + length > bytes.length) throw new Error(`${url} 的首段不完整`);
    const stream = new Blob([buffer.slice(offset, offset + length) as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    const raw = await new Response(stream).arrayBuffer();
    const pixels = wide ? new Uint16Array(raw) : new Uint8Array(raw);
    for (let i = 0; i < pixels.length; i++) if (i % tile !== 0) pixels[i] += pixels[i - 1];
    const [left, top] = [(index % columns) * tile, Math.floor(index / columns) * tile];
    for (let y = 0; y < Math.min(tile, height - top); y++)
      for (let x = 0; x < Math.min(tile, width - left); x++)
        data[(top + y) * width + left + x] = pixels[y * tile + x];
  }
  const [, , , westM, northM] = get(full, TAGS.tie);
  return {
    westM,
    northM,
    width,
    height,
    data,
    spacingM: (get(full, TAGS.scale)[0] * get(full, TAGS.width)[0]) / width,
  };
}

const sampleAt = (
  { westM, northM, spacingM, width, height, data }: Image,
  east: number,
  north: number,
) => {
  const [x, y] = [Math.floor((east - westM) / spacingM), Math.floor((northM - north) / spacingM)];
  return x >= 0 && y >= 0 && x < width && y < height ? data[y * width + x] : 0;
};

async function findScenes({ name, latitude, longitude }: (typeof SITES)[number]) {
  const degrees = [longitude, latitude];
  const body = {
    collections: ['sentinel-2-l2a'],
    intersects: { type: 'Point', coordinates: degrees },
    datetime: '2020-06-01T00:00:00Z/2020-09-30T00:00:00Z',
    query: { 'eo:cloud_cover': { lt: 30 } },
    sortby: [{ field: 'properties.eo:cloud_cover', direction: 'asc' }],
    limit: 40,
    fields: { include: ['id'], exclude: ['assets', 'links', 'geometry', 'properties'] },
  };
  const reply = await download(SEARCH, `${name}.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const { features } = JSON.parse(new TextDecoder().decode(reply)) as {
    features: { id: string }[];
  };
  // 编号中的 0 为当年处理的版本，反射率没有偏移
  const ids = features.map(({ id }) => id).filter((id) => /_0_L2A$/.test(id));
  const square = ids[0]?.split('_')[1];
  return ids.filter((id) => id.includes(square)).slice(0, SCENES);
}

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const toLinear = (byte: number) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

interface Sample {
  name: string;
  shown: number[];
  reflectance: number[];
  snowy: boolean;
}

async function measure(site: (typeof SITES)[number]): Promise<Sample[]> {
  const ids = await findScenes(site);
  if (ids.length === 0) return [];
  const [, zone, band, square] = /_(\d+)([A-Z])([A-Z]{2})_/.exec(ids[0]) ?? [];
  const scenes = await Promise.all(
    ids.map(async (id) => {
      const [year, month] = [id.split('_')[2].slice(0, 4), Number(id.split('_')[2].slice(4, 6))];
      const folder = `${BUCKET}/${Number(zone)}/${band}/${square}/${year}/${month}/${id}`;
      const [scl, ...bands] = await Promise.all(
        ['SCL', ...BANDS].map((b) => readCoarsest(`${folder}/${b}.tif`)),
      );
      return { scl, bands };
    }),
  );
  const world = 2 ** ZOOM * TILE;
  const [x0, y0] = toMercator(site.latitude * RAD, site.longitude * RAD).map((p) =>
    Math.floor((p * world) / TILE),
  );
  const url = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${ZOOM}/${y0}/${x0}.jpg`;
  const jpeg = decode(await download(url, `eox-${ZOOM}-${y0}-${x0}.jpg`));
  const project = utmProjection(Number(zone), band < 'N');
  const samples: Sample[] = [];
  for (let y = 0; y < TILE; y += 2)
    for (let x = 0; x < TILE; x += 2) {
      const place = fromMercator((x0 * TILE + x + 0.5) / world, (y0 * TILE + y + 0.5) / world);
      const [east, north] = project(...place);
      const clear = scenes.filter(({ scl }) => [4, 5, 11].includes(sampleAt(scl, east, north)));
      if (clear.length < 3) continue;
      const snow = clear.filter(({ scl }) => sampleAt(scl, east, north) === 11).length;
      if (snow > 0 && snow < clear.length) continue;
      const shown = [0, 1, 2].map((c) => jpeg.data[(y * TILE + x) * 4 + c]);
      const reflectance = [0, 1, 2].map(
        (c) => median(clear.map(({ bands }) => sampleAt(bands[c], east, north))) / 10_000,
      );
      samples.push({ name: site.name, shown, reflectance, snowy: snow > 0 });
    }
  return samples;
}

const all = (await Promise.all(SITES.map(measure))).flat();
console.log(`${all.length} 个点`);
for (const [c, color] of ['红', '绿', '蓝'].entries()) {
  console.log(`\n${color}  显示值  线性值  反射率中位数  四分位  点数`);
  for (let low = 0; low < 256; low += 16) {
    const inside = all.filter(({ shown }) => shown[c] >= low && shown[c] < low + 16);
    if (inside.length < 30) continue;
    const values = inside.map(({ reflectance }) => reflectance[c]).toSorted((a, b) => a - b);
    const at = (q: number) => values[Math.floor(q * (values.length - 1))].toFixed(3);
    console.log(
      low + 8,
      toLinear(low + 8).toFixed(4),
      at(0.5),
      `${at(0.25)}–${at(0.75)}`,
      inside.length,
    );
  }
}
for (const { name } of SITES) {
  const own = all.filter((sample) => sample.name === name && !sample.snowy);
  if (own.length === 0) continue;
  const middle = (pick: (s: Sample) => number[]) =>
    [0, 1, 2].map((c) => median(own.map((s) => pick(s)[c])));
  console.log(
    name,
    own.length,
    '显示',
    middle((s) => s.shown),
    '反射率',
    middle((s) => s.reflectance).map((v) => v.toFixed(3)),
  );
}
