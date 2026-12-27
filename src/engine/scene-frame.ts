import { type Comet, cometState } from '../core/astro/comet.ts';
import { toHorizontal } from '../core/astro/horizontal.ts';
import { SHOWPIECES } from '../core/astro/showpieces.ts';
import { type Station, stationState } from '../core/astro/station.ts';
import { type Aurora, auroraAt, auroraGlow } from '../core/aurora/aurora.ts';
import { AURORA_COLORS, shadesOf } from '../core/aurora/emission.ts';
import { daylitWalls } from '../core/buildings/daylit-walls.ts';
import {
  isFloodlit,
  NIGHT_VIEW,
  starsWashedOut,
  streetLampsLit,
  streetLight,
} from '../core/buildings/lamps.ts';
import { litWindows } from '../core/buildings/lit-windows.ts';
import { obstacleAt } from '../core/buildings/obstacles.ts';
import { footholdAt } from '../core/buildings/outcrops.ts';
import { silhouetteAltitude } from '../core/buildings/silhouette.ts';
import { wallsInView } from '../core/buildings/walls-in-view.ts';
import type { Forest } from '../core/forest/forest.ts';
import { closenessAt, meterForest } from '../core/forest/shade.ts';
import { rotate } from '../core/math/mat3.ts';
import { angleBetween, combine, normalize, RAD, type Vec3 } from '../core/math/vec3.ts';
import { memoizeLast } from '../core/memoize.ts';
import { cameraView, equivalentFocalLengthMm } from '../core/optics/camera.ts';
import { ndcToDirection, type ViewFrame } from '../core/optics/projection.ts';
import { cloudSeaDistance, cloudTopLuminance } from '../core/photometry/cloud-sea.ts';
import { glowRises, isAboveSlab } from '../core/photometry/clouds.ts';
import { coronaWithin, fullDiscLuminance, lommelSeeligerPhase } from '../core/photometry/discs.ts';
import {
  autoExposure,
  autoWhiteBalance,
  blendLuminance,
  cameraExposure,
  type Highlight,
  type MeteredDisc,
  meterLuminance,
  programFor,
  protectHighlights,
  whiteBalanceGains,
} from '../core/photometry/exposure.ts';
import { type Skyglow, sampleSky } from '../core/photometry/light-pollution.ts';
import { type SkyConditions, skyLuminance } from '../core/photometry/sky-brightness.ts';
import {
  type Lighting,
  type SkyBody,
  type SkyState,
  skyStateAt,
} from '../core/photometry/sky-state.ts';
import { EYE_INTEGRATION_S } from '../core/photometry/vision.ts';
import { groundHeightAt, isWithin, smoothGroundAt } from '../core/terrain/ground-levels.ts';
import {
  FARTHEST_M,
  flatSkyline,
  groundDistanceAt,
  groundIndexAt,
  groundPointsAt,
  type Outlook,
  ridgeAltitude,
  type Skyline,
  skylineAltitude,
} from '../core/terrain/skyline.ts';
import { localHourAt, timeZoneAt } from '../core/time/zone.ts';
import { tideAt } from '../core/water/tide.ts';
import { waterCoverAt } from '../core/water/water-cover.ts';
import type { Weather } from '../core/weather/forecast.ts';
import { coverOf, FRESH_SNOW } from '../core/weather/ground-history.ts';
import type { Buildings } from '../data/buildings.ts';
import type { Snow } from '../data/snow.ts';
import type { Water } from '../data/water.ts';
import { kpOf } from '../state/aurora.ts';
import type { Host, ShotList } from '../state/host.ts';
import { artificialSky, skyglowOf } from '../state/light-pollution.ts';
import { type SceneState, type SkyPointing, siteOf } from '../state/scene.ts';
import { solarFluxOf } from '../state/solar-flux.ts';
import { swellOf } from '../state/swell.ts';
import { windOf } from '../state/water.ts';
import { freshSnowOf, weatherOf, wetnessOf } from '../state/weather.ts';
import { createAdaptation } from './adaptation.ts';
import type { FrameComet, FrameState, FrameStation, Shots, Vantage } from './frame.ts';
import { bridgeSpan, nightViewShare, townShare } from './night-view.ts';
import { shiftFrom } from './shift-from.ts';
import { createTransition, type Size, type Viewpoint, viewFrom } from './viewpoint.ts';

