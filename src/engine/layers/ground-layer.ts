import {
  AlwaysDepth,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  GreaterDepth,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
} from 'three';
import { fromHorizontal } from '../../core/astro/horizontal.ts';
import { LEVEL_SIZE, LEVELS } from '../../core/terrain/ground-levels.ts';
import type { Skyline } from '../../core/terrain/skyline.ts';
import { createSurfaceNoise, DETAIL_SIZE } from '../../core/terrain/surface-noise.ts';
import { createCloudTops } from '../../core/weather/cloud-tops.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import air from '../shaders/air.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import fragmentShader from '../shaders/ground.frag.glsl?raw';
import vertexShader from '../shaders/ground.vert.glsl?raw';
import groundWeather from '../shaders/ground-weather.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import water from '../shaders/water.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { replaceTexture, stackTexture } from './array-texture.ts';
import { emptyGeometry } from './empty-geometry.ts';
import { createImageryUniforms, IMAGERY_DEFINES, ImageryAtlas } from './ground-imagery.ts';
import {
  createGroundWeather,
  GROUND_WEATHER_DEFINES,
  setGroundWeather,
} from './ground-weather-uniforms.ts';
import {
  createCenters,
  createTerrainUniforms,
  disposeTerrain,
  setCenters,
  setLevels,
  setOutlook,
  setSkyline,
  TERRAIN_DEFINES,
} from './terrain-uniforms.ts';
import { createWaterUniforms, setSeaLevel, setWaves, WATER_DEFINES } from './water-uniforms.ts';

/** 由正下方到天际线的细分数，使网格贴合球面 */
const ROWS = 24;
/** 着色用的网格每这么多个方位并为一条；上缘高出天际线这么多，弧度，足以盖住合并后的弦与弧之差 */
const MERGED = 15;
const COVERING = 0.002;

