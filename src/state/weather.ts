import { memoizeLast } from '../core/memoize.ts';
import { clearChance } from '../core/weather/climate.ts';
import { type Forecast, isForecast, weatherAt } from '../core/weather/forecast.ts';
import {
  freshSnowDepths,
  wetnessAfterHour,
  wetnessAt,
  withSnowfall,
} from '../core/weather/ground-history.ts';
import { loadForecast, loadPastCover } from '../data/weather.ts';
import { isNearby, type SceneState, type SceneStore } from './scene.ts';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** 预报每隔几小时更新，页面开着时定期重新载入 */
const REFRESH_MS = HOUR_MS;
const dayOf = (timeMs: number) => Math.floor(timeMs / DAY_MS);
/** 往年的取样：最近十年，日期前后各十天 */
export const CLIMATE = { years: 10, days: 10 };
/** 拖动时间时不逐帧请求 */
const SETTLE_MS = 600;

const LOADING = { status: 'loading', items: null } as const;

type GroundWeather = Pick<SceneState, 'layers' | 'forecast' | 'manualWeather' | 'snow' | 'timeMs'>;

const interpolate = memoizeLast((forecast: Forecast, timeMs: number) =>
  weatherAt(forecast, timeMs),
);

/** 此刻的天气，手动设置的优先；预报未载入，或时间超出预报范围时为 null。 */
export const weatherOf = ({
  forecast,
  manualWeather,
  timeMs,
}: Pick<SceneState, 'forecast' | 'manualWeather' | 'timeMs'>) =>
  manualWeather ?? (forecast.items && interpolate(forecast.items, timeMs));

/**
 * 潮湿的地面所占的比例，0–1；不显示天气，或超出预报范围时为 0。
 * 手动设置天气时，视作这样的雨已下了一小时。
 */
export function wetnessOf({ layers, forecast, manualWeather, timeMs }: GroundWeather) {
  const { items } = forecast;
  if (layers.weather && manualWeather) return wetnessAfterHour(manualWeather.rainMmH ?? 0);
  if (!layers.weather || !items?.ground || !isForecast(items, timeMs)) return 0;
  return wetnessAt(items.ground, timeMs);
}

const accumulate = memoizeLast(freshSnowDepths);
const addSnowfall = memoizeLast(withSnowfall);

/**
 * 卫星影像拍摄之后的新雪在各海拔的厚度，cm，见 FRESH_SNOW；没有时为 null。
 * 画的是往年同期的积雪时，今年的降雪与它无关。手动设置的雪另加一小时的量。
 */
export function freshSnowOf({ layers, forecast, manualWeather, snow, timeMs }: GroundWeather) {
  if (!layers.weather || !layers.snow || !snow.items) return null;
  const { source, toMs } = snow.items;
  const { items } = forecast;
  const fallen =
    !source.past && items?.ground && isForecast(items, timeMs)
      ? accumulate(items.ground, toMs, timeMs)
      : null;
  return manualWeather?.snowCmH ? addSnowfall(fallen, manualWeather.snowCmH) : fallen;
}

/** 预报久未更新，多半是没有网络；其间已有数次重试 */
export const isStale = ({ loadedAtMs }: Forecast) => Date.now() - loadedAtMs > 2 * REFRESH_MS;

/** 需要历史数据：时间不在预报范围内，或没有预报 */
export const isBeyondForecast = ({
  forecast: { status, items },
  timeMs,
}: Pick<SceneState, 'forecast' | 'timeMs'>) =>
  status !== 'loading' && !(items && isForecast(items, timeMs));

/** 往年此刻晴朗的比例 */
export const clearChanceOf = ({ climate, timeMs }: Pick<SceneState, 'climate' | 'timeMs'>) =>
  climate.items && clearChance(climate.items, new Date(timeMs).getUTCHours());

/** 往年同一天的时间；取最近几个已经过完的年份 */
function pastYears(timeMs: number) {
  const time = new Date(timeMs);
  const latest = new Date().getUTCFullYear() - 1;
  return Array.from({ length: CLIMATE.years }, (_, i) =>
    Date.UTC(latest - i, time.getUTCMonth(), time.getUTCDate()),
  );
}

/** 打开天气图层时载入预报；时间超出预报范围时改为载入往年的云量。返回停止函数。 */
export function runWeather(scene: SceneStore) {
  let forecastRequest = new AbortController();
  let climateRequest = new AbortController();
  let requested = false;
  let settling = 0;

  const refreshForecast = async () => {
    forecastRequest.abort();
    forecastRequest = new AbortController();
    const { signal } = forecastRequest;
    requested = true;
    try {
      const items = await loadForecast(scene.getState().home, signal);
      if (!signal.aborted) scene.setState({ forecast: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('天气预报未能载入', error);
      // 已有的预报仍可使用
      if (!scene.getState().forecast.items)
        scene.setState({ forecast: { status: 'unavailable', items: null } });
    }
  };

  const loadClimate = async () => {
    climateRequest.abort();
    climateRequest = new AbortController();
    const { signal } = climateRequest;
    const state = scene.getState();
    const { layers, climate } = state;
    if (!layers.weather || climate.status === 'ready' || !isBeyondForecast(state)) return;
    try {
      const { home, timeMs } = state;
      const items = await loadPastCover(home, pastYears(timeMs), CLIMATE.days, signal);
      if (!signal.aborted) scene.setState({ climate: { status: 'ready', items } });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('历史云量未能载入', error);
      scene.setState({ climate: { status: 'unavailable', items: null } });
    }
  };

  const unsubscribe = scene.subscribe((state, previous) => {
    const newPlace = state.home !== previous.home;
    const newDay = dayOf(state.timeMs) !== dayOf(previous.timeMs);
    // 不论图层是否打开，过时的内容都要清除，进行中的请求也不再有用
    // 预报的网格约 10 km，在附近移动时先用原来的
    const elsewhere = newPlace && !isNearby(state.home, previous.home);
    if (newPlace) {
      forecastRequest.abort();
      requested = false;
      const { items } = state.forecast;
      scene.setState({ forecast: elsewhere ? LOADING : { status: 'loading', items } });
    }
    if (elsewhere || newDay) {
      climateRequest.abort();
      if (state.climate.status !== 'loading') scene.setState({ climate: LOADING });
    }
    if (!state.layers.weather) return;
    const opened = !previous.layers.weather;
    if (!requested || (opened && state.forecast.status === 'unavailable')) void refreshForecast();
    if (isBeyondForecast(state) && (opened || newDay || !isBeyondForecast(previous))) {
      window.clearTimeout(settling);
      settling = window.setTimeout(loadClimate, SETTLE_MS);
    }
  });
  const refreshStale = () => {
    const { layers, forecast } = scene.getState();
    const loadedAtMs = forecast.items?.loadedAtMs ?? 0;
    if (layers.weather && Date.now() - loadedAtMs > REFRESH_MS) void refreshForecast();
  };
  const timer = window.setInterval(refreshStale, REFRESH_MS / 4);
  window.addEventListener('online', refreshStale);
  return () => {
    unsubscribe();
    window.clearInterval(timer);
    window.removeEventListener('online', refreshStale);
    window.clearTimeout(settling);
    forecastRequest.abort();
    climateRequest.abort();
  };
}
