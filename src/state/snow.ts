import { loadSnow, type SnowPeriod, type SnowSource } from '../data/snow.ts';
import {
  isLookSettled,
  isNearby,
  type Place,
  reportDownload,
  type SceneState,
  type SceneStore,
} from './scene.ts';

const DAY_MS = 86_400_000;
/** 场景时间比此刻早或晚不超过这么多天时，都以最近的影像为准 */
const RECENT_DAYS = { before: 5, after: 14 };
/** 时间改变不足这么多天时，不重新查找影像 */
const STEP_DAYS = 5;
/** 往年同期取最近几年 */
const PAST_YEARS = 5;
/** 今年的同一天要过去这么久才算「往年」：前后各取 12 天的影像，拍摄后约一天公布 */
const PUBLISHED_AFTER_DAYS = 14;
/** 拖动时间时不逐帧请求 */
const SETTLE_MS = 600;

const LOADING = { status: 'loading', items: null } as const;

/** 某一场景时间应当依据的影像 */
export function snowPeriodAt(timeMs: number, nowMs: number): SnowPeriod {
  const days = (timeMs - nowMs) / DAY_MS;
  if (days >= -RECENT_DAYS.before && days <= RECENT_DAYS.after) return { kind: 'latest' };
  const step = STEP_DAYS * DAY_MS;
  const dateMs = Math.round(timeMs / step) * step;
  if (days < 0) return { kind: 'until', toMs: dateMs };
  const date = new Date(dateMs);
  const thisYear = new Date(nowMs).getUTCFullYear();
  const datesMs = Array.from({ length: PAST_YEARS + 1 }, (_, i) =>
    Date.UTC(thisYear - i, date.getUTCMonth(), date.getUTCDate()),
  ).filter((sameDayMs) => sameDayMs < nowMs - PUBLISHED_AFTER_DAYS * DAY_MS);
  return { kind: 'past', datesMs: datesMs.slice(0, PAST_YEARS) };
}

/** 站在同一处、望出去的是同一片地形；换影像、种上树都不影响积雪 */
const isSameView = (a: SceneState['terrain'], b: SceneState['terrain']) =>
  a.ground?.levels === b.ground?.levels && a.place === b.place && a.outlook === b.outlook;

/** 积雪已经载入、不需要或无法载入，不必再等 */
export const isSnowSettled = ({ layers, terrain, snow }: SceneState) =>
  !layers.snow || terrain.status === 'unavailable' || snow.status !== 'loading';

/** 打开积雪图层、地形就绪后载入积雪；机位或日期改变时更新。返回停止函数。 */
export function runSnow(scene: SceneStore) {
  let controller = new AbortController();
  let settling = 0;
  /** 已经请求过的地形与时段 */
  let requested: { terrain: SceneState['terrain']; period: string } | null = null;
  /** 现有积雪所属的机位与时段 */
  let shown: { place: Place; period: string } | null = null;

  const stop = () => {
    controller.abort();
    window.clearTimeout(settling);
    reportDownload(scene, 'snow', null);
  };

  const load = async (state: SceneState, period: SnowPeriod, former?: SnowSource) => {
    controller = new AbortController();
    const { signal } = controller;
    const {
      place,
      terrain: { skyline, ground },
    } = state;
    if (!skyline || !ground) return;
    const onProgress = (fraction: number) => reportDownload(scene, 'snow', fraction);
    onProgress(0);
    try {
      const { latitude, longitude } = place;
      const request = { latitude, longitude, skyline, levels: ground.levels, period, former };
      const items = await loadSnow(request, signal, {
        onDraft: (draft) => scene.setState({ snow: { status: 'loading', items: draft } }),
        onProgress,
      });
      if (signal.aborted) return;
      shown = { place, period: JSON.stringify(period) };
      scene.setState({ snow: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('积雪未能载入', error);
      scene.setState({ snow: { status: 'unavailable', items: null } });
    }
    if (!signal.aborted) reportDownload(scene, 'snow', null);
  };

  const refresh = () => {
    const state = scene.getState();
    // 积雪依附于地形，退回平地后不能再参与测光
    if (state.terrain.status === 'unavailable' && state.snow.items)
      scene.setState({ snow: LOADING });
    if (!state.layers.snow || state.terrain.status !== 'ready' || !isLookSettled(state)) return;
    const period = snowPeriodAt(state.timeMs, Date.now());
    const key = JSON.stringify(period);
    if (requested?.period === key && isSameView(requested.terrain, state.terrain)) return;
    const dragging = requested && requested.period !== key;
    requested = { terrain: state.terrain, period: key };
    stop();
    // 换日期或在附近移动时先留着原来的积雪，新的载入后再换
    scene.setState(({ snow }) => ({ snow: { ...snow, status: 'loading' } }));
    const reusable = shown?.period === key && isNearby(shown.place, state.place);
    const former = reusable ? state.snow.items?.source : undefined;
    settling = window.setTimeout(() => load(state, period, former), dragging ? SETTLE_MS : 0);
  };

  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home !== previous.home) {
      stop();
      const { items } = state.snow;
      scene.setState({
        snow: isNearby(state.home, previous.home) ? { status: 'loading', items } : LOADING,
      });
    }
    if (
      state.terrain !== previous.terrain ||
      state.timeMs !== previous.timeMs ||
      state.layers.snow !== previous.layers.snow
    )
      refresh();
  });
  const retry = () => {
    if (scene.getState().snow.status !== 'unavailable') return;
    requested = null;
    refresh();
  };
  window.addEventListener('online', retry);
  refresh();
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    stop();
  };
}
