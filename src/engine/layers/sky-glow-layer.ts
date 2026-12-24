import { CustomBlending, OneFactor } from 'three';
import type { Skyglow } from '../../core/photometry/light-pollution.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import skyGlow from '../shaders/sky-glow.frag.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { emptyTable, tableTexture } from './map-texture.ts';

/** 天空自身的亮度：日光与月光散射、气辉、光污染。叠加在天体之上，因此白天自然看不到星星。 */
export class SkyGlowLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;
  private skyglow: Skyglow | null = null;

  constructor(private readonly shared: SkyUniforms) {
    this.object = createFullscreenMesh({
      fragmentShader: `${GLSL.view}\n${GLSL.skyBrightness}\n${skyGlow}`,
      uniforms: { ...shared },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.skyGlow;
  }

  update({ sky: { skyglow } }: FrameState) {
    if (skyglow !== this.skyglow) {
      this.skyglow = skyglow;
      this.disposeTables();
      this.shared.skyglow.value = skyglow ? tableTexture(skyglow.sky) : emptyTable();
      this.shared.overcastGlow.value = skyglow ? tableTexture(skyglow.overcast) : emptyTable();
    }
    return false;
  }

  private disposeTables() {
    this.shared.skyglow.value.dispose();
    this.shared.overcastGlow.value.dispose();
  }

  dispose() {
    this.disposeTables();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