/** 与 shaders/ground.frag.glsl 的反照率一致 */
const GROUND_ALBEDO = 0.15;
const SNOW_ALBEDO = 0.8;
/** 海拔在此范围内的水面视为海，与 shaders/water.glsl 一致 */
const SEA_BAND_M = 1.5;
/** 看得见的水面总在眼睛以下，至少低这么多：高程的误差可能使它反而高出贴地的相机，米 */
const LEAST_DROP_M = 0.05;

type Ground = NonNullable<FrameState['ground']>;

const auroraFrom = (timeMs: number, latitude: number, longitude: number, kp: number | null) =>
  kp === null ? null : auroraAt({ latitude, longitude }, timeMs, kp);

/** 极光的平均亮度随方向的变化，供测光与照亮地面 */
function glowOf(aurora: Aurora | null, seenBy: keyof typeof AURORA_COLORS) {
  if (!aurora) return null;
  const shades = shadesOf(AURORA_COLORS[seenBy]);
  return (direction: Vec3) => auroraGlow(aurora, shades, direction);
}

const computeSky = (
  timeMs: number,
  latitude: number,
  longitude: number,
  elevationM: number,
  refraction: boolean | undefined,
  skyglow: Skyglow | null,
  weather: Weather | null,
  aurora: ReturnType<typeof glowOf>,
  solarFluxSfu: number | undefined,
) =>
  skyStateAt(
    timeMs,
    { latitude, longitude, elevationM, refraction },
    skyglow,
    weather,
    aurora ?? undefined,
    solarFluxSfu,
  );

const DAY_MS = 86_400_000;
const NO_COMETS: FrameComet[] = [];
/** 比这更暗的彗星在最长的焦距下也难以看到 */
const FAINTEST_COMET = 16;
/** 根数不计摄动，只在历元前后一年内使用 */
const ELEMENTS_LIFETIME_MS = 366 * DAY_MS;

/** 数百颗彗星中绝大多数极暗，按日筛选一次即可 */
const brightComets = (comets: Comet[], day: number) =>
  comets.filter(({ elements }) => {
    const timeMs = day * DAY_MS;
    if (Math.abs(timeMs - (elements.epochMs ?? timeMs)) > ELEMENTS_LIFETIME_MS) return false;
    return cometState(elements, timeMs, null).magnitude < FAINTEST_COMET;
  });

const cometsAt = (
  comets: Comet[],
  timeMs: number,
  latitude: number,
  longitude: number,
  elevationM: number,
): FrameComet[] =>
  comets
    .map((comet) => {
      const state = cometState(comet.elements, timeMs, { latitude, longitude, elevationM });
      return { comet, ...state, direction: normalize(state.position) };
    })
    .sort((a, b) => a.magnitude - b.magnitude);

const stationsAt = (
  stations: Station[],
  timeMs: number,
  latitude: number,
  longitude: number,
  elevationM: number,
): FrameStation[] =>
  stations.flatMap((station) => {
    const state = stationState(station, timeMs, { latitude, longitude, elevationM });
    return state ? [{ station, ...state }] : [];
  });