/** 每个方位一条竖带，从正下方延伸到 top。 */
function createGeometry(top: ArrayLike<number>) {
  const positions = new Float32Array((top.length + 1) * (ROWS + 1) * 3);
  const indices: number[] = [];
  for (let column = 0; column <= top.length; column++) {
    const a = column % top.length;
    for (let row = 0; row <= ROWS; row++) {
      const altitude = -Math.PI / 2 + ((top[a] + Math.PI / 2) * row) / ROWS;
      const i = column * (ROWS + 1) + row;
      positions.set(fromHorizontal((2 * Math.PI * a) / top.length, altitude), i * 3);
      if (column < top.length && row < ROWS)
        indices.push(i, i + 1, i + ROWS + 1, i + ROWS + 1, i + 1, i + ROWS + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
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
function createDetailTexture() {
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

const NO_COVER = Array.from({ length: LEVELS }, () => new Uint8Array(LEVEL_SIZE ** 2));

/** 积雪与水面同样合为一个纹理 */
const createCoverTexture = (snow: FrameState['snow'], water: FrameState['water']) =>
  stackTexture(
    [...(snow?.cover ?? NO_COVER), ...(water?.cover ?? [])],
    LEVEL_SIZE,
    RedFormat,
    UnsignedByteType,
  );

/**
 * 真实地形：网格只给出天际线以下的范围，坡面、积雪、水面、光影与空气透视都由着色器逐像素求得。
 *
 * 分两遍绘制。天际线须按每个方位画，各条竖带在屏幕上往往只有一像素宽，而显卡以 2×2 像素为一组
 * 着色，直接在上面求地面会重复计算三倍以上。因此先用它标出天际线以下的部分，再在宽阔的网格上着色，
 * 只画在标出之处。
 */
export class GroundLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly outline: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly surface: Mesh<BufferGeometry, ShaderMaterial>;
  /** 地形，与建筑共用 */
  readonly terrain = createTerrainUniforms();
  private readonly uniforms = {
    ...this.terrain,
    ...createImageryUniforms(),
    ...createWaterUniforms(),
    covers: { value: null as ReturnType<typeof createCoverTexture> | null },
    snowCenters: createCenters(),
    snowKnown: { value: false },
    ...createGroundWeather(),
    eyeElevation: { value: 0 },
  };
  private skyline: Skyline | null = null;
  private ground: FrameState['ground'] = null;
  /** 现有地形所属的机位；移动后，新地形就绪前仍是原来的 */
  private home: FrameState['site'] | null = null;
  private outlook: FrameState['outlook'] | null = null;
  private snow: FrameState['snow'] = null;
  private water: FrameState['water'] = null;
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
    const surface = new ShaderMaterial({
      ...common,
      defines: {
        ...TERRAIN_DEFINES,
        ...IMAGERY_DEFINES,
        ...WATER_DEFINES,
        ...GROUND_WEATHER_DEFINES,
      },
      fragmentShader: [
        GLSL.clouds,
        GLSL.view,
        terrain,
        daylight,
        air,
        water,
        groundWeather,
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
    this.surface = new Mesh(emptyGeometry('position'), surface);
    this.outline.renderOrder = RENDER_ORDER.skyline;
    this.surface.renderOrder = RENDER_ORDER.ground;
    for (const mesh of [this.outline, this.surface]) {
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
  }

  update(frame: FrameState) {
    const { skyline, snow, water, layers, ground, outlook, site } = frame;
    const { uniforms } = this;
    this.object.visible = layers.ground;
    if (skyline !== this.skyline) {
      this.skyline = skyline;
      this.outline.geometry.dispose();
      this.surface.geometry.dispose();
      this.outline.geometry = createGeometry(skyline.top);
      this.surface.geometry = createGeometry(coverTop(skyline.top));
      setSkyline(uniforms, skyline);
    }
    if (ground && (ground !== this.ground || outlook !== this.outlook))
      setOutlook(uniforms, outlook, ground.levels);
    this.outlook = outlook;
    if (ground !== this.ground) {
      const former = this.ground;
      this.ground = ground;
      this.home = site;
      uniforms.surveyed.value = ground !== null;
      // 只改变高度时，地形与影像往往不变，不必再传一遍
      if (ground && ground.levels !== former?.levels) setLevels(uniforms, ground.levels, site);
      if (ground?.imagery !== former?.imagery) this.replaceImagery(ground, site);
      if (snow) setCenters(uniforms.snowCenters, snow.windows, site);
      if (water) setCenters(uniforms.waterCenters, water.windows, site);
    }
    if (snow !== this.snow || water !== this.water) {
      this.snow = snow;
      this.water = water;
      uniforms.snowKnown.value = snow !== null;
      uniforms.waterKnown.value = water !== null;
      replaceTexture(uniforms.covers, snow || water ? createCoverTexture(snow, water) : null);
      if (snow && this.home) setCenters(uniforms.snowCenters, snow.windows, this.home);
      if (water && this.home) setCenters(uniforms.waterCenters, water.windows, this.home);
    }
    if (!ground) return false;
    const { groundElevationM } = ground.levels[0];
    uniforms.eyeElevation.value = groundElevationM + outlook.eyeHeightM;
    setGroundWeather(uniforms, frame);
    if (!water) return false;
    // 着色器遇水就画，因此无论画面中有没有水都要写入
    setSeaLevel(uniforms, frame.tideM, groundElevationM, outlook.eyeHeightM);
    setWaves(uniforms, frame);
    return layers.ground && frame.waterLevelM !== null && frame.animate;
  }

  private replaceImagery(ground: FrameState['ground'], site: FrameState['site']) {
    const { imagery: former, invalidate, report, uniforms } = this;
    this.imagery =
      ground && new ImageryAtlas(uniforms, ground.imagery, site, { invalidate, report }, former);
    former?.dispose();
    if (!ground) report(null);
  }

  dispose() {
    for (const mesh of [this.outline, this.surface]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.imagery?.dispose();
    this.uniforms.covers.value?.dispose();
    this.uniforms.roughSurface.value.dispose();
    this.uniforms.detail.value?.dispose();
    disposeTerrain(this.uniforms);
  }
}
