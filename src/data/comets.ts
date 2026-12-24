import { type Comet, parseComets } from '../core/astro/comet.ts';

/** 每天更新；允许跨域访问 */
const URL = 'https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt';
const TIMEOUT_MS = 20_000;
const CACHE = 'comets';

/** 当前的彗星轨道根数。离线或服务故障时使用上次下载的内容。 */
export async function loadComets(): Promise<Comet[]> {
  const cache = await caches.open(CACHE).catch(() => null); // 隐私模式可能禁用缓存
  try {
    const response = await fetch(URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`彗星根数加载失败：${response.status}`);
    const comets = parseComets(await response.clone().text());
    if (comets.length === 0) throw new Error('彗星根数的格式无法识别');
    await cache?.put(URL, response);
    return comets;
  } catch (error) {
    const saved = await cache?.match(URL);
    if (!saved) throw error;
    console.warn('彗星根数未能更新，使用上次下载的内容', error);
    return parseComets(await saved.text());
  }
}
