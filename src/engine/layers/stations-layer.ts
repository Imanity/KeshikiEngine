import type { Vec3 } from '../../core/math/vec3.ts';
import {
  colorIndexToTemperature,
  temperatureToLinearRgb,
} from '../../core/photometry/star-color.ts';
import { magnitudeToIlluminance } from '../../core/photometry/units.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { PointsLayer } from './points-layer.ts';

const COUNT = 2;
/** 反射的日光，颜色按太阳的 B−V 0.65 */
const SUNLIGHT = temperatureToLinearRgb(colorIndexToTemperature(0.65));
const NOWHERE: Vec3 = [0, 0, 1];

/** 反射日光的空间站；进入地影后不发光。只关闭恒星时，要标注的仍然画出 */
export class StationsLayer extends PointsLayer {
  protected override readonly twinkles = false;

  constructor(shared: SkyUniforms) {
    const vectors = () => new Float32Array(COUNT * 3);
    super(
      { count: COUNT, directions: vectors(), illuminances: vectors() },
      RENDER_ORDER.planets,
      shared,
    );
  }

  protected weight({ layers, stations }: FrameState) {
    return (layers.stars || layers.stations) && stations.length > 0 ? 1 : 0;
  }

  override update(frame: FrameState) {
    const { direction, illuminance } = this.object.geometry.attributes;
    for (let i = 0; i < COUNT; i++) {
      const station = frame.stations[i];
      const total = station ? magnitudeToIlluminance(station.magnitude) : 0;
      direction.setXYZ(i, ...(station?.celestial ?? NOWHERE));
      illuminance.setXYZ(i, SUNLIGHT[0] * total, SUNLIGHT[1] * total, SUNLIGHT[2] * total);
    }
    direction.needsUpdate = true;
    illuminance.needsUpdate = true;
    return super.update(frame);
  }
}
