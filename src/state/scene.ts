import type { CatalogObject } from '../core/astro/catalog.ts';
import type { Comet } from '../core/astro/comet.ts';
import { celestialToHorizontal } from '../core/astro/ephemeris.ts';
import { type Site, toHorizontal } from '../core/astro/horizontal.ts';
import type { Language } from '../core/astro/language.ts';
import { airDensityAt, applyRefraction } from '../core/astro/refraction.ts';
import type { SkyObject } from '../core/astro/sky-object.ts';
import type { Station } from '../core/astro/station.ts';
import type { KpSpan } from '../core/aurora/kp.ts';
import type { Forest } from '../core/forest/forest.ts';
import type { Box } from '../core/layout/labels.ts';
import { rotate } from '../core/math/mat3.ts';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import type { CameraSettings } from '../core/photometry/exposure.ts';
import type { CameraBody } from '../core/photometry/h-alpha.ts';
import type { Atlas } from '../core/photometry/pollution-atlas.ts';
import type { SolarFlux } from '../core/photometry/solar-flux.ts';
import type { Terrain } from '../core/terrain/elevation-map.ts';
import { distanceBetween } from '../core/terrain/geodesy.ts';
import type { GroundLevel } from '../core/terrain/ground-levels.ts';
import { type Outlook, type Skyline, STANDING } from '../core/terrain/skyline.ts';
import type { SwellForecast } from '../core/water/swell.ts';
import type { Tide } from '../core/water/tide.ts';
import type { PastCover } from '../core/weather/climate.ts';
import type { Forecast, Weather } from '../core/weather/forecast.ts';
import type { Buildings } from '../data/buildings.ts';
import type { Roads } from '../data/roads.ts';
import type { Season } from '../data/season.ts';
import type { Snow } from '../data/snow.ts';
import type { Water } from '../data/water.ts';

export interface SkyPointing {
  /** 方位角、高度角、画面长边视场，弧度 */
  azimuth: number;
  altitude: number;
  fov: number;
}

export interface Place {
  name: string;
  /** WGS-84，弧度 */
  latitude: number;
  longitude: number;
}

export interface Ground extends Pick<Terrain, 'levels' | 'imagery'> {
  /** 画面与天际线所用的地形：有树林时，远处抬到了林冠的高度；没有时就是 levels */
  surface: GroundLevel[];
  /** 立在上面的树林；没有树林、尚未载入或不显示时为 null */
  forest: Forest | null;
  /** 已经去掉混在高程中的楼高 */
  bare: boolean;
}

export interface TerrainState {
  status: LoadStatus;
  /** 机位地面海拔；未载入时按海平面。在附近移动时，新地形就绪前以下各项仍是原来的 */
  elevationM: number;
  /** 天际线是站在哪里、怎样望出去的；机位或 SceneState.outlook 刚改变时，算好之前仍是原来的 */
  place: Place | null;
  outlook: Outlook;
  skyline: Skyline | null;
  /** 供绘制的地形与所需的影像；没有高程数据时为 null */
  ground: Ground | null;
  /** 按实测海拔抬高的山峰数；山峰数据不可用时为 null */
  raisedPeaks: number | null;
}

/** 天空与地面 */
export type SceneryId = 'sun' | 'moon' | 'stars' | 'milkyWay' | 'survey' | 'comets' | 'ground';
/** 现场条件 */
export type ConditionId =
  | 'lightPollution'
  | 'buildings'
  | 'models'
  | 'forest'
  | 'snow'
  | 'water'
  | 'weather'
  | 'aurora'
  | 'meteors';
/** 各类标注；labels 为总开关。galacticPlane 已含银心 */
export type AnnotationId =
  | 'compass'
  | 'constellations'
  | 'starNames'
  | 'solarSystem'
  | 'sunPath'
  | 'moonPath'
  | 'stations'
  | 'deepSky'
  | 'radiants'
  | 'galacticCenter'
  | 'galacticPlane'
  | 'rainbow'
  | 'halo';
/** 天体名称的细分：solarSystem 与 stations 两类标注中，写出哪些 */
export type NamedId = 'sun' | 'moon' | 'planets' | 'comets' | 'stations';
export type GridId = 'horizontalGrid' | 'equatorialGrid' | 'eclipticGrid';
export type LayerId = SceneryId | ConditionId | 'labels' | AnnotationId | GridId;