/** 测光方向不低于此高度：更低处的天空不代表整个画面 */
const LOWEST_METERING = Math.sin(10 * RAD);
/** 测光点相对画面中心的位置（右、上），以视场为单位 */
const METERING_POINTS: [right: number, up: number][] = [
  [0, 0],
  [0.3, 0],
  [-0.3, 0],
  [0, 0.2],
  [0, -0.2],
];
const meteringDirection = (
  { forward, right, up, fov }: ViewFrame,
  [x, y]: (typeof METERING_POINTS)[number],
) => combine([1, forward], [x * fov, right], [y * fov, up]);
/** 行星的测光圈占视场的比例：放大到能看出圆面时才对它测光 */
const PLANET_SPOT = 0.005;
const PLANETS_WITH_DISC = ['Venus', 'Mars', 'Jupiter', 'Saturn'] as const;

/** 全食时对日冕的这个范围测光，以日面半径计 */
const CORONA_SPOT = 1.5;
/** 日光只剩这么多时，曝光开始由日牙转向日冕；钻石环正出现在此刻 */
const DIAMOND_RING = 0.02;

function withCorona(sun: MeteredDisc, { magnitude, angularRadius, remnant }: SkyBody) {
  if (!remnant || remnant.light >= DIAMOND_RING) return sun;
  const corona = fullDiscLuminance(magnitude, angularRadius, 1) * coronaWithin(CORONA_SPOT);
  const share = 1 - remnant.light / DIAMOND_RING;
  return {
    ...sun,
    luminance: share === 1 ? corona : blendLuminance(sun.luminance, corona, share),
    angularRadius: angularRadius * (1 + share * (CORONA_SPOT - 1)),
  };
}

/** 天空的亮度，cd/m²。暗夜里的云比天空更黑，不应因此增加曝光；白天与黄昏的阴雨则应增加 */
function meterSky(direction: Vec3, sky: SkyConditions) {
  const seen = skyLuminance(direction, sky)[1];
  if (!sky.clouds) return seen;
  const clear = skyLuminance(direction, { ...sky, clouds: null })[1];
  return seen > clear ? seen : blendLuminance(clear, seen, starsWashedOut(clear));
}

/** 某个方向上脚下云海的亮度，cd/m²；看不到云海时为 0 */
function cloudSeaFrom({ sky, lighting }: SkyState, skyline: Skyline, outlook: Outlook) {
  const { clouds, skyglow, sun, moon } = sky;
  if (!clouds || !isAboveSlab(clouds.slab)) return null;
  const { cover, topM } = clouds.slab;
  const beams = [
    { direction: sun.direction, illuminance: lighting.sunlight },
    { direction: moon.direction, illuminance: lighting.moonlight },
  ];
  const lamps = skyglow?.overcast(glowRises(clouds));
  return (direction: Vec3) => {
    const [azimuth, altitude] = toHorizontal(direction);
    const distance = cloudSeaDistance(-topM, altitude, outlook);
    if (distance > Math.min(FARTHEST_M, groundDistanceAt(skyline, azimuth, altitude))) return 0;
    const glow = lamps ? sampleSky(lamps, direction)[0] : 0;
    return cover * cloudTopLuminance(clouds.depths[0], lighting.skylight, beams, glow)[1];
  };
}
type CloudSea = ReturnType<typeof cloudSeaFrom>;

