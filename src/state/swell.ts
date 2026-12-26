import { type Swell, swellAt } from '../core/water/swell.ts';
import { loadSwell } from '../data/swell.ts';
import { isNearby, type SceneState, type SceneStore } from './scene.ts';
import { nearbySea } from './water.ts';

const LOADING = { status: 'loading', items: null } as const;

/** 此刻的涌浪；不显示天气，离海很远，或超出预报范围时为 null */
export const swellOf = ({
  layers,
  swell,
  timeMs,
}: Pick<SceneState, 'layers' | 'swell' | 'timeMs'>): Swell | null =>
  layers.weather && swell.items ? swellAt(swell.items, timeMs) : null;

/** 天气预报就绪或更新后，若离海不远，一并载入涌浪。返回停止函数。 */
export function runSwell(scene: SceneStore) {
  let controller = new AbortController();

  const load = async () => {
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const { home, water } = scene.getState();
    const sea = water.items && nearbySea(water.items, home);
    try {
      const items = sea && (await loadSwell(home, sea, signal));
      if (!signal.aborted) scene.setState({ swell: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('涌浪未能载入，海面只有当地的风浪', error);
      // 已有的预报仍可使用
      if (!scene.getState().swell.items)
        scene.setState({ swell: { status: 'unavailable', items: null } });
    }
  };

  const isReady = ({ water, forecast }: SceneState) =>
    water.status === 'ready' && forecast.status === 'ready';

  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home !== previous.home) {
      controller.abort();
      if (!isNearby(state.home, previous.home)) scene.setState({ swell: LOADING });
      return;
    }
    if (state.water === previous.water && state.forecast === previous.forecast) return;
    if (isReady(state)) void load();
  });
  const retry = () => {
    const state = scene.getState();
    if (state.swell.status === 'unavailable' && isReady(state)) void load();
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