/** 流星堆栈如何对齐：按星空，从辐射点散开；或按地景，留在各自实际出现的位置 */
export type MeteorAlignment = 'stars' | 'ground';

/** 相机：模拟照片；肉眼：模拟现场所见 */
export type Viewing = 'camera' | 'eye';

export type LoadStatus = 'loading' | 'ready' | 'unavailable';

/** 知道完成了多少的下载；surroundings 为预载四周的内容 */
export type DownloadId =
  | 'milkyWay'
  | 'terrain'
  | 'imagery'
  | 'buildings'
  | 'models'
  | 'roads'
  | 'forest'
  | 'snow'
  | 'season'
  | 'water'
  | 'surroundings';

/** 异步载入的内容；未就绪时 items 为空 */
export interface Loadable<T> {
  status: LoadStatus;
  items: T;
}

/** 决定画面的全部内容。应用可以在此之上加入自己的状态 */
export interface SceneState {
  place: Place;
  /** 四周的地形、水面、天气等围绕何处载入；走开几步时仍然适用，不必重新载入 */
  home: Place;
  /** 正在行走；天际线随时重算，建筑、积雪等停下再更新 */
  strolling: boolean;
  /** 眼睛离地多高、是否计入大气折射；移动机位时不变 */
  outlook: Outlook;
  terrain: TerrainState;
  /** UTC 毫秒 */
  timeMs: number;
  pointing: SkyPointing;
  /** 正在飞往的目标；拖动或缩放会打断 */
  destination: SkyPointing | null;
  viewing: Viewing;
  /** 决定 Hα 星云的亮度 */
  cameraBody: CameraBody;
  /** 自动曝光的补偿 */
  exposureEv: number;
  /** 相机的曝光参数；快门建议以此为准，画面亮度仅在手动曝光时采用 */
  cameraSettings: CameraSettings;
  manualExposure: boolean;
  /** 白平衡色温；null 为自动 */
  whiteBalanceK: number | null;
  /** 银河显示得比实际明亮多少倍 */
  milkyWayGain: number;
  layers: Record<LayerId, boolean>;
  /** 写出哪些天体的名称。空间站不写名称时，也不画轨迹，只画亮点 */
  names: Record<NamedId, boolean>;
  /** 画面上的标注所用的语言 */
  language: Language;
  /** 标注中的时刻所用的时区；null 为机位当地的 */
  timeZone: string | null;
  /** 日月轨迹被山与建筑挡住的一段，也标出整点时刻 */
  hiddenHours: boolean;
  /** 恒星与深空天体 */
  catalog: Loadable<CatalogObject[]>;
  comets: Loadable<Comet[]>;
  /** 空间站的轨道 */
  stations: Loadable<Station[]>;
  /** 机位四周的光污染 */
  atlas: Loadable<Atlas | null>;
  /** 手动指定的天顶亮度（SQM 读数）；null 为按图集估计 */
  skyQuality: number | null;
  /** 四周的建筑；在附近移动时，新的就绪前仍是原来的。尚未载到或载不到时，可能只有地标的精细模型 */
  buildings: Loadable<Buildings | null>;
  /** 地面上的道路，各级由近到远；桥梁与建筑一同画出 */
  roads: Loadable<Roads | null>;
  /** 四周的树林；没有树林时 items 为 null。是否画在画面中见 Ground.forest */
  forest: Loadable<Forest | null>;
  /** 地面的积雪；这段时间没有可用的影像时 items 为 null */
  snow: Loadable<Snow | null>;
  /** 当季的地表颜色；没有可用的影像时 items 为 null */
  season: Loadable<Season | null>;
  /** 海洋、湖泊与河流的范围 */
  water: Loadable<Water | null>;
  /** 最近的海面的潮汐；离海很远时 items 为 null */
  tide: Loadable<Tide | null>;
  /** 最近的海面的涌浪预报；离海很远，或该处没有数据时 items 为 null */
  swell: Loadable<SwellForecast | null>;
  /** 手动指定的风速，m/s，决定水面的波浪；null 为按预报 */
  windMps: number | null;
  forecast: Loadable<Forecast | null>;
  /** 手动设置的天气，取代预报的云、雨雪、能见度与风，见 weatherFrom；null 为按预报 */
  manualWeather: Weather | null;
  /** 地磁活动的实测、预报与 27 天展望，决定极光 */
  kpForecast: Loadable<KpSpan[]>;
  /** 手动指定的 Kp，0–9；null 为按预报 */
  kp: number | null;
  /** 逐月的太阳射电流量，决定气辉的亮度 */
  solarFlux: Loadable<SolarFlux>;
  /** 往年同期的云量，时间超出预报范围时使用 */
  climate: Loadable<PastCover | null>;
  /** 界面占用的区域，CSS 像素；标注会避开 */
  panels: Box[];
  /** 在天空中显示画框 */
  framing: boolean;
  /** 画面换成相机所见 */
  viewfinder: boolean;
  /** 取景器中，照片占窗口宽或高的比例；四周留给底栏与面板 */
  finderFill: number;
  /** 正在查看的天体 */
  selection: SkyObject | null;
  /**
   * 绘制夜空必需的数据；milkyWay 包括发射星云。ground 就绪时画面中已有山形，
   * groundDetail 就绪后水中才映出岸上的山，山脊也更平滑
   */
  sources: Record<'stars' | 'milkyWay' | 'ground' | 'groundDetail', LoadStatus>;
  /** 巡天影像：画面需要多少块，其中多少块还没有载入；stalled 表示有瓦片因故障正等待重试 */
  survey: { wanted: number; pending: number; stalled: boolean };
  /** 正在进行的下载，以及完成的比例 */
  downloads: Partial<Record<DownloadId, number>>;
}