/** 天空、地面与云海的平均亮度，cd/m²；放大到日月、行星或明亮的星云、星团时以它们为准。 */
function meter(
  { bodies, celestial, sky, lighting }: SkyState,
  view: ViewFrame,
  skyline: Skyline,
  snowAt: (ground: number) => number,
  cloudSea: CloudSea,
) {
  const { forward, fov } = view;
  const disc = ({ apparent, magnitude, angularRadius, remnant }: SkyBody, phase = 1) => ({
    luminance:
      fullDiscLuminance(magnitude, angularRadius, phase) * (remnant ? remnant.luminance : 1),
    angularRadius,
    separation: angleBetween(forward, apparent),
  });
  const scene = METERING_POINTS.map((point) => {
    const [east, north, height] = meteringDirection(view, point);
    const direction = normalize([east, north, Math.max(LOWEST_METERING, height)]);
    const facing = normalize([east, north, height]);
    // 白天的地面、月光下的雪与云海可能比天空亮；其余时候地面很暗，不应因此增加曝光
    const sea = cloudSea?.(facing) ?? 0;
    const luminance = Math.max(meterSky(direction, sky), sea);
    const ground = groundIndexAt(skyline, ...toHorizontal(facing));
    if (ground === null || sea > 0) return luminance;
    return Math.max(luminance, groundLuminance(lighting, snowAt(ground)));
  });
  const cores = SHOWPIECES.map(({ center, core: { angularRadius, luminance } }) => ({
    luminance: luminance + scene[0],
    angularRadius,
    separation: angleBetween(forward, rotate(celestial, center)),
  }));
  return meterLuminance(
    scene,
    [
      ...cores,
      withCorona(disc(bodies.Sun), bodies.Sun),
      // 日食时月亮以暗面压在日面上，不是要拍的对象
      ...(sky.moonShadow ? [] : [disc(bodies.Moon, lommelSeeligerPhase(bodies.Moon.phaseAngle))]),
      ...PLANETS_WITH_DISC.map((id) => ({ ...disc(bodies[id]), spot: PLANET_SPOT })),
    ],
    fov,
  );
}

/** 地面的亮度；snow 为被雪覆盖的比例，facing 为日月入射角的余弦，平均按 60° 计 */
const groundLuminance = ({ skylight, sunlight, moonlight }: Lighting, snow: number, facing = 0.5) =>
  ((GROUND_ALBEDO + snow * (SNOW_ALBEDO - GROUND_ALBEDO)) *
    (skylight[1] + (sunlight[1] + moonlight[1]) * facing)) /
  Math.PI;

/** 成片的雪很少见于更陡的坡 */
const STEEPEST_SNOW = 40 * RAD;

/**
 * 画面中最亮的雪坡，对日或月的入射角余弦。
 * 顺光时看得见迎着日月的坡，逆光时只剩平地与背光的坡，曝光不必压得那么低。
 */
function brightestFacing({ apparent }: SkyBody, { forward, fov }: ViewFrame) {
  const [azimuth, altitude] = toHorizontal(apparent);
  const apart = Math.acos(Math.cos(toHorizontal(forward)[0] - azimuth));
  const facing = (1 - Math.cos(Math.min(Math.PI, apart + fov / 2))) / 2;
  return Math.max(0, Math.sin(Math.min(Math.PI / 2, altitude + facing * STEEPEST_SNOW)));
}

/** 数画面中的雪、水与云海时查看的格点数 */
const GRID = { columns: 16, rows: 9 };

/** 画面中均匀分布的若干点的方向 */
function gridDirections(view: ViewFrame) {
  const { columns, rows } = GRID;
  return Array.from({ length: columns * rows }, (_, i) => {
    const x = (((i % columns) + 0.5) / columns) * 2 - 1;
    const y = ((Math.floor(i / columns) + 0.5) / rows) * 2 - 1;
    return ndcToDirection(x, y, view);
  });
}

/** 上述各点所对的地面，以浮雕中的像素序号表示；看到天空处为 null */
const groundInView = (view: ViewFrame, skyline: Skyline) =>
  gridDirections(view).map((direction) => groundIndexAt(skyline, ...toHorizontal(direction)));

/** 画面中紧贴天际线以下的地面。台地与堤岸之外的海往往只露出窄窄一条，会从上述格点之间漏掉 */
function groundAlongSkyline(view: ViewFrame, skyline: Skyline) {
  const { columns } = GRID;
  return Array.from({ length: columns }, (_, column) => {
    const x = ((column + 0.5) / columns) * 2 - 1;
    const groundAt = (y: number) =>
      groundIndexAt(skyline, ...toHorizontal(ndcToDirection(x, y, view)));
    let [below, above] = [-1, 1];
    for (let i = 0; i < 8; i++) {
      const middle = (below + above) / 2;
      if (groundAt(middle) === null) above = middle;
      else below = middle;
    }
    return groundAt(below);
  });
}

