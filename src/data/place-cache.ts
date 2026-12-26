import { RAD } from '../core/math/vec3.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { distanceBetween } from '../core/terrain/geodesy.ts';
import { createQueue } from './queue.ts';

/** 每个保存的机位占一份缓存，名称为前缀、坐标与保存时间；同源的其他网站也看得到，故加前缀 */
const PREFIX = 'hoshizora:place:';
const LOADED_AT = 'x-loaded-at';
/** 保存时四周多留的宽度：现场定位的坐标总与事先选的有些出入 */
export const KEPT_MARGIN_M = 2_000;
/** 在这个距离内可以借用已保存机位的天气；预报的网格约 10 km */
const NEARBY_M = 5_000;
/** 已有留存的内容时，不为更新等太久：野外常有「有信号但不通」的情况。分多次下载的内容可以另定 */
const PATIENCE_MS = 5_000;
/** 保存通常几秒到一两分钟，这么久还没有完成便是中断了 */
const ABANDONED_MS = 600_000;

/** 一个机位有近百块瓦片：同时下载会在慢网络下互相拖到超时 */
const enqueue = createQueue(12);

const prefixOf = ({ latitude, longitude }: Point) =>
  `${PREFIX}${(latitude / RAD).toFixed(4)},${(longitude / RAD).toFixed(4)}:`;

async function placeCaches(prefix = PREFIX) {
  const names = 'caches' in globalThis ? await caches.keys() : [];
  return names.filter((name) => name.startsWith(prefix));
}

/** 缓存所属的机位与 point 的距离，米 */
function distanceTo(point: Point, name: string) {
  const [latitude, longitude] = name
    .slice(PREFIX.length)
    .split(/[,:]/)
    .map((n) => Number(n) * RAD);
  return distanceBetween(point, { latitude, longitude });
}

/** 留存的内容，最近保存的优先；给出 near 时只在附近的机位中寻找 */
async function findKept(key: string, near: Point | null = null) {
  const names = (await placeCaches()).reverse();
  for (const name of near ? names.filter((n) => distanceTo(near, n) < NEARBY_M) : names) {
    const response = await (await caches.open(name)).match(key);
    if (response) return { name, response };
  }
  return null;
}

/** 记下载入时间，以便判断内容有多旧 */
export async function stamp(response: Response) {
  const headers = { [LOADED_AT]: String(Date.now()) };
  return new Response(await response.blob(), { status: response.status, headers });
}

export const loadedAtMs = (response: Response) => Number(response.headers.get(LOADED_AT));

/** 存入给定的缓存 */
export async function keep(name: string, key: string, response: Response) {
  await (await caches.open(name)).put(key, response.clone());
}

/** 只取留存的内容，不联网；没有时为 null */
export const keptOnly = async (key: string) => (await findKept(key))?.response ?? null;

/** 不随时间变化的内容：先用留存的，没有才联网。keepIn 为正在保存的机位的缓存 */
export async function keptFirst(key: string, request: () => Promise<Response>, keepIn?: string) {
  const kept = await findKept(key);
  const response = kept?.response ?? (await enqueue(async () => stamp(await request())));
  if (keepIn) await keep(keepIn, key, response);
  return response;
}

/**
 * 随时间变化的内容：先联网并更新留存的，失败才用附近机位留存的。
 * key 不含坐标；near 为 null 时内容与地点无关，任何机位留存的都可以用。
 * 正在保存时必须是最新的，因此失败即报错。
 */
export async function latestFirst(
  key: string,
  near: Point | null,
  request: () => Promise<Response>,
  keepIn?: string,
  patienceMs = PATIENCE_MS,
) {
  const kept = await findKept(key, near);
  if (keepIn || !kept) {
    const response = await stamp(await request());
    if (keepIn) await keep(keepIn, key, response);
    return response;
  }
  try {
    const expired = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('等待超时')), patienceMs);
    });
    const response = await stamp(await Promise.race([request(), expired]));
    await keep(kept.name, key, response);
    return response;
  } catch (error) {
    console.warn('未能更新，使用留存的内容', error);
    return kept.response;
  }
}

/**
 * 保存一个机位：load 把各项内容留存到给定的缓存中，返回保存的时间。
 * 全部成功才取代旧的，失败则不留痕迹。
 */
export async function keepPlace(point: Point, load: (keepIn: string) => Promise<void>) {
  const former = await placeCaches(prefixOf(point));
  const savedAtMs = Date.now();
  const name = prefixOf(point) + savedAtMs;
  try {
    await load(name);
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
  await Promise.all(former.map((old) => caches.delete(old)));
  return savedAtMs;
}

export async function forgetPlace(point: Point) {
  await Promise.all((await placeCaches(prefixOf(point))).map((name) => caches.delete(name)));
}

/** 清理保存到一半就关掉页面留下的内容；刚开始的可能正在另一个标签页中保存，不动 */
export async function forgetUnfinished(saved: (Point & { savedAtMs: number })[]) {
  const finished = new Set(saved.map((place) => prefixOf(place) + place.savedAtMs));
  const abandoned = (await placeCaches()).filter(
    (name) => !finished.has(name) && Date.now() - Number(name.split(':').at(-1)) > ABANDONED_MS,
  );
  await Promise.all(abandoned.map((name) => caches.delete(name)));
}