/** 没有地形可用时按海平面上的平地 */
export const plainTerrain = (
  status: Exclude<LoadStatus, 'ready'>,
  outlook: Outlook,
): TerrainState => ({
  status,
  elevationM: 0,
  place: null,
  outlook,
  skyline: null,
  ground: null,
  raisedPeaks: null,
});

/** 场景的存储，由应用建立。与 Zustand 的接口一致，应用的状态可以是场景的超集 */
export interface SceneStore {
  getState(): SceneState;
  setState(change: Partial<SceneState> | ((state: SceneState) => Partial<SceneState>)): void;
  subscribe(listener: (state: SceneState, previous: SceneState) => void): () => void;
}

/** 某处此刻的场景，各项内容尚未载入 */
export const initialScene = (place: Place): SceneState => ({
  place,
  home: place,
  strolling: false,
  outlook: STANDING,
  terrain: plainTerrain('loading', STANDING),
  timeMs: Date.now(),
  pointing: { azimuth: 180 * RAD, altitude: 14 * RAD, fov: 100 * RAD },
  destination: null,
  viewing: 'camera',
  cameraBody: 'stock',
  exposureEv: 0,
  cameraSettings: { iso: 6400, aperture: 2.8, shutterS: 20 },
  manualExposure: false,
  whiteBalanceK: null,
  milkyWayGain: 1,
  layers: {
    sun: true,
    moon: true,
    stars: true,
    milkyWay: true,
    survey: true,
    comets: true,
    ground: true,
    lightPollution: true,
    buildings: true,
    models: true,
    forest: true,
    snow: true,
    water: true,
    weather: false,
    aurora: false,
    meteors: false,
    labels: true,
    compass: true,
    constellations: true,
    starNames: true,
    solarSystem: true,
    sunPath: false,
    moonPath: false,
    stations: true,
    deepSky: true,
    radiants: true,
    galacticCenter: false,
    galacticPlane: false,
    rainbow: false,
    halo: false,
    horizontalGrid: false,
    equatorialGrid: false,
    eclipticGrid: false,
  },
  names: { sun: true, moon: true, planets: true, comets: true, stations: true },
  language: 'zh',
  timeZone: null,
  hiddenHours: false,
  catalog: { status: 'loading', items: [] },
  comets: { status: 'loading', items: [] },
  stations: { status: 'loading', items: [] },
  atlas: { status: 'loading', items: null },
  skyQuality: null,
  buildings: { status: 'loading', items: null },
  roads: { status: 'loading', items: null },
  forest: { status: 'loading', items: null },
  snow: { status: 'loading', items: null },
  season: { status: 'loading', items: null },
  water: { status: 'loading', items: null },
  tide: { status: 'loading', items: null },
  swell: { status: 'loading', items: null },
  windMps: null,
  forecast: { status: 'loading', items: null },
  manualWeather: null,
  kpForecast: { status: 'loading', items: [] },
  kp: null,
  solarFlux: { status: 'loading', items: [] },
  climate: { status: 'loading', items: null },
  panels: [],
  framing: false,
  viewfinder: false,
  finderFill: 0.76,
  selection: null,
  sources: { stars: 'loading', milkyWay: 'loading', ground: 'loading', groundDetail: 'loading' },
  survey: { wanted: 0, pending: 0, stalled: false },
  downloads: {},
});