/** 画面中的云海，供保住高光 */
function cloudSeaHighlight(cloudSea: NonNullable<CloudSea>, view: ViewFrame): Highlight {
  const seen = gridDirections(view).map(cloudSea);
  return {
    luminance: Math.max(...seen),
    share: seen.filter((luminance) => luminance > 0).length / seen.length,
    dominantShare: DOMINANT_SNOW,
  };
}

/** 雪占画面的比例 */
const snowShare = (ground: (number | null)[], snowAt: (ground: number) => number) =>
  ground.reduce<number>((sum, i) => sum + (i === null ? 0 : snowAt(i)), 0) / ground.length;

const coversOf = (depthsCm: number[] | null) => (depthsCm === null ? null : depthsCm.map(coverOf));

/** 浮雕中某处被雪覆盖的比例，0–1：影像中的，加上此后的新雪 */
function snowCoverIn(
  snow: Snow | null,
  fresh: number[] | null,
  skyline: Skyline,
  ground: Ground | null,
  vantage: Vantage | null,
) {
  return (index: number) => {
    const old = (snow?.relief[index] ?? 0) / 255;
    if (!fresh || !ground || !vantage) return old;
    const { levels } = ground;
    const [point] = groundPointsAt(skyline, vantage, index);
    const elevationM = levels[0].groundElevationM + groundHeightAt(levels, ...point);
    const row = Math.round(elevationM / FRESH_SNOW.stepM);
    return old + (1 - old) * fresh[Math.min(fresh.length - 1, Math.max(0, row))];
  };
}

/** 画面中的水面相对眼睛的高度；太小的可能漏掉，只是没有星空的倒影与波动 */
function waterLevelIn(
  view: ViewFrame,
  inView: (number | null)[],
  skyline: Skyline,
  water: Water,
  { levels }: Ground,
  vantage: Vantage,
  tideM: number,
) {
  const heights = [...inView, ...groundAlongSkyline(view, skyline)]
    .flatMap((i) => (i === null ? [] : groundPointsAt(skyline, vantage, i)))
    .filter((point) => waterCoverAt(water, ...point) > 0)
    .map((point) => groundHeightAt(levels, ...point))
    .sort((a, b) => a - b);
  if (heights.length === 0) return null;
  const middle = heights[heights.length >> 1];
  const { groundElevationM } = levels[0];
  const isSea = Math.abs(middle + groundElevationM) < SEA_BAND_M;
  return Math.min((isSea ? tideM - groundElevationM : middle) - vantage.eyeLevelM, -LEAST_DROP_M);
}

/** 眼睛随脚下的地面起伏，离地的高度不变 */
function vantageIn({ place, terrain: { ground, outlook, place: seenFrom } }: SceneState) {
  if (!ground) return null;
  const { levels } = ground;
  const { latitude, longitude } = isWithin(levels, place) ? place : (seenFrom ?? place);
  const eyeLevelM = footholdAt(levels, { latitude, longitude }) + outlook.eyeHeightM;
  return { latitude, longitude, eyeLevelM };
}

/** 近处的地面按地形画，其中没有礁石：站在礁石上时，眼睛离它更高 */
function overTerrain(outlook: Outlook, vantage: Vantage, levels: Ground['levels']) {
  const terrainM = smoothGroundAt(levels, vantage.latitude, vantage.longitude);
  return { ...outlook, eyeHeightM: vantage.eyeLevelM - terrainM };
}

/** 移动机位后，新的树林还在载入时，先留着原来的 */
const leftover = ({ status, items }: SceneState['forest']) => (status === 'loading' ? items : null);

/** 光源在某个高度以上的程度，0–1；在其升落时用约一个视直径过渡 */
const riseAbove = ({ angularRadius }: SkyBody, altitude: number, top: number) =>
  Math.min(1, Math.max(0, 0.5 + (altitude - top) / (2 * angularRadius)));

