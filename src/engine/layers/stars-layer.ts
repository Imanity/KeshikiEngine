import type { StarCatalog } from '../../core/astro/star-tile.ts';
import { combine, dot, type Vec3 } from '../../core/math/vec3.ts';
import { DSS_HALO } from '../../core/photometry/dss.ts';
import { luminanceOf, magnitudeToIlluminance } from '../../core/photometry/units.ts';
import { type FrameState, RENDER_ORDER, visibleSky } from '../frame.ts';
import { MAX_HALOS, type SkyUniforms } from '../sky-uniforms.ts';
import { PointsLayer } from './points-layer.ts';

/** 更暗的星在底片上的光晕小于 0.06° */
const HALO_LIMIT = magnitudeToIlluminance(4);

interface Halo {
  direction: Vec3;
  /** 线性 RGB */
  strength: Vec3;
}

const vectorAt = (values: Float32Array, i: number): Vec3 => [
  values[i * 3],
  values[i * 3 + 1],
  values[i * 3 + 2],
];

/** 亮星。放大后仍然保留：巡天影像中的亮星早已过曝，只剩灰色圆斑，要靠星点补足亮度。 */
export class StarsLayer extends PointsLayer {
  /** 由亮到暗 */
  private readonly halos: Halo[] = [];

  constructor(
    { count, directions, illuminances }: StarCatalog,
    private readonly shared: SkyUniforms,
  ) {
    super({ count, directions, illuminances }, RENDER_ORDER.stars, shared);
    for (let i = 0; i < count; i++) {
      const illuminance = vectorAt(illuminances, i);
      if (luminanceOf(illuminance) < HALO_LIMIT) break;
      this.halos.push({
        direction: vectorAt(directions, i),
        strength: combine([DSS_HALO, illuminance]),
      });
    }
  }

  protected weight({ layers }: FrameState) {
    return layers.stars ? 1 : 0;
  }

  update(frame: FrameState) {
    const { haloCenters, haloStrengths, haloCount } = this.shared;
    const { center, radius } = visibleSky(frame.view, frame.celestial);
    const nearest = Math.cos(radius);
    const visible = this.halos.filter(({ direction }) => dot(direction, center) > nearest);
    haloCount.value = frame.layers.stars ? Math.min(MAX_HALOS, visible.length) : 0;
    for (const [i, { direction, strength }] of visible.slice(0, MAX_HALOS).entries()) {
      haloCenters.value[i].set(...direction);
      haloStrengths.value[i].set(...strength);
    }
    return super.update(frame);
  }
}
