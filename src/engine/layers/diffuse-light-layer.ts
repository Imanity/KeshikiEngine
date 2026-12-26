import {
  CustomBlending,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Matrix3,
  OneFactor,
  RedFormat,
  RGBAFormat,
  type Texture,
} from 'three';
import { ECLIPTIC } from '../../core/astro/ecliptic.ts';
import { rotate } from '../../core/math/mat3.ts';
import { toLonLat } from '../../core/math/vec3.ts';
import {
  ZODIACAL_LATITUDES,
  ZODIACAL_LONGITUDES,
  ZODIACAL_LUMINANCE,
} from '../../core/photometry/zodiacal-light.ts';
import type { LoadStatus } from '../../state/scene.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import diffuseLight from '../shaders/diffuse-light.frag.glsl?raw';
import zodiacalLight from '../shaders/zodiacal-light.glsl?raw';
import { GLSL, type SkyUniforms, setRows } from '../sky-uniforms.ts';
import { loadMapTexture, placeholder } from './map-texture.ts';

/** 贴图到达后淡入，避免银河突然出现 */
const FADE_MS = 800;
/** uniform 名、贴图文件与像素格式。文件由 tools/ 中的 build-milky-way、build-survey-maps 与 build-h-alpha 生成 */
const MAPS = [
  ['milkyWay', 'milky-way.jpg', RGBAFormat],
  ['faintStars', 'faint-stars.jpg', RGBAFormat],
  ['nebulae', 'nebulae.jpg', RGBAFormat],
  ['hAlpha', 'h-alpha.jpg', RedFormat],
] as const;

/** 存自然对数，插值更准确，也避免半精度下溢 */
export function createZodiacalTable() {
  const data = Uint16Array.from(ZODIACAL_LUMINANCE, (value) =>
    DataUtils.toHalfFloat(Math.log(value)),
  );
  const [columns, rows] = [ZODIACAL_LATITUDES.length, ZODIACAL_LONGITUDES.length];
  const texture = new DataTexture(data, columns, rows, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}

/** 大气外的弥散光：银河（未单独绘制的恒星之和）、发射星云与黄道光。不随缩放淡出，见 D12。 */
export class DiffuseLightLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;
  private loadedAt: number | null = null;
  private disposed = false;

  /** 底图较大，等 after 完成后才开始载入 */
  constructor(
    shared: SkyUniforms,
    after: Promise<void>,
    private readonly report: (status: LoadStatus) => void,
    private readonly onProgress: (fraction: number | null) => void,
  ) {
    this.object = createFullscreenMesh({
      fragmentShader: `${GLSL.hAlpha}\n${GLSL.view}\n${GLSL.atmosphere}\n${zodiacalLight}\n${diffuseLight}`,
      uniforms: {
        ...shared,
        faintStars: { value: placeholder([0, 0, 0]) as Texture },
        nebulae: { value: placeholder([0, 0, 0]) as Texture },
        zodiacalTable: { value: createZodiacalTable() },
        ecliptic: { value: setRows(new Matrix3(), ECLIPTIC) },
        sunLongitude: { value: 0 },
      },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.diffuseLight;
    void after.then(() => this.load());
  }

  private async load() {
    if (this.disposed) return;
    let arrived = 0;
    this.onProgress(0);
    try {
      const textures = await Promise.all(
        MAPS.map(async ([, file, format]) => {
          const texture = await loadMapTexture(file, { format });
          if (!this.disposed) this.onProgress(++arrived / MAPS.length);
          return texture;
        }),
      );
      const { uniforms } = this.object.material;
      MAPS.forEach(([name], i) => {
        uniforms[name].value.dispose();
        uniforms[name].value = textures[i];
      });
      if (this.disposed) return this.dispose();
      this.loadedAt = performance.now();
      this.report('ready');
    } catch (error) {
      console.warn('银河底图加载失败，只显示恒星', error);
      if (!this.disposed) this.report('unavailable');
    }
    if (!this.disposed) this.onProgress(null);
  }

  update({ bodies, layers, milkyWayGain, now }: FrameState) {
    const { uniforms } = this.object.material;
    const progress = this.loadedAt === null ? 0 : Math.min(1, (now - this.loadedAt) / FADE_MS);
    uniforms.milkyWayWeight.value = layers.milkyWay ? milkyWayGain * Math.max(0, progress) : 0;
    uniforms.sunLongitude.value = toLonLat(rotate(ECLIPTIC, bodies.Sun.direction))[0];
    return this.loadedAt !== null && progress < 1;
  }

  dispose() {
    this.disposed = true;
    for (const [name] of MAPS) this.object.material.uniforms[name].value.dispose();
    this.object.material.uniforms.zodiacalTable.value.dispose();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
