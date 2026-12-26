import { parseSolarFlux, type SolarFlux } from '../core/photometry/solar-flux.ts';
import { latestFirst } from './place-cache.ts';

const BASE = 'https://services.swpc.noaa.gov/json/solar-cycle';
const TIMEOUT_MS = 20_000;

async function request(name: string, signal: AbortSignal, keepIn?: string) {
  const url = `${BASE}/${name}.json`;
  const download = async () => {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!response.ok) throw new Error(`太阳活动数据加载失败：${response.status}`);
    return response;
  };
  return (await latestFirst(url, null, download, keepIn)).json();
}

/** 2004 年 10 月至今实测的、此后几年预测的太阳射电流量，逐月 */
export async function loadSolarFlux(signal: AbortSignal, keepIn?: string): Promise<SolarFlux> {
  const [observed, predicted] = await Promise.all([
    request('observed-solar-cycle-indices', signal, keepIn),
    request('predicted-solar-cycle', signal, keepIn),
  ]);
  return parseSolarFlux(observed, predicted);
}