/** 光源在山以上的程度；楼与树只挡住近旁，不计在内 */
function clearance(body: SkyBody, skyline: Skyline) {
  const [azimuth, altitude] = toHorizontal(body.apparent);
  return riseAbove(body, altitude, ridgeAltitude(skyline, azimuth));
}

/** 光源没有被山、树或建筑挡住的程度 */
function unobstructed(body: SkyBody, skyline: Skyline, buildings: Buildings | null) {
  const [azimuth, altitude] = toHorizontal(body.apparent);
  const top = silhouetteAltitude(buildings?.silhouette, azimuth);
  return riseAbove(body, altitude, Math.max(top, skylineAltitude(skyline, azimuth)));
}

/** 四周的建筑在画面中的部分，与墙面的亮度，供测光 */
function meterWalls(
  { bodies: { Sun }, lighting }: SkyState,
  view: ViewFrame,
  skyline: Skyline,
  { silhouette }: Buildings,
) {
  const walls = wallsInView(view, silhouette, skyline);
  const [azimuth, altitude] = toHorizontal(Sun.apparent);
  const illuminance = lighting.sunlight[1] * clearance(Sun, skyline);
  const sun = { azimuth, altitude, angularRadius: Sun.angularRadius, illuminance };
  return { walls, daylit: daylitWalls(walls, silhouette, lighting.skylight[1], sun) };
}

/** 站在林中时四周的亮度，以及树占画面多少，供测光 */
function meterTrees(
  { bodies: { Sun }, lighting }: SkyState,
  view: ViewFrame,
  skyline: Skyline,
  forest: Forest,
  site: Parameters<typeof closenessAt>[1],
) {
  const sunlight = lighting.sunlight[1] * Math.max(0, Sun.apparent[2]) * clearance(Sun, skyline);
  const wooded = METERING_POINTS.filter((point) => {
    const [azimuth, altitude] = toHorizontal(normalize(meteringDirection(view, point)));
    return obstacleAt(skyline, null, azimuth).trees && altitude < skylineAltitude(skyline, azimuth);
  });
  const share = (closenessAt(forest, site) * wooded.length) / METERING_POINTS.length;
  return meterForest(share, sunlight, lighting.skylight[1]);
}

/** 雪或云海与亮着的窗占到画面的这一比例，曝光就完全以它为准。窗零散而醒目，不必占到那么多 */
const DOMINANT_SNOW = 0.15;
const DOMINANT_WINDOWS = 0.01;
/** 夜景照片里的窗通常过曝两挡，街道与水面才不至于全黑 */
const WINDOW_HEADROOM = 4;

/** 手动曝光按相机参数，否则按测光结果。 */
const exposureOf = (
  { viewing, manualExposure, cameraSettings, exposureEv }: SceneState,
  luminance: number,
  highlights: Highlight[],
) =>
  viewing === 'camera' && manualExposure
    ? cameraExposure(cameraSettings)
    : highlights.reduce(protectHighlights, autoExposure(luminance, viewing === 'eye')) *
      2 ** exposureEv;

/**
 * 拍水面与雨雪的快门，与镜头的口径（mm）；自动曝光时所设的参数只是上限。
 * 肉眼随看随对焦，不计失焦；取景器以外没有选定镜头，按视场折算焦距。
 */
const lensOf = (
  { viewing, viewfinder, manualExposure, cameraSettings }: SceneState,
  exposure: number,
  view: ViewFrame,
  host: Host,
) => {
  if (viewing === 'eye') return { motionShutterS: EYE_INTEGRATION_S, lensMm: 0 };
  const taken = manualExposure ? cameraSettings : programFor(exposure, cameraSettings);
  const focalLengthMm = viewfinder
    ? host.shots().camera.focalLengthMm
    : equivalentFocalLengthMm(view);
  return { motionShutterS: taken.shutterS, lensMm: focalLengthMm / taken.aperture };
};

