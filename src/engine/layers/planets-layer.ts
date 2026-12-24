import { galileanMoons } from '../../core/astro/ephemeris.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import { magnitudeToIlluminance } from '../../core/photometry/units.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { PLANET_COLORS, PLANET_IDS } from './planet-colors.ts';
import { discWeight } from './planet-disc-layer.ts';
import { PointsLayer } from './points-layer.ts';

const GALILEAN_COUNT = 4;
const COUNT = PLANET_IDS.length + GALILEAN_COUNT;

/** 看起来仍是光点的行星，以及木星的伽利略卫星。放大后行星由 PlanetDiscLayer 接替。 */
export class PlanetsLayer extends PointsLayer {
  /** 行星有视圆面，光点不闪烁 */
  protected override readonly twinkles = false;

  constructor(shared: SkyUniforms) {
    const vectors = () => new Float32Array(COUNT * 3);
    super(
      { count: COUNT, directions: vectors(), illuminances: vectors() },
      RENDER_ORDER.planets,
      shared,
    );
  }

  protected weight({ layers }: FrameState) {
    return layers.stars ? 1 : 0;
  }

  override update(frame: FrameState) {
    const { direction, illuminance } = this.object.geometry.attributes;
    const place = (i: number, at: Vec3, magnitude: number, color: Vec3, share = 1) => {
      const total = magnitudeToIlluminance(magnitude) * share;
      direction.setXYZ(i, ...at);
      illuminance.setXYZ(i, color[0] * total, color[1] * total, color[2] * total);
    };
    PLANET_IDS.forEach((id, i) => {
      const body = frame.bodies[id];
      const share = 1 - discWeight(body, frame.view);
      place(i, body.direction, body.magnitude, PLANET_COLORS[id], share);
    });
    galileanMoons(frame.timeMs, frame.bodies.Jupiter).forEach((moon, i) => {
      place(PLANET_IDS.length + i, moon.direction, moon.magnitude, PLANET_COLORS.Jupiter);
    });
    direction.needsUpdate = true;
    illuminance.needsUpdate = true;
    return super.update(frame);
  }
}
