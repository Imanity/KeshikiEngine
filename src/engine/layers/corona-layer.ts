import type { IUniform } from 'three';
import { CORONA, fullDiscLuminance } from '../../core/photometry/discs.ts';
import type { SkyBody } from '../../core/photometry/sky-state.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import fragmentShader from '../shaders/corona.frag.glsl?raw';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { DiscLayer } from './disc-layer.ts';

/** 画到这么多个日面半径处；更远的日冕已不到全食时天空的一成 */
const EXTENT = 16;
const TERMS = CORONA.map(([c, power]) => `vec2(${c.toFixed(4)}, ${power.toFixed(1)})`);

/** 日冕，只在日食时画出：其余时候远不及太阳近旁的天空明亮。 */
export class CoronaLayer extends DiscLayer {
  constructor(shared: SkyUniforms) {
    super(
      'Sun',
      {
        fragmentShader,
        defines: {
          EXTENT: EXTENT.toFixed(1),
          CORONA: `vec2[${TERMS.length}](${TERMS.join(', ')})`,
        },
        uniforms: { fullLuminance: { value: 0 } },
        renderOrder: RENDER_ORDER.corona,
        extent: EXTENT,
      },
      shared,
    );
  }

  protected updateDisc(
    { sky, layers }: FrameState,
    { magnitude, angularRadius }: SkyBody,
    uniforms: Record<string, IUniform>,
  ) {
    this.object.visible = layers.sun && sky.moonShadow !== null;
    uniforms.fullLuminance.value = fullDiscLuminance(magnitude, angularRadius, 1);
  }
}
