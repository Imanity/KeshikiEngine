import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import { keptFirst } from './place-cache.ts';

/** Overture Maps 每月发布一次的建筑瓦片，全球存为一个 PMTiles 文件，按需读取其中的片段 */
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
/** 只有最细的一级带有高度 */
export const BUILDING_ZOOM = 14;
const TIMEOUT_MS = 20_000;

/** 旧版很快就会删除，因此先查询现有的版本 */
async function findArchive() {
  const response = await fetch(`${BUCKET}/?list-type=2&prefix=tiles/&delimiter=/`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${response.status} 查询建筑数据的版本`);
  const releases = [...(await response.text()).matchAll(/<Prefix>(tiles\/\d[^<]*)<\/Prefix>/g)];
  const latest = releases
    .map(([, prefix]) => prefix)
    .sort()
    .at(-1);
  if (!latest) throw new Error('没有找到建筑数据');
  return new PMTiles(`${BUCKET}/${latest}buildings.pmtiles`);
}

let archive: Promise<PMTiles> | undefined;

/** 没有建筑的地方没有瓦片，为 null */
async function download(x: number, y: number) {
  archive ??= findArchive();
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const tile = await (await archive).getZxy(BUILDING_ZOOM, x, y, signal);
    return tile?.data ?? null;
  } catch (error) {
    // PMTiles 会记住失败的结果，下次须重新打开
    archive = undefined;
    throw error;
  }
}

/** 浏览器不会缓存按片段读取的内容，因此自己记着：附近移动、保存机位时不必重新下载 */
const remembered = new Map<string, Promise<ArrayBuffer | null>>();
/** 约为两个机位所需 */
const REMEMBERED = 120;

function remember(x: number, y: number) {
  const key = `${x}/${y}`;
  const tile = remembered.get(key) ?? download(x, y);
  // 重新放到末尾，先淘汰最久没有用到的
  remembered.delete(key);
  remembered.set(key, tile);
  tile.catch(() => remembered.delete(key));
  if (remembered.size > REMEMBERED) remembered.delete(remembered.keys().next().value ?? key);
  return tile;
}

/** 一块瓦片的原始内容；其中没有建筑时为空 */
export async function loadBuildingTile(x: number, y: number, keepIn?: string) {
  // 以不含版本的地址留存，数据更新后仍找得到
  const key = `${BUCKET}/buildings/${BUILDING_ZOOM}/${x}/${y}`;
  const request = async () => {
    const data = await remember(x, y);
    return data ? new Response(data) : new Response(null, { status: 404 });
  };
  const response = await keptFirst(key, request, keepIn);
  return response.ok ? response.arrayBuffer() : new ArrayBuffer(0);
}

export const parseTile = (data: ArrayBuffer) => new VectorTile(new PbfReader(data)).layers;
