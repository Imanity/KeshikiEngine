import {
  AlwaysDepth,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  DoubleSide,
  GLSL3,
  GreaterDepth,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
} from 'three';
import { fromHorizontal } from '../../core/astro/horizontal.ts';
import { KIND_SHIFT, ROAD_REACH_M, WIDTH_STEPS_PER_M } from '../../core/roads/road-map.ts';
import { eastNorthOf } from '../../core/terrain/geodesy.ts';
import { metersPerPixel } from '../../core/terrain/mercator.ts';
import type { Skyline } from '../../core/terrain/skyline.ts';
import { createSurfaceNoise, DETAIL_SIZE } from '../../core/terrain/surface-noise.ts';
import { createCloudTops } from '../../core/weather/cloud-tops.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer, type Vantage } from '../frame.ts';
import air from '../shaders/air.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import fragmentShader from '../shaders/ground.frag.glsl?raw';
import vertexShader from '../shaders/ground.vert.glsl?raw';
import groundWeather from '../shaders/ground-weather.glsl?raw';
import lamps from '../shaders/lamps.glsl?raw';
import seasonal from '../shaders/season.glsl?raw';
import snowfall from '../shaders/snow.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import underTrees from '../shaders/under-trees.glsl?raw';
import water from '../shaders/water.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { setLayers } from './array-texture.ts';
import { emptyGeometry } from './empty-geometry.ts';
import { createImageryUniforms, IMAGERY_DEFINES, ImageryAtlas } from './ground-imagery.ts';
import { setGroundWeather } from './ground-weather-uniforms.ts';
import { createRoadUniforms, ROAD_DEFINES } from './road-uniforms.ts';
import { createSeasonUniforms, placeSeason, SEASON_DEFINES, setSeason } from './season-uniforms.ts';
import { COVER_LAYERS, createSnowUniforms, SNOW_DEFINES } from './snow-uniforms.ts';
import {
  createTerrainUniforms,
  disposeTerrain,
  setCenters,
  setLevels,
  setSkyline,
  setVantage,
  TERRAIN_DEFINES,
} from './terrain-uniforms.ts';
import { createWaterUniforms, setSeaLevel, setWaves, WATER_DEFINES } from './water-uniforms.ts';

/** 由正下方到天际线的细分数，使网格贴合球面 */
const ROWS = 24;
/** 着色用的网格每这么多个方位并为一条；上缘高出天际线这么多，弧度，足以盖住合并后的弦与弧之差 */
const MERGED = 15;
const COVERING = 0.002;

/** 走出这么远后细纹重新铺起，米；再远则单精度分不清最短的水波 */
const FARTHEST_TRAVEL_M = 5_000;

/** columns 条竖带的顶点如何连成三角形 */
function createIndices(columns: number) {
  const indices = new Uint32Array(columns * ROWS * 6);
  let at = 0;
  for (let column = 0; column < columns; column++)
    for (let row = 0; row < ROWS; row++) {
      const i = column * (ROWS + 1) + row;
      for (const step of [0, 1, ROWS + 1, ROWS + 1, 1, ROWS + 2]) indices[at++] = i + step;
    }
  return indices;
}

/**
 * 每个方位一条竖带，从正下方延伸到 top。行走时每秒要换几次，因此只更新顶点；
 * 方位的数目与原来不同时才重建
 */
function shapeStrips(geometry: BufferGeometry, top: ArrayLike<number>) {
  const count = (top.length + 1) * (ROWS + 1);
  if (geometry.getAttribute('position').count !== count) {
    geometry.dispose();
    geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * count), 3));
    geometry.setIndex(new BufferAttribute(createIndices(top.length), 1));
  }
  const position = geometry.getAttribute('position');
  const positions = position.array as Float32Array;
  let at = 0;
  for (let column = 0; column <= top.length; column++) {
    const a = column % top.length;
    const [east, north] = fromHorizontal((2 * Math.PI * a) / top.length, 0);
    for (let row = 0; row <= ROWS; row++) {
      const altitude = -Math.PI / 2 + ((top[a] + Math.PI / 2) * row) / ROWS;
      const level = Math.cos(altitude);
      positions[at++] = east * level;
      positions[at++] = north * level;
      positions[at++] = Math.sin(altitude);
    }
  }
  position.needsUpdate = true;
  return geometry;
}

/** 合并后各条竖带的上缘，处处不低于天际线 */
function coverTop(top: Float32Array) {
  const peaks = Array.from({ length: Math.ceil(top.length / MERGED) }, (_, strip) => {
    const own = Array.from(
      { length: MERGED + 1 },
      (_, i) => top[(strip * MERGED + i) % top.length],
    );
    return Math.max(...own);
  });
  return peaks.map((peak, i) =>
    Math.min(Math.PI / 2, Math.max(peak, peaks[(i || peaks.length) - 1]) + COVERING),
  );
}

