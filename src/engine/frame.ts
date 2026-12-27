import type { Object3D } from 'three';
import type { CatalogObject } from '../core/astro/catalog.ts';
import type { Comet, CometState } from '../core/astro/comet.ts';
import type { EarthShadow } from '../core/astro/eclipse.ts';
import type { BodyId } from '../core/astro/ephemeris.ts';
import type { Site } from '../core/astro/horizontal.ts';
import type { Language } from '../core/astro/language.ts';
import type { SkyObject } from '../core/astro/sky-object.ts';
import type { Station, StationState } from '../core/astro/station.ts';
import type { Aurora } from '../core/aurora/aurora.ts';
import type { Forest } from '../core/forest/forest.ts';
import type { Box } from '../core/layout/labels.ts';
import { type Mat3, rotateInverse } from '../core/math/mat3.ts';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import { type ViewFrame, viewRadius } from '../core/optics/projection.ts';
import type { Atmosphere } from '../core/photometry/atmosphere.ts';
import type { CameraBody } from '../core/photometry/h-alpha.ts';
import type { SkyConditions } from '../core/photometry/sky-brightness.ts';
import type { Lighting, SkyBody } from '../core/photometry/sky-state.ts';
import type { Outlook, Skyline } from '../core/terrain/skyline.ts';
import type { Swell } from '../core/water/swell.ts';
import type { Weather } from '../core/weather/forecast.ts';
import type { Buildings } from '../data/buildings.ts';
import type { Roads } from '../data/roads.ts';
import type { Season } from '../data/season.ts';
import type { Snow } from '../data/snow.ts';
import type { Water } from '../data/water.ts';
import type { MeteorStack, ShotList } from '../state/host.ts';
import type { LayerId, NamedId, TerrainState, Viewing } from '../state/scene.ts';
import type { Wind } from '../state/water.ts';

export interface FrameComet extends CometState {
  comet: Comet;
  /** J2000 */
  direction: Vec3;
}

export interface FrameStation extends StationState {
  station: Station;
}

/** 要画出的各张画框；movable 指此刻可以在天空中拖动 */
export interface Shots extends Omit<ShotList, 'group' | 'camera' | 'aims'> {
  views: ViewFrame[];
  viewfinder: boolean;
  /** 照片以外压暗的程度，0–1，随进出取景器渐变 */
  masking: number;
}

/** 望向地面时眼睛在哪里。通常就是机位；移到远处而新的地形还没有到时，仍是原来的地方 */
export interface Vantage {
  latitude: number;
  longitude: number;
  /** 眼睛相对地形高度零点（GroundLevel.groundElevationM）的高度，米 */
  eyeLevelM: number;
}

