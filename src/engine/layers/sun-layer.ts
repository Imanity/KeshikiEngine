import type { IUniform } from 'three';
import { fullDiscLuminance } from '../../core/photometry/discs.ts';
import type { SkyBody } from '../../core/photometry/sky-state.ts';
import { DISC_LIMIT } from '../disc-glare.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import fragmentShader from '../shaders/sun.frag.glsl?raw';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { DiscLayer } from './disc-layer.ts';

export class SunLayer extends DiscLayer {
  constructor(shared: SkyUniforms) {
    super(
      'Sun',
      {
        fragmentShader,
        defines: { DISC_LIMIT: DISC_LIMIT.toFixed(1) },
        uniforms: { fullLuminance: { value: 0 } },
        renderOrder: RENDER_ORDER.sun,
        extent: 1.2,
      },
      shared,
    );
  }

  protected updateDisc(
    { layers }: FrameState,
    { magnitude, angularRadius }: SkyBody,
    uniforms: Record<string, IUniform>,
  ) {
    this.object.visible = layers.sun;
    uniforms.fullLuminance.value = fullDiscLuminance(magnitude, angularRadius, 1);
  }
}
