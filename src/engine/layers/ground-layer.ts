import {
  AlwaysDepth,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
} from 'three';
import { fromHorizontal } from '../../core/astro/horizontal.ts';
import { LEVEL_SIZE, LEVELS } from '../../core/terrain/ground-levels.ts';
import { RELIEF_ROWS, type Skyline } from '../../core/terrain/skyline.ts';
import { createSurfaceNoise, DETAIL_SIZE } from '../../core/terrain/surface-noise.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import daylight from '../shaders/daylight.glsl?raw';
import fragmentShader from '../shaders/ground.frag.glsl?raw';
import vertexShader from '../shaders/ground.vert.glsl?raw';
import scattering from '../shaders/scattering.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import water from '../shaders/water.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { replaceTexture, stackTexture } from './array-texture.ts';
import { emptyGeometry } from './empty-geometry.ts';
import { createImageryUniforms, IMAGERY_DEFINES, ImageryAtlas } from './ground-imagery.ts';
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

/** 脚下到最近地面、最近地面到天际线各自的细分数，使网格贴合球面 */
const FOOT_ROWS = 14;
const RELIEF_SEGMENTS = 10;
const ROWS = FOOT_ROWS + RELIEF_SEGMENTS + 1;

/** 每个方位一条竖带，从正下方延伸到天际线。 */
function createGeometry({ azimuthCount, foot, top }: Skyline) {
  const columns = azimuthCount + 1;
  const positions = new Float32Array(columns * ROWS * 3);
  const uvs = new Float32Array(columns * ROWS * 2);
  const indices: number[] = [];
  for (let column = 0; column < columns; column++) {
    const a = column % azimuthCount;
    const azimuth = (2 * Math.PI * a) / azimuthCount;
    for (let row = 0; row < ROWS; row++) {
      const v = Math.max(0, row - FOOT_ROWS) / RELIEF_SEGMENTS;
      const altitude =
        row < FOOT_ROWS
          ? -Math.PI / 2 + ((foot[a] + Math.PI / 2) * row) / FOOT_ROWS
          : foot[a] + v * (top[a] - foot[a]);
      const i = column * ROWS + row;
      positions.set(fromHorizontal(azimuth, altitude), i * 3);
      // 对准首末两行的像素中心，使脚下只取到最近的地面
      uvs.set([(column + 0.5) / azimuthCount, (0.5 + v * (RELIEF_ROWS - 1)) / RELIEF_ROWS], i * 2);
      if (column < azimuthCount && row < ROWS - 1)
        indices.push(i, i + 1, i + ROWS, i + ROWS, i + 1, i + ROWS + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function createDetailTexture() {
  const texture = new DataTexture(createSurfaceNoise(), DETAIL_SIZE, DETAIL_SIZE);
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

/** 积雪与水面合为一个纹理：WebGL 只保证 16 个纹理可用 */
const createCoverTexture = (snow: FrameState['snow'], water: FrameState['water']) =>
  stackTexture(
    [...(snow?.cover ?? NO_COVER), ...(water?.cover ?? [])],
    LEVEL_SIZE,
    RedFormat,
    UnsignedByteType,
  );

/** 真实地形：网格只给出天际线以下的范围，坡面、积雪、水面、光影与空气透视都由着色器逐像素求得。 */
export class GroundLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  /** 地形，与建筑共用 */
  readonly terrain = createTerrainUniforms();
  private readonly uniforms = {
    ...this.terrain,
    ...createImageryUniforms(),
    ...createWaterUniforms(),
    covers: { value: null as ReturnType<typeof createCoverTexture> | null },
    snowCenters: createCenters(),
    snowKnown: { value: false },
    detail: { value: createDetailTexture() },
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
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: { ...TERRAIN_DEFINES, ...IMAGERY_DEFINES, ...WATER_DEFINES },
      vertexShader,
      fragmentShader: [
        GLSL.skyBrightness,
        scattering,
        GLSL.view,
        terrain,
        daylight,
        water,
        fragmentShader,
      ].join('\n'),
      uniforms: { ...shared, ...this.uniforms },
      side: DoubleSide,
      transparent: true, // 与其他图层一起按 renderOrder 排序
      // 自身不受遮挡，只为建筑留下远近
      depthFunc: AlwaysDepth,
    });
    this.object = new Mesh(emptyGeometry('position', 'uv'), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.ground;
  }

  update(frame: FrameState) {
    const { skyline, snow, water, layers, ground, outlook, site } = frame;
    const { uniforms } = this;
    this.object.visible = layers.ground;
    if (skyline !== this.skyline) {
      this.skyline = skyline;
      this.object.geometry.dispose();
      this.object.geometry = createGeometry(skyline);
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
    if (!water || !ground) return false;
    // 着色器遇水就画，因此无论画面中有没有水都要写入
    setSeaLevel(uniforms, frame.tideM, ground.levels[0].groundElevationM, outlook.eyeHeightM);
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
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.imagery?.dispose();
    this.uniforms.covers.value?.dispose();
    this.uniforms.roughSurface.value.dispose();
    this.uniforms.detail.value.dispose();
    disposeTerrain(this.uniforms);
  }
}
