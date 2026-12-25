import {
  CustomBlending,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  OneFactor,
  RepeatWrapping,
  SrcAlphaFactor,
  type Texture,
  Vector2,
  Vector3,
} from 'three';
import { isWithinSlab } from '../../core/photometry/clouds.ts';
import { NOISE_SIZE } from '../../core/weather/cloud-noise.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import clouds from '../shaders/clouds.frag.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { placeholder } from './map-texture.ts';

/** 数值经过均衡，取中间值时，云量过半的连成均匀的一层，其余看不见 */
const SHAPELESS = 128;

/** 不能生成时 onLoad 得到 null */
function loadNoise(onLoad: (texture: Texture | null) => void) {
  const worker = new Worker(new URL('../cloud-noise.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.onerror = (event) => {
    console.warn('云的形状未能生成，画成均匀的一层', event.message);
    onLoad(null);
  };
  worker.onmessage = ({ data }: MessageEvent<Uint8Array<ArrayBuffer>>) => {
    worker.terminate();
    const texture = new DataTexture(data, NOISE_SIZE, NOISE_SIZE);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    onLoad(texture);
  };
  return worker;
}

/** 按预报的云量绘制三层云，遮住天体并受日月与灯光照亮。 */
export class CloudsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;
  private noise: Worker | null = null;
  private loaded = false;

  constructor(
    shared: SkyUniforms,
    private readonly invalidate: () => void,
  ) {
    this.object = createFullscreenMesh({
      fragmentShader: `${GLSL.view}\n${GLSL.clouds}\n${clouds}`,
      uniforms: {
        ...shared,
        cloudNoise: { value: placeholder([SHAPELESS, SHAPELESS, SHAPELESS]) as Texture },
        cloudCover: { value: new Vector3() },
        immersed: { value: false },
        cloudDrift: { value: [new Vector2(), new Vector2(), new Vector2()] },
      },
      // 先按透过率压暗后方，再加上云自身的光
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: SrcAlphaFactor,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.clouds;
  }

  /** 首次需要时才生成形状。返回能否画出：形状已有，着色器也已编好而加入场景 */
  prepare() {
    this.noise ??= loadNoise(this.receive);
    return this.loaded && this.object.parent !== null;
  }

  update({ weather, sky: { clouds } }: FrameState) {
    this.object.visible = weather !== null;
    if (!weather || !clouds) return false;
    const { cloudCover, cloudDrift, immersed } = this.object.material.uniforms;
    cloudCover.value.set(...clouds.cover);
    immersed.value = isWithinSlab(clouds.slab);
    weather.drift.forEach((offset, layer) => {
      cloudDrift.value[layer].set(...offset);
    });
    return false;
  }

  private readonly receive = (texture: Texture | null) => {
    if (texture) this.object.material.uniforms.cloudNoise.value = texture;
    this.loaded = true;
    this.invalidate();
  };

  dispose() {
    this.noise?.terminate();
    this.object.material.uniforms.cloudNoise.value.dispose();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