/** 画面中的建筑；关闭时、以及还没有换成此处的建筑时为 null */
export const townscapeOf = ({ layers, buildings }: Pick<SceneState, 'layers' | 'buildings'>) =>
  layers.buildings && buildings.status === 'ready' ? buildings.items : null;

/** 决定天空位置的部分：机位与时间 */
export type Moment = Pick<SceneState, 'place' | 'terrain' | 'timeMs'>;

export const siteOf = ({
  place,
  terrain,
}: {
  place: Place;
  terrain: Pick<TerrainState, 'elevationM' | 'outlook'>;
}): Site => ({
  latitude: place.latitude,
  longitude: place.longitude,
  elevationM: terrain.elevationM + terrain.outlook.eyeHeightM,
  refraction: terrain.outlook.refraction,
});

/** 移动不到这么远时，原来的地形、积雪与天气大致仍然适用，留到新的就绪为止 */
export const NEARBY_M = 10_000;
export const isNearby = (a: Place, b: Place) => distanceBetween(a, b) < NEARBY_M;

/** 离 home 不超过这么远时沿用已载入的内容，只重新看一遍 */
const HOME_REACH_M = 300;

/** 移到另一处；附近的先留着原来的地形。行走时逐步移动，strolling 为 true，停下后再以 false 移动一次 */
export const moveTo = (scene: SceneStore, place: Place, strolling = false) =>
  scene.setState((state) => {
    // 总换成新的对象，停在原处时也会再看一次，补上行走时省去的
    const here = { place: { ...place }, strolling };
    const isAtHome = distanceBetween(place, state.home) < HOME_REACH_M;
    // 没有地形时，停下来再重试
    if (isAtHome && (strolling || state.terrain.status !== 'unavailable')) return here;
    return {
      ...here,
      home: here.place,
      terrain: isNearby(place, state.place)
        ? { ...state.terrain, status: 'loading' }
        : plainTerrain('loading', state.outlook),
    };
  });

type Look = Pick<SceneState, 'place' | 'outlook' | 'terrain' | 'strolling'>;

/** 天际线已按所在之处与所要的高度、光路算好 */
export const isSkylineCurrent = ({ place, outlook, terrain }: Look) =>
  outlook === terrain.outlook && (!terrain.ground || place === terrain.place);

/** 天际线已经算好，而且不在行走。行走与拖动高度时，建筑、积雪等停下再更新 */
export const isLookSettled = (state: Look) => !state.strolling && isSkylineCurrent(state);

/** 报告一项下载的进度；结束后以 null 移除。只留到百分之一：缓存中的瓦片会在一瞬间报告几十次 */
export const reportDownload = (scene: SceneStore, id: DownloadId, fraction: number | null) =>
  scene.setState((state) => {
    const { [id]: former, ...others } = state.downloads;
    const rounded = fraction === null ? undefined : Math.round(fraction * 100) / 100;
    if (rounded === former) return state;
    return { downloads: rounded === undefined ? others : { ...others, [id]: rounded } };
  });

/** J2000 方向在当前时间、机位下的视方位与视高度。 */
export function apparentPosition(state: Moment, direction: Vec3) {
  const site = siteOf(state);
  const horizontal = rotate(celestialToHorizontal(state.timeMs, site), direction);
  return toHorizontal(applyRefraction(horizontal, airDensityAt(site)));
}
