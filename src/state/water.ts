import { distanceBetween } from '../core/terrain/geodesy.ts';
import { loadTide } from '../data/tide.ts';
import { loadWater, type Water } from '../data/water.ts';
import { isNearby, type Place, reportDownload, type SceneState, type SceneStore } from './scene.ts';
import { weatherOf } from './weather.ts';

const LOADING = { status: 'loading', items: null } as const;
const NONE = { status: 'ready', items: null } as const;
const UNAVAILABLE = { status: 'unavailable', items: null } as const;

/** 离海不超过这么远时才给出潮位；更远处看海，水面升降几米已无从分辨 */
const NEAR_SEA_M = 30_000;
/** 没有预报也没有指定时假定的风 */
const ASSUMED_WIND = { speed: 2, toward: Math.PI / 2 };

export interface Wind {
  speed: number;
  /** 吹向的方位角 */
  toward: number;
  source: 'manual' | 'forecast' | 'assumed';
}

/** 预报的风取整到这么细：它本不精确，且若随时间连续变化，波浪会不停地漂移 */
const WIND_STEP = { speed: 0.5, toward: Math.PI / 18 };
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** 吹过水面的风：手动指定的优先，其次为预报 */
export function windOf(
  state: Pick<SceneState, 'layers' | 'forecast' | 'manualWeather' | 'timeMs' | 'windMps'>,
): Wind {
  const wind = state.layers.weather ? weatherOf(state)?.wind : null;
  const known = wind && {
    speed: roundTo(Math.hypot(...wind), WIND_STEP.speed),
    toward: roundTo(Math.atan2(...wind), WIND_STEP.toward),
  };
  const { speed, toward } = known ?? ASSUMED_WIND;
  if (state.windMps !== null) return { speed: state.windMps, toward, source: 'manual' };
  return { speed, toward, source: known ? 'forecast' : 'assumed' };
}

/** 近得能看出潮汐的海面；没有时为 null */
export const nearbySea = ({ sea }: Water, place: Place) =>
  sea && distanceBetween(sea, place) < NEAR_SEA_M ? sea : null;

/** 由 home 载入四周的水面与潮汐，返回停止函数。 */
export function runWater(scene: SceneStore) {
  let controller = new AbortController();
  /** 现有潮汐所属的机位 */
  let tidePlace: Place | null = null;

  const loadTideAt = async (place: Place, water: Water, signal: AbortSignal) => {
    const sea = nearbySea(water, place);
    if (!sea) {
      scene.setState({ tide: NONE });
      return;
    }
    // 潮汐在十公里内相差不大
    if (tidePlace && isNearby(place, tidePlace)) return;
    try {
      const items = await loadTide(place, sea, signal);
      if (signal.aborted) return;
      tidePlace = place;
      scene.setState({ tide: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('潮汐未能载入，海面按平均高度显示', error);
      scene.setState({ tide: UNAVAILABLE });
    }
  };

  const load = async (place: Place) => {
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const report = (fraction: number) => reportDownload(scene, 'water', fraction);
    report(0);
    try {
      const items = await loadWater({ ...place, marginM: 0 }, signal, report);
      if (signal.aborted) return;
      scene.setState({ water: { status: 'ready', items } });
      void loadTideAt(place, items, signal);
    } catch (error) {
      if (signal.aborted) return;
      console.warn('水面未能载入', error);
      scene.setState({ water: UNAVAILABLE, tide: UNAVAILABLE });
    }
    if (!signal.aborted) reportDownload(scene, 'water', null);
  };

  void load(scene.getState().home);
  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home === previous.home) return;
    if (isNearby(state.home, previous.home))
      scene.setState(({ water }) => ({ water: { ...water, status: 'loading' } }));
    else {
      tidePlace = null;
      scene.setState({ water: LOADING, tide: LOADING, windMps: null });
    }
    void load(state.home);
  });
  const retry = () => {
    const { home, water, tide } = scene.getState();
    if (water.status === 'unavailable' || tide.status === 'unavailable') void load(home);
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