/** 飞行目的地的视线；取景器中视场不变 */
const goalOf = (current: Viewpoint, destination: SkyPointing, size: Size) =>
  viewFrom(
    { ...current, ...destination, fov: current.finder < 1 ? destination.fov : current.fov },
    size,
  );

/** 计划中每一张的画面 */
function shotsIn(list: ShotList, viewfinder: boolean, masking: number): Shots {
  const { camera, aims, movable, ...shots } = list;
  const views = aims.map((aim) => cameraView(camera, aim));
  return { ...shots, views, movable: movable && !viewfinder, viewfinder, masking };
}

export function createFrameBuilder(host: Host) {
  const skyAt = memoizeLast(computeSky);
  const auroraNow = memoizeLast(auroraFrom);
  const auroraLight = memoizeLast(glowOf);
  const plainFrom = memoizeLast(flatSkyline);
  const gainsAt = memoizeLast(whiteBalanceGains);
  const brightCometsOn = memoizeLast(brightComets);
  const cometsNow = memoizeLast(cometsAt);
  const stationsNow = memoizeLast(stationsAt);
  const freshCovers = memoizeLast(coversOf);
  const zoneAt = memoizeLast(timeZoneAt);
  const transition = createTransition(host);
  const adapt = createAdaptation();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  return (
    state: SceneState,
    canvas: Pick<FrameState, 'width' | 'height' | 'pixelRatio' | 'screenRatio'>,
    now: number,
  ): FrameState => {
    const { destination, layers, terrain, timeMs, viewing, cameraBody } = state;
    const site = siteOf(state);
    const { latitude, longitude, elevationM, refraction } = site;
    const weather = layers.weather ? weatherOf(state) : null;
    const aurora = auroraNow(timeMs, latitude, longitude, kpOf(state)?.kp ?? null);
    const sky = skyAt(
      timeMs,
      latitude,
      longitude,
      elevationM,
      refraction,
      skyglowOf(state),
      weather,
      auroraLight(aurora, viewing === 'eye' ? 'eye' : cameraBody),
      solarFluxOf(state)?.sfu,
    );
    const { viewpoint, moving } = transition(state, canvas, now);
    const view = viewFrom(viewpoint, canvas);
    const { ground, outlook } = terrain;
    const vantage = vantageIn(state);
    const skyline = terrain.skyline ?? plainFrom(outlook);
    const snow = layers.snow ? state.snow.items : null;
    const freshSnow = freshCovers(freshSnowOf(state));
    const snowAt = snowCoverIn(snow, freshSnow, skyline, ground, vantage);
    const water = layers.water && ground ? state.water.items : null;
    const buildings = layers.buildings && ground ? state.buildings.items : null;
    const tideM = state.tide.items ? tideAt(state.tide.items, timeMs) : 0;
    const inView = snow || water || buildings ? groundInView(view, skyline) : [];
    const localZone = zoneAt(latitude, longitude);
    const localHour = localHourAt(timeMs, localZone);
    const metered = buildings && meterWalls(sky, view, skyline, buildings);
    const cloudSea = cloudSeaFrom(sky, skyline, outlook);
    const open = meter(sky, view, skyline, snowAt, cloudSea);
    const forest = layers.forest && ground ? (ground.forest ?? leftover(state.forest)) : null;
    const luminance = [
      metered?.daylit,
      forest && meterTrees(sky, view, skyline, forest, site),
    ].reduce(
      (rest, part) => (part ? blendLuminance(rest, part.luminance, part.share) : rest),
      open,
    );
    const { sunlight, moonlight } = sky.lighting;
    const brighter = sunlight[1] > moonlight[1] ? sky.bodies.Sun : sky.bodies.Moon;
    const highlights: Highlight[] = [];
    if (snow)
      highlights.push({
        luminance: groundLuminance(sky.lighting, 1, brightestFacing(brighter, view)),
        share: snowShare(inView, snowAt),
        dominantShare: DOMINANT_SNOW,
      });
    if (cloudSea) highlights.push(cloudSeaHighlight(cloudSea, view));
    if (metered) {
      const lit = litWindows(metered.walls, buildings.silhouette, localHour);
      const floodlit = isFloodlit(localHour, toHorizontal(sky.bodies.Sun.apparent)[1]);
      const nightView =
        vantage && ground
          ? nightViewShare(
              townShare(inView, skyline, vantage, buildings),
              floodlit
                ? bridgeSpan(buildings.lights.cables, shiftFrom(vantage, ground, buildings), view)
                : 0,
            )
          : 0;
      // 灯光占得再多，也随天空的亮度逐渐计入，晨昏时曝光才不会骤变
      const washedOut = starsWashedOut(luminance, nightView);
      highlights.push(
        {
          luminance: lit.luminance / WINDOW_HEADROOM,
          share: Math.min(DOMINANT_WINDOWS, lit.share) * washedOut,
          dominantShare: DOMINANT_WINDOWS,
        },
        { luminance: NIGHT_VIEW, share: nightView * washedOut, dominantShare: 1 },
      );
    }
    const { exposure, adapting } = adapt(
      exposureOf(state, luminance, highlights),
      state.strolling,
      now,
    );
    const candidates = brightCometsOn(state.comets.items, Math.round(timeMs / DAY_MS));
    return {
      ...sky,
      ...canvas,
      site,
      view,
      moving: moving || adapting,
      destination: destination && goalOf(viewpoint, destination, canvas),
      shots: state.framing ? shotsIn(host.shots(), state.viewfinder, viewpoint.finder) : null,
      outlook: vantage && ground ? overTerrain(outlook, vantage, ground.levels) : outlook,
      skyline,
      ground,
      vantage,
      snow,
      freshSnow,
      wetness: wetnessOf(state),
      water,
      forest,
      roads: layers.buildings && ground ? state.roads.items : null,
      season: ground ? state.season.items : null,
      waterLevelM:
        water && ground && vantage
          ? waterLevelIn(view, inView, skyline, water, ground, vantage, tideM)
          : null,
      buildings,
      streetLight: layers.lightPollution
        ? streetLight(artificialSky(state)?.(state.place) ?? 0)
        : 0,
      lampsLit: layers.lightPollution
        ? streetLampsLit(toHorizontal(sky.bodies.Sun.apparent)[1])
        : 0,
      timeZone: state.timeZone ?? localZone,
      localHour,
      wind: windOf(state),
      swell: swellOf(state),
      tideM,
      ...lensOf(state, exposure, view, host),
      clearance: [clearance(sky.bodies.Sun, skyline), clearance(sky.bodies.Moon, skyline)],
      unobstructed: [
        unobstructed(sky.bodies.Sun, skyline, buildings),
        unobstructed(sky.bodies.Moon, skyline, buildings),
      ],
      viewing,
      cameraBody,
      exposure,
      shutterS: state.cameraSettings.shutterS,
      whiteBalance: gainsAt(state.whiteBalanceK ?? autoWhiteBalance(luminance)),
      animate: viewing === 'eye' && !reducedMotion.matches,
      reducedMotion: reducedMotion.matches,
      layers,
      milkyWayGain: state.milkyWayGain,
      hiddenHours: state.hiddenHours,
      names: state.names,
      language: state.language,
      comets: layers.comets
        ? cometsNow(candidates, timeMs, latitude, longitude, elevationM)
        : NO_COMETS,
      stations: stationsNow(state.stations.items, timeMs, latitude, longitude, elevationM),
      aurora,
      meteors: layers.meteors ? host.meteors() : null,
      catalog: state.catalog.items,
      selection: state.selection,
      panels: state.panels,
      timeMs,
      now,
    };
  };
}
