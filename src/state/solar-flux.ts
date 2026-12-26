import { solarFluxAt } from '../core/photometry/solar-flux.ts';
import { loadSolarFlux } from '../data/solar-flux.ts';
import type { SceneState, SceneStore } from './scene.ts';

/** 此刻的太阳射电流量，决定气辉的亮度；未载入或超出数据的范围时为 null */
export const solarFluxOf = ({ solarFlux, timeMs }: Pick<SceneState, 'solarFlux' | 'timeMs'>) =>
  solarFluxAt(solarFlux.items, timeMs);

/** 载入太阳活动的数据；每月才更新一次，页面开着时不再重新载入。返回停止函数。 */
export function runSolarFlux(scene: SceneStore) {
  const controller = new AbortController();
  const { signal } = controller;
  const load = async () => {
    try {
      const items = await loadSolarFlux(signal);
      if (!signal.aborted) scene.setState({ solarFlux: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('太阳活动数据未能载入，气辉按活动低年计', error);
      scene.setState({ solarFlux: { status: 'unavailable', items: [] } });
    }
  };
  const retry = () => {
    if (scene.getState().solarFlux.status === 'unavailable') void load();
  };
  void load();
  window.addEventListener('online', retry);
  return () => {
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
