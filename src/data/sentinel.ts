/** Sentinel-2 L2A 的公开存档：Element 84 的 Earth Search 目录，与 AWS 上的 sentinel-cogs 存储桶。 */
const SEARCH = 'https://earth-search.aws.element84.com/v1/search';
/** 影像的存放处 */
export const BUCKET = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs';
const TIMEOUT_MS = 20_000;
/** 云更多的影像能看清的地面少，不值得下载；检验见 docs/rendering.md */
const MAX_CLOUD_PERCENT = 50;
/** 单次查询的上限，远多于一个机位一个半月内的影像数 */
const LIMIT = 500;

/** 度：西、南、东、北 */
export type Box = [west: number, south: number, east: number, north: number];

export interface Scene {
  /** 地物分类图的地址 */
  url: string;
  /** 真彩图的地址，8 位，显示值 0–1 对应反射率 0–0.355 */
  colorUrl: string;
  /** 拍摄日期，UTC 零点 */
  dayMs: number;
  bbox: Box;
  /** 整景中云的比例，% */
  cloudPercent: number;
  /** UTM 带 */
  zone: number;
  south: boolean;
}

interface SearchReply {
  features: { id: string; bbox: Box; properties?: { 'eo:cloud_cover': number } }[];
}

/** 编号形如 S2C_48RTV_20261219_0_L2A：卫星、UTM 方格、日期、序号与处理级别 */
export function parseScene({
  id,
  bbox,
  properties,
}: SearchReply['features'][number]): Scene | null {
  const parts = /^S2[A-Z]_(\d{1,2})([A-Z])([A-Z]{2})_(\d{4})(\d{2})(\d{2})_\d+_L2A$/.exec(id);
  if (!parts) return null;
  const [, zone, band, square, year, month, day] = parts;
  const folder = `${BUCKET}/${Number(zone)}/${band}/${square}/${year}/${Number(month)}/${id}`;
  return {
    url: `${folder}/SCL.tif`,
    colorUrl: `${folder}/TCI.tif`,
    dayMs: Date.UTC(Number(year), Number(month) - 1, Number(day)),
    bbox,
    cloudPercent: properties?.['eo:cloud_cover'] ?? 0,
    zone: Number(zone),
    south: band < 'N',
  };
}

/** 一段时间内拍到 box 的影像，由新到旧。 */
export async function findScenes(box: Box, fromMs: number, toMs: number): Promise<Scene[]> {
  const response = await fetch(SEARCH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collections: ['sentinel-2-l2a'],
      bbox: box,
      datetime: [fromMs, toMs].map((t) => new Date(t).toISOString()).join('/'),
      query: { 'eo:cloud_cover': { lt: MAX_CLOUD_PERCENT } },
      limit: LIMIT,
      // 只要编号与范围，答复由数百 KB 减到几 KB
      fields: {
        include: ['id', 'bbox', 'properties.eo:cloud_cover'],
        exclude: ['assets', 'links', 'geometry'],
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`卫星影像目录查询失败：${response.status}`);
  const { features } = (await response.json()) as SearchReply;
  return features
    .map(parseScene)
    .filter((scene) => scene !== null)
    .sort((a, b) => b.dayMs - a.dayMs);
}