/** 地表的细节与云顶的起伏合为一个纹理：WebGL 只保证 16 个纹理可用 */
export function createDetailTexture() {
  const pixels = createSurfaceNoise();
  createCloudTops(DETAIL_SIZE).forEach((value, i) => {
    pixels[i * 4 + 3] = value;
  });
  const texture = new DataTexture(pixels, DETAIL_SIZE, DETAIL_SIZE);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

const SURFACE_DEFINES = {
  ...ROAD_DEFINES,
  ROAD_REACH_M: ROAD_REACH_M.toFixed(1),
  WIDTH_STEPS_PER_M: WIDTH_STEPS_PER_M.toFixed(1),
  KIND_SHIFT,
};

/**
 * 真实地形：网格只给出天际线以下的范围，坡面、积雪、水面、光影与空气透视都由着色器逐像素求得。
 *
 * 分两遍绘制。天际线须按每个方位画，各条竖带在屏幕上往往只有一像素宽，而显卡以 2×2 像素为一组
 * 着色，直接在上面求地面会重复计算三倍以上。因此先用它标出天际线以下的部分，再在宽阔的网格上着色，
 * 只画在标出之处。
 *
 * 完整的着色器在 Windows 上首次编译需要十几秒，因此先用略去岸的倒影与山脊平滑的草稿画出山形，
 * 编好后再换上，见 refine。
 */
export class GroundLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly outline: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly surface: Mesh<BufferGeometry, ShaderMaterial>;
  /** 完整的着色器 */
  private readonly finished: ShaderMaterial;
  /** 地形，与建筑共用 */
  readonly terrain = createTerrainUniforms();
  /** 积雪，与屋顶共用 */
  readonly snowfall = createSnowUniforms();
  /** 道路与路灯，与墙脚共用 */
  readonly roadway = createRoadUniforms();
  /** 地面所用的全部，树林也要用到其中的多数 */
  readonly uniforms = {
    ...this.terrain,
    ...this.snowfall,
    ...this.roadway,
    ...createImageryUniforms(),
    ...createSeasonUniforms(),
    ...createWaterUniforms(),
    travelled: { value: new Vector2() },
    wooded: { value: false },
  };
  private skyline: Skyline | null = null;
  private ground: FrameState['ground'] = null;
  private vantage: Vantage | null = null;
  private snow: FrameState['snow'] = null;
  private water: FrameState['water'] = null;
  private roads: FrameState['roads'] = null;
  private season: FrameState['season'] = null;
  private imagery: ImageryAtlas | null = null;

  constructor(
    shared: SkyUniforms,
    private readonly invalidate: () => void,
    private readonly report: (imageryFraction: number | null) => void,
  ) {
    this.terrain.detail.value = createDetailTexture();
    const common = { glslVersion: GLSL3, vertexShader, side: DoubleSide };
    const outline = new ShaderMaterial({
      ...common,
      fragmentShader: 'void main() { gl_FragDepth = 0.0; }',
      transparent: true, // 与其他图层一起按 renderOrder 排序
      colorWrite: false,
      depthFunc: AlwaysDepth,
    });
    const surface = (extra: Record<string, boolean>) =>
      new ShaderMaterial({
        ...common,
        defines: {
          ...extra,
          ...TERRAIN_DEFINES,
          ...IMAGERY_DEFINES,
          ...WATER_DEFINES,
          ...SURFACE_DEFINES,
          ...SNOW_DEFINES,
          ...SEASON_DEFINES,
        },
        fragmentShader: [
          GLSL.clouds,
          GLSL.view,
          terrain,
          daylight,
          underTrees,
          air,
          water,
          groundWeather,
          snowfall,
          lamps,
          seasonal,
          fragmentShader,
        ].join('\n'),
        uniforms: { ...shared, ...this.uniforms },
        // 没入低云的山逐渐透出身后天空中的云
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        transparent: true,
        // 标出之处的深度为 0，其余为 1；画上后留下真实的远近，供建筑比较
        depthFunc: GreaterDepth,
      });
    this.outline = new Mesh(emptyGeometry('position'), outline);
    this.surface = new Mesh(emptyGeometry('position'), surface({ DRAFT: true }));
    this.finished = surface({});
    this.outline.renderOrder = RENDER_ORDER.skyline;
    this.surface.renderOrder = RENDER_ORDER.ground;
    for (const mesh of [this.outline, this.surface]) {
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  /** 由草稿换成完整的着色器；compile 在后台编译所给的物体 */
  async refine(compile: (object: Object3D) => Promise<unknown>) {
    await compile(new Mesh(emptyGeometry('position'), this.finished));
    this.surface.material.dispose();
    this.surface.material = this.finished;
  }

  update(frame: FrameState) {
    const { skyline, snow, water, roads, season, layers, ground, outlook, vantage } = frame;
    const { uniforms } = this;
    this.object.visible = layers.ground;
    if (skyline !== this.skyline) {
      this.skyline = skyline;
      this.outline.geometry = shapeStrips(this.outline.geometry, skyline.top);
      this.surface.geometry = shapeStrips(this.surface.geometry, coverTop(skyline.top));
      setSkyline(uniforms, skyline);
    }
    if (ground !== this.ground) {
      const former = this.ground;
      this.ground = ground;
      uniforms.surveyed.value = ground !== null;
      // 走开几步或改变高度时，地形与影像往往不变，不必再传一遍
      if (ground && ground.surface !== former?.surface) setLevels(uniforms, ground.surface);
      uniforms.wooded.value = ground?.forest != null;
      if (ground?.forest && ground.forest !== former?.forest)
        setLayers(uniforms.covers.value, COVER_LAYERS.closeness, [ground.forest.closeness]);
      if (ground?.imagery !== former?.imagery) this.replaceImagery(ground, vantage);
    }
    if (snow !== this.snow) {
      setLayers(uniforms.covers.value, COVER_LAYERS.snow, snow?.cover);
      setLayers(uniforms.covers.value, COVER_LAYERS.fallen, snow?.fallen);
    }
    if (water !== this.water) setLayers(uniforms.covers.value, COVER_LAYERS.water, water?.cover);
    if (roads !== this.roads) {
      const layers = roads?.levels.flatMap((level) => [
        level.kinds,
        level.distances,
        level.remainders,
        level.lampLight,
      ]);
      setLayers(uniforms.covers.value, COVER_LAYERS.roads, layers);
    }
    if (season !== this.season) setSeason(uniforms, season);
    [this.snow, this.water, this.roads, this.season] = [snow, water, roads, season];
    uniforms.snowKnown.value = snow !== null;
    uniforms.waterKnown.value = water !== null;
    uniforms.roadsKnown.value = roads !== null;
    uniforms.seasonKnown.value = season !== null;
    if (!ground || !vantage) return false;
    const { latitude, longitude, eyeLevelM } = vantage;
    setVantage(uniforms, vantage, outlook, ground.surface);
    this.imagery?.setHome(uniforms, latitude, longitude);
    if (snow) setCenters(uniforms.snowCenters, snow.windows, vantage);
    if (water) setCenters(uniforms.waterCenters, water.windows, vantage);
    if (season) placeSeason(uniforms, season, vantage);
    if (roads) {
      const windows = roads.levels.map(({ window }) => window);
      setCenters(uniforms.roadCenters, windows, vantage);
      uniforms.roadSpacing.value = metersPerPixel(latitude, windows[0].zoom);
    }
    this.travelTo(vantage);
    const eyeElevationM = ground.levels[0].groundElevationM + eyeLevelM;
    uniforms.eyeElevation.value = eyeElevationM;
    setGroundWeather(uniforms, frame);
    if (!water) return false;
    // 着色器遇水就画，因此无论画面中有没有水都要写入
    setSeaLevel(uniforms, frame.tideM, eyeElevationM, outlook.eyeHeightM);
    setWaves(uniforms, frame);
    return layers.ground && frame.waterLevelM !== null && frame.animate;
  }

  /** 记下走过的路，地面的细纹与水波才留在原处，不随人移动；去往远处时重新算起 */
  private travelTo(vantage: Vantage) {
    const { travelled } = this.uniforms;
    const [east, north] = this.vantage ? eastNorthOf(this.vantage)(vantage) : [0, 0];
    this.vantage = vantage;
    travelled.value.x += east;
    travelled.value.y += north;
    if (travelled.value.length() > FARTHEST_TRAVEL_M) travelled.value.set(0, 0);
  }

  private replaceImagery(ground: FrameState['ground'], vantage: Vantage | null) {
    const { imagery: former, invalidate, report, uniforms } = this;
    this.imagery =
      ground &&
      vantage &&
      new ImageryAtlas(uniforms, ground.imagery, vantage, { invalidate, report }, former);
    former?.dispose();
    if (!ground) report(null);
  }

  dispose() {
    for (const mesh of [this.outline, this.surface]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.finished.dispose();
    this.imagery?.dispose();
    this.uniforms.covers.value.dispose();
    this.uniforms.roughSurface.value.dispose();
    this.uniforms.detail.value?.dispose();
    disposeTerrain(this.uniforms);
  }
}
