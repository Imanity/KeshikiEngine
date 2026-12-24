import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { SnowSurvey } from '../core/terrain/snow-survey.ts';
import { latestFirst, loadedAtMs, stamp } from './place-cache.ts';
import { BUCKET } from './sentinel.ts';

/** 缓存只接受网址作键；内容由多份影像拼成，没有自己的网址，借用影像的存放处 */
const KEY = BUCKET;
/** 整套影像要分几十次下载，慢网络下需要十几秒 */
const PATIENCE_MS = 30_000;
/** 最近一次拼出的积雪图另存一份，只留一个机位的：刷新页面或随后保存时不必重新下载 */
const RECENT = 'hoshizora:recent-snow';
/** 影像几天才有一次，一小时内不会有出入 */
const FRESH_MS = 3_600_000;

/** 最近的积雪图：先由 load 联网拼出，失败时用附近机位留存的。keepIn 为正在保存的机位的缓存。 */
export async function latestSurveys(
  near: Point,
  load: () => Promise<SnowSurvey[]>,
  keepIn?: string,
) {
  const request = () => loadOnce(near, async () => pack(await load()));
  return unpack(await latestFirst(KEY, near, request, keepIn, PATIENCE_MS));
}

const keyAt = ({ latitude, longitude }: Point) =>
  `${KEY}?${new URLSearchParams({ at: `${latitude},${longitude}` })}`;

async function loadOnce(near: Point, load: () => Promise<Response>) {
  const key = keyAt(near);
  // 隐私模式下缓存可能停用，空间也可能不足：都不影响显示
  const cache = 'caches' in globalThis ? await caches.open(RECENT).catch(() => null) : null;
  const recent = await cache?.match(key);
  if (recent && Date.now() - loadedAtMs(recent) < FRESH_MS) return recent;
  const response = await stamp(await load());
  if (cache) await replaceRecent(key, response.clone());
  return response;
}

async function replaceRecent(key: string, response: Response) {
  try {
    await caches.delete(RECENT);
    await (await caches.open(RECENT)).put(key, response);
  } catch (error) {
    console.warn('积雪未能留存', error);
  }
}

/** 换成更完整的积雪图 */
export async function keepRecent(near: Point, surveys: SnowSurvey[]) {
  if ('caches' in globalThis) await replaceRecent(keyAt(near), await stamp(pack(surveys)));
}

/** 合为一份压缩文件：首行为各图的范围与日期，其后为各图的内容 */
function pack(surveys: SnowSurvey[]) {
  const index = JSON.stringify(surveys.map(({ ground: _, ...rest }) => rest));
  const file = new Blob([index, '\n', ...surveys.map(({ ground }) => ground.slice())]);
  return new Response(file.stream().pipeThrough(new CompressionStream('gzip')));
}

async function unpack(response: Response): Promise<SnowSurvey[]> {
  const file = (await response.blob()).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(file).arrayBuffer());
  let at = bytes.indexOf('\n'.charCodeAt(0)) + 1;
  const index: Omit<SnowSurvey, 'ground'>[] = JSON.parse(
    new TextDecoder().decode(bytes.subarray(0, at)),
  );
  return index.map((survey) => {
    const ground = bytes.slice(at, at + survey.size ** 2);
    at += ground.length;
    return { ...survey, ground };
  });
}
