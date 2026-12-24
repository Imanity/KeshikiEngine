import { type IUniform, Matrix3, SRGBColorSpace, Vector2, Vector3 } from 'three';
import { bodyOrientation } from '../../core/astro/ephemeris.ts';
import { multiply, rotate, transpose } from '../../core/math/mat3.ts';
import {
  earthshineLuminance,
  fullDiscLuminance,
  lommelSeeligerPhase,
} from '../../core/photometry/discs.ts';
import { SHADOW_EDGE, SHADOW_LOG_LIGHT } from '../../core/photometry/earth-shadow.ts';
import type { SkyBody } from '../../core/photometry/sky-state.ts';
import { DISC_LIMIT } from '../disc-glare.ts';
import { type FrameState, RENDER_ORDER } from '../frame.ts';
import fragmentShader from '../shaders/moon.frag.glsl?raw';
import { type SkyUniforms, setRows } from '../sky-uniforms.ts';
import { DiscLayer, directionToSun } from './disc-layer.ts';
import { loadMapTexture, placeholder } from './map-texture.ts';

/** 两张贴图正面的平均反照率与坡度编码范围，见 tools/build-moon.ts */
const MEAN_ALBEDO = 0.225;
const MAX_SLOPE = 0.6;
/** 月面直径达到这么多像素时才值得载入贴图 */
const TEXTURED_DIAMETER = 24;
/**
 * 地球反射光相对阳光的颜色：R、V、B 波段几何反照率之比，Mallama 等 2017 表 7。
 * 与地照实测的 B−V 0.44（阳光为 0.65）一致，Thejll 等 2014。
 */
const EARTHSHINE_COLOR = [0.96, 1.0, 1.18];

/** 月球：真实月面、天平动、月相、地照，与月食时落在月面上的地影。 */
export class MoonLayer extends DiscLayer {
  private requested = false;
  private disposed = false;

  constructor(
    shared: SkyUniforms,
    private readonly invalidate: () => void,
  ) {
    super(
      'Moon',
      {
        fragmentShader,
        defines: {
          MAX_SLOPE: MAX_SLOPE.toFixed(3),
          DISC_LIMIT: DISC_LIMIT.toFixed(1),
          SHADOW_EDGE: SHADOW_EDGE.toFixed(4),
          SHADOW_STEPS: `${SHADOW_LOG_LIGHT.length}`,
        },
        uniforms: {
          fullLuminance: { value: 0 },
          earthshine: { value: new Vector3() },
          lightDirection: { value: new Vector3() },
          toBody: { value: new Matrix3() },
          albedoMap: { value: placeholder([255, 255, 255]) },
          slopeMap: { value: placeholder([128, 128, 128]) },
          meanAlbedo: { value: 1 },
          inShadow: { value: false },
          shadowAxis: { value: new Vector3() },
          shadowOffset: { value: new Vector3() },
          shadowRadii: { value: new Vector2(1, 2) },
          shadowLogLight: { value: SHADOW_LOG_LIGHT.map((light) => new Vector3(...light)) },
        },
        renderOrder: RENDER_ORDER.moon,
        extent: 1.2,
      },
      shared,
    );
  }

  protected updateDisc(frame: FrameState, moon: SkyBody, uniforms: Record<string, IUniform>) {
    const { bodies, celestial, earthShadow, layers, timeMs, view } = frame;
    this.object.visible = layers.moon;
    uniforms.inShadow.value = earthShadow !== null;
    if (earthShadow) {
      const { axis, offset, umbra, penumbra } = earthShadow;
      uniforms.shadowAxis.value.set(...rotate(celestial, axis));
      uniforms.shadowOffset.value.set(...rotate(celestial, offset));
      uniforms.shadowRadii.value.set(umbra, penumbra);
    }
    const phase = lommelSeeligerPhase(moon.phaseAngle);
    uniforms.fullLuminance.value = fullDiscLuminance(moon.magnitude, moon.angularRadius, phase);
    uniforms.earthshine.value
      .set(...EARTHSHINE_COLOR)
      .multiplyScalar(earthshineLuminance(moon.phaseAngle));
    uniforms.lightDirection.value.set(...rotate(celestial, directionToSun(moon, bodies.Sun)));
    const orientation = bodyOrientation('Moon', timeMs, moon.distanceAu);
    setRows(uniforms.toBody.value, multiply(orientation, transpose(celestial)));
    if ((2 * moon.angularRadius) / view.pixelAngle > TEXTURED_DIAMETER) void this.loadMaps();
  }

  private async loadMaps() {
    if (this.requested) return;
    this.requested = true;
    try {
      const [albedo, slope] = await Promise.all([
        loadMapTexture('moon-albedo.jpg', { colorSpace: SRGBColorSpace }),
        loadMapTexture('moon-slope.jpg'),
      ]);
      if (this.disposed) {
        albedo.dispose();
        slope.dispose();
        return;
      }
      const { albedoMap, slopeMap, meanAlbedo } = this.object.material.uniforms;
      albedoMap.value.dispose();
      slopeMap.value.dispose();
      [albedoMap.value, slopeMap.value, meanAlbedo.value] = [albedo, slope, MEAN_ALBEDO];
      this.invalidate();
    } catch (error) {
      console.warn('月面贴图加载失败，显示为均匀圆面', error);
    }
  }

  override dispose() {
    this.disposed = true;
    const { albedoMap, slopeMap } = this.object.material.uniforms;
    albedoMap.value.dispose();
    slopeMap.value.dispose();
    super.dispose();
  }
}
