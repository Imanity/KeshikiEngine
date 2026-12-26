import { distanceBetween } from '../core/terrain/geodesy.ts';
import type { Skyline } from '../core/terrain/skyline.ts';
import { DAY_MS } from '../core/terrain/snow-change.ts';
import { loadSeason } from '../data/season.ts';
import { isLookSettled, isNearby, type Place, reportDownload, type SceneStore } from './scene.ts';

/** 颜色随日期渐变，每这么多天换一次 */
const STEP_DAYS = 5;
/** 比此刻晚不超过这么多天时，以最近的影像为准 */
const AHEAD_DAYS = 14;
/** 颜色图比看得见的范围大一圈，在这个距离内移动不必重做，米 */
const REUSED_M = 1_500;
/** 拖动时间时不逐帧请求 */
const SETTLE_MS = 600;

/** 某一场景时间应当取哪天前后的颜色；还没有影像的日期取最近一年的同一天，并注明 isPast */
export function seasonDateAt(timeMs: number, nowMs: number) {
  const step = STEP_DAYS * DAY_MS;
  const dateMs = Math.round(timeMs / step) * step;
  if (timeMs <= nowMs + AHEAD_DAYS * DAY_MS) return { dateMs, isPast: false };
  const [date, now] = [new Date(dateMs), new Date(nowMs)];
  const inYear = (year: number) => Date.UTC(year, date.getUTCMonth(), date.getUTCDate());
  const year = now.getUTCFullYear();
  return { dateMs: inYear(year) > nowMs ? inYear(year - 1) : inYear(year), isPast: true };
}

/** 地形就绪后载入当季的地表颜色；机位或日期改变时更新。返回停止函数。 */
export function runSeason(scene: SceneStore) {
  let controller = new AbortController();
  let settling = 0;
  /** 正在载入或已经画出的颜色属于哪里、哪天 */
  let made: { place: Place; dateMs: number } | null = null;

  const stop = () => {
    controller.abort();
    window.clearTimeout(settling);
    reportDownload(scene, 'season', null);
  };

  const load = async (skyline: Skyline, place: Place, dateMs: number) => {
    controller = new AbortController();
    const { signal } = controller;
    const report = (fraction: number) => reportDownload(scene, 'season', fraction);
    report(0);
    try {
      const { latitude, longitude } = place;
      const items = await loadSeason({ latitude, longitude, skyline, dateMs }, signal, report);
      if (!signal.aborted) scene.setState({ season: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('当季的地表颜色未能载入', error);
      scene.setState({ season: { status: 'unavailable', items: null } });
    }
    if (!signal.aborted) reportDownload(scene, 'season', null);
  };

  const refresh = () => {
    const state = scene.getState();
    const { place, terrain, layers } = state;
    const { skyline } = terrain;
    if (!layers.ground || terrain.status !== 'ready' || !skyline || !isLookSettled(state)) return;
    const { dateMs } = seasonDateAt(state.timeMs, Date.now());
    const isClose = made !== null && distanceBetween(made.place, place) < REUSED_M;
    if (isClose && made?.dateMs === dateMs) return;
    made = { place, dateMs };
    stop();
    scene.setState(({ season }) => ({ season: { ...season, status: 'loading' } }));
    // 只换日期时多半正在拖动时间
    settling = window.setTimeout(() => load(skyline, place, dateMs), isClose ? SETTLE_MS : 0);
  };

  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home !== previous.home && !isNearby(state.home, previous.home)) {
      stop();
      made = null;
      scene.setState({ season: { status: 'loading', items: null } });
    }
    if (
      state.terrain !== previous.terrain ||
      state.timeMs !== previous.timeMs ||
      state.layers.ground !== previous.layers.ground
    )
      refresh();
  });
  const retry = () => {
    if (scene.getState().season.status !== 'unavailable') return;
    made = null;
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
