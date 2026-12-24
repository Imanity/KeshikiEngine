import { type IUniform, Vector3 } from 'three';
import { bodyOrientation } from '../../core/astro/ephemeris.ts';
import { rotate } from '../../core/math/mat3.ts';
import { dot } from '../../core/math/vec3.ts';
import type { ViewFrame } from '../../core/optics/projection.ts';
import { fullDiscLuminance, lambertPhase } from '../../core/photometry/discs.ts';
import type { SkyBody } from '../../core/photometry/sky-state.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import fragmentShader from '../shaders/planet.frag.glsl?raw';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { DiscLayer, directionToSun } from './disc-layer.ts';
import { PLANET_COLORS, type PlanetId } from './planet-colors.ts';

/** 两极扁率，Archinal 等 2018；其余行星可忽略 */
const FLATTENING: Partial<Record<PlanetId, number>> = {
  Mars: 0.0059,
  Jupiter: 0.0649,
  Saturn: 0.098,
  Uranus: 0.0229,
  Neptune: 0.0171,
};

/** 土星环各环按亮度加权的面积，以土星圆面面积为单位；半径见 shaders/planet.frag.glsl */
const RING_AREA =
  0.1 * (1.527 ** 2 - 1.239 ** 2) + (1.951 ** 2 - 1.527 ** 2) + 0.6 * (2.27 ** 2 - 2.027 ** 2);

/** 朗伯球正对太阳时，中心亮度与圆面平均亮度之比 */
const CENTER_TO_MEAN = 1.5;

/** 视半径由 FADE_START 增大到 FADE_END 像素时，从点光源过渡到圆面 */
const [FADE_START, FADE_END] = [1.5, 3];

/** 圆面的不透明度；其余部分由点光源承担，总亮度不变 */
export const discWeight = ({ angularRadius }: SkyBody, { pixelAngle }: ViewFrame) =>
  Math.min(1, Math.max(0, (angularRadius / pixelAngle - FADE_START) / (FADE_END - FADE_START)));

/** 行星圆面：相位、扁率与土星环。 */
export class PlanetDiscLayer extends DiscLayer {
  constructor(
    protected override readonly id: PlanetId,
    shared: SkyUniforms,
  ) {
    super(
      id,
      {
        fragmentShader,
        uniforms: {
          fullLuminance: { value: new Vector3() },
          opacity: { value: 0 },
          lightDirection: { value: new Vector3() },
          pole: { value: new Vector3() },
          flattening: { value: FLATTENING[id] ?? 0 },
          ringed: { value: id === 'Saturn' },
        },
        renderOrder: RENDER_ORDER.planetDiscs,
        extent: id === 'Saturn' ? 2.4 : 1.2,
      },
      shared,
    );
  }

  protected updateDisc(frame: FrameState, planet: SkyBody, uniforms: Record<string, IUniform>) {
    const { bodies, celestial, layers, timeMs, view } = frame;
    const opacity = layers.stars ? discWeight(planet, view) : 0;
    this.object.visible = opacity > 0;
    if (!this.object.visible) return;
    const [, , pole] = bodyOrientation(this.id, timeMs, planet.distanceAu);
    const ringArea = uniforms.ringed.value ? RING_AREA * Math.abs(dot(pole, planet.direction)) : 0;
    const area = lambertPhase(planet.phaseAngle) + CENTER_TO_MEAN * ringArea;
    const mean = fullDiscLuminance(planet.magnitude, planet.angularRadius, area);
    uniforms.fullLuminance.value
      .set(...PLANET_COLORS[this.id])
      .multiplyScalar(CENTER_TO_MEAN * mean);
    uniforms.opacity.value = opacity;
    uniforms.lightDirection.value.set(...rotate(celestial, directionToSun(planet, bodies.Sun)));
    uniforms.pole.value.set(...rotate(celestial, pole));
  }
}
