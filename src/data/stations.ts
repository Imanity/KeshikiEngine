import { parseStations, type Station } from '../core/astro/station.ts';

/** 每两小时更新；允许跨域访问 */
const URL = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json';
const TIMEOUT_MS = 20_000;
const CACHE = 'stations';
/** 网站要求两次更新之间不重复下载，否则拒绝访问 */
const REFRESH_MS = 2 * 3_600_000;
/** 跨域时读不到服务器的 Date，因此自行记下下载的时间 */
const FETCHED = 'X-Fetched-At';

const ageOf = (saved: Response) => Date.now() - Number(saved.headers.get(FETCHED));

/** 空间站此刻的轨道。离线或服务故障时使用上次下载的内容，过期的不会画出来。 */
export async function loadStations(): Promise<Station[]> {
  const cache = await caches.open(CACHE).catch(() => null); // 隐私模式可能禁用缓存
  const saved = await cache?.match(URL);
  if (saved && ageOf(saved) < REFRESH_MS) return parseStations(await saved.text());
  try {
    const response = await fetch(URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`空间站根数加载失败：${response.status}`);
    const text = await response.text();
    const stations = parseStations(text);
    if (stations.length === 0) throw new Error('空间站根数的格式无法识别');
    await cache?.put(URL, new Response(text, { headers: { [FETCHED]: `${Date.now()}` } }));
    return stations;
  } catch (error) {
    if (!saved) throw error;
    console.warn('空间站根数未能更新，使用上次下载的内容', error);
    return parseStations(await saved.text());
  }
}
