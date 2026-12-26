import { type KpSpan, kpAt } from '../core/aurora/kp.ts';
import { loadKpForecast } from '../data/aurora.ts';
import type { SceneState, SceneStore } from './scene.ts';

/** 预报每三小时一段，随实测更新 */
const REFRESH_MS = 3_600_000;

/** 画面所用的地磁活动；手动指定时没有 span。不显示极光，或超出预报的范围时为 null */
export function kpOf({
  layers,
  kp,
  kpForecast,
  timeMs,
}: Pick<SceneState, 'layers' | 'kp' | 'kpForecast' | 'timeMs'>): {
  kp: number;
  span: KpSpan | null;
} | null {
  if (!layers.aurora) return null;
  if (kp !== null) return { kp, span: null };
  const span = kpAt(kpForecast.items, timeMs);
  return span && { kp: span.kp, span };
}

/** 打开极光图层时载入地磁活动的预报，并定期更新。返回停止函数。 */
export function runAurora(scene: SceneStore) {
  let request = new AbortController();
  let loadedAtMs = 0;

  const refresh = async () => {
    request.abort();
    request = new AbortController();
    const { signal } = request;
    try {
      const items = await loadKpForecast(signal);
      if (signal.aborted) return;
      loadedAtMs = Date.now();
      scene.setState({ kpForecast: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('地磁活动预报未能载入', error);
      // 已有的预报仍可使用
      if (scene.getState().kpForecast.items.length === 0)
        scene.setState({ kpForecast: { status: 'unavailable', items: [] } });
    }
  };
  const refreshStale = () => {
    if (scene.getState().layers.aurora && Date.now() - loadedAtMs > REFRESH_MS) void refresh();
  };

  refreshStale();
  const unsubscribe = scene.subscribe(({ layers }, previous) => {
    if (layers.aurora && !previous.layers.aurora) refreshStale();
  });
  const timer = window.setInterval(refreshStale, REFRESH_MS / 4);
  window.addEventListener('online', refreshStale);
  return () => {
    unsubscribe();
    window.clearInterval(timer);
    window.removeEventListener('online', refreshStale);
    request.abort();
  };
}