/** 每帧的只读快照，各图层只读它，不各自重复推导。 */
export interface FrameState {
  /** 视线，地平坐标系 */
  view: ViewFrame;
  /** 视角正在过渡，需要继续绘制 */
  moving: boolean;
  /** 飞行目的地的视线；不在飞行时为 null */
  destination: ViewFrame | null;
  /** 画布尺寸，像素；画面运动而跟不上时会低于屏幕的分辨率 */
  width: number;
  height: number;
  pixelRatio: number;
  /** 屏幕的像素比；标注按此绘制，始终清晰 */
  screenRatio: number;
  site: Site;
  /** J2000 → 地平坐标系 */
  celestial: Mat3;
  airDensity: number;
  atmosphere: Atmosphere;
  sky: SkyConditions;
  /** 月亮正在经过的地影；没有月食时为 null */
  earthShadow: EarthShadow | null;
  /** 不显示天气，或没有此刻的预报时为 null */
  weather: Weather | null;
  bodies: Record<BodyId, SkyBody>;
  /** 亮度足以在长焦下看到的彗星，由亮到暗 */
  comets: FrameComet[];
  /** 根数仍然可用的空间站 */
  stations: FrameStation[];
  /** 不显示极光、没有此刻的 Kp，或极光带在地平线以下时为 null */
  aurora: Aurora | null;
  /** 不显示流星雨时为 null */
  meteors: MeteorStack | null;
  catalog: CatalogObject[];
  selection: SkyObject | null;
  /** 不显示画框时为 null */
  shots: Shots | null;
  /** 界面占用的区域，CSS 像素 */
  panels: Box[];
  lighting: Lighting;
  /** 眼睛离地形多高（站在礁石上时，包括礁石的高度）、光线是否弯曲 */
  outlook: Outlook;
  skyline: Skyline;
  /** 供绘制的地形，与望向它的位置；没有高程数据时均为 null */
  ground: TerrainState['ground'];
  vantage: Vantage | null;
  /** 不显示积雪，或没有可用的影像时为 null */
  snow: Snow | null;
  /** 影像之后的新雪在各海拔覆盖地面的比例，见 FRESH_SNOW；没有时为 null */
  freshSnow: number[] | null;
  /** 潮湿的地面所占的比例，0–1 */
  wetness: number;
  /** 不显示水面，或未能载入时为 null */
  water: Water | null;
  /** 四周的树林。刚移动机位、新的还在载入时，与 ground 中的不是同一份；没有或不显示时为 null */
  forest: Forest | null;
  roads: Roads | null;
  /** 当季的地表颜色；没有时用影像原来的 */
  season: Season | null;
  /** 画面中的水面相对眼睛的高度，米；看不见水面时为 null */
  waterLevelM: number | null;
  /** 市区地面上灯光的平均照度，lx；不计光污染时为 0 */
  streetLight: number;
  /** 路灯亮着的程度，0–1；不计光污染时为 0 */
  lampsLit: number;
  /** 不显示建筑，或尚未载入时为 null */
  buildings: Buildings | null;
  /** 吹起波浪的风 */
  wind: Wind;
  /** 从远处传来的涌浪；没有预报时为 null */
  swell: Swell | null;
  /** 潮位，相对平均海面，米；离海很远时为 0 */
  tideM: number;
  /** 拍摄水面与雨雪的快门时间；它们在此期间移动，波浪变得平滑，雨雪拖成长条 */
  motionShutterS: number;
  /** 镜头的口径，mm；近处失焦的一点散开成这么大的圆，见 core/optics/trace.ts。肉眼模式下为 0 */
  lensMm: number;
  /** 日、月在天际线以上的程度，0–1；被山挡住时近处空气不再被直射光照亮 */
  clearance: [sun: number, moon: number];
  /** 日、月没有被山、树或建筑挡住的程度，0–1 */
  unobstructed: [sun: number, moon: number];
  viewing: Viewing;
  cameraBody: CameraBody;
  /** 亮度（cd/m²）→ 色调映射输入 */
  exposure: number;
  /** 单张照片的快门时间；流星一闪而过，快门越长，相对天空越暗 */
  shutterS: number;
  /** 各通道的白平衡增益 */
  whiteBalance: Vec3;
  /** 是否播放星点闪烁、水波与雨雪：仅肉眼模式，且系统未要求减少动态效果 */
  animate: boolean;
  /** 系统要求减少动态效果 */
  reducedMotion: boolean;
  layers: Record<LayerId, boolean>;
  /** 银河显示得比实际明亮多少倍 */
  milkyWayGain: number;
  /** 日月轨迹被挡住的一段，也标出整点时刻 */
  hiddenHours: boolean;
  names: Record<NamedId, boolean>;
  language: Language;
  /** 场景时间，UTC 毫秒 */
  timeMs: number;
  /** 机位所在的时区，以及当地时间，0–24 时 */
  timeZone: string;
  localHour: number;
  /** 动画时间，毫秒 */
  now: number;
}

export interface SkyLayer {
  /** celestial 写入 HDR 缓冲；overlay 在色调映射之后绘制，不受曝光影响 */
  readonly pass: 'celestial' | 'overlay';
  readonly object: Object3D;
  /** 返回 true 表示动画未结束，需要继续绘制 */
  update(frame: FrameState): boolean;
  dispose(): void;
}

/** celestial 内由远及近的绘制顺序；巡天瓦片使用 0–9 */
export const RENDER_ORDER = {
  showpieces: 20,
  diffuseLight: 50,
  aurora: 60,
  stars: 100,
  comets: 105,
  planets: 110,
  planetDiscs: 115,
  corona: 118,
  sun: 120,
  moon: 130,
  skyGlow: 200,
  clouds: 250,
  meteors: 260,
  skyline: 299,
  ground: 300,
  cloudSea: 305,
  buildings: 310,
  trees: 312,
  lamps: 315,
  falls: 320,
};

/** 折射最多使天体偏移约 0.6°，查找画面内的天体时留出余量 */
const REFRACTION_MARGIN = 0.6 * RAD;

/** 画面覆盖的天区，J2000；半径不超过半个天球 */
export const visibleSky = (view: ViewFrame, celestial: Mat3) => ({
  center: rotateInverse(celestial, view.forward),
  radius: Math.min(viewRadius(view) + REFRACTION_MARGIN, Math.PI / 2 - 1e-3),
});
