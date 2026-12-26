import { type KpSpan, parseKpForecast, parseKpOutlook } from '../core/aurora/kp.ts';

const FORECAST = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
const OUTLOOK = 'https://services.swpc.noaa.gov/text/27-day-outlook.txt';
const TIMEOUT_MS = 20_000;

async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`地磁活动预报加载失败：${response.status}`);
  return response;
}

/** 过去约七天至未来约三天逐三小时的 Kp，其后是 27 天展望；展望不可用时仍返回其余部分。 */
export async function loadKpForecast(signal: AbortSignal): Promise<KpSpan[]> {
  const [forecast, outlook] = await Promise.all([
    request(FORECAST, signal).then(async (response) => parseKpForecast(await response.json())),
    request(OUTLOOK, signal)
      .then(async (response) => parseKpOutlook(await response.text()))
      .catch((error: unknown) => {
        if (!signal.aborted) console.warn('地磁活动的 27 天展望未能载入', error);
        return [];
      }),
  ]);
  return [...forecast, ...outlook];
}
