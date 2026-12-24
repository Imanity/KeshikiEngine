import {
  CustomBlending,
  GLSL3,
  type IUniform,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { BodyId } from '../../core/astro/ephemeris.ts';
import { rotate } from '../../core/math/mat3.ts';
import { combine, normalize, type Vec3 } from '../../core/math/vec3.ts';
import type { SkyBody } from '../../core/photometry/sky-state.ts';
import type { FrameState, SkyLayer } from '../frame.ts';
import vertexShader from '../shaders/disc.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

/** 圆面细分数，使低空折射造成的变形平滑 */
const SEGMENTS = 12;

/** 从某天体看太阳的方向，J2000 */
export const directionToSun = (body: SkyBody, sun: SkyBody): Vec3 =>
  normalize(combine([sun.distanceAu, sun.direction], [-body.distanceAu, body.direction]));

/** 有视圆面的天体：按真实视半径绘制，低空随折射变扁。 */
export abstract class DiscLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(
    protected readonly id: BodyId,
    options: {
      fragmentShader: string;
      uniforms: Record<string, IUniform>;
      renderOrder: number;
      extent: number;
      defines?: Record<string, string>;
    },
    shared: SkyUniforms,
  ) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: options.defines ?? {},
      vertexShader: `${GLSL.constants}\n${GLSL.atmosphere}\n${vertexShader}`,
      fragmentShader: `${GLSL.constants}\n${GLSL.atmosphere}\n${options.fragmentShader}`,
      uniforms: {
        ...shared,
        center: { value: new Vector3() },
        angularRadius: { value: 0 },
        extent: { value: options.extent },
        ...options.uniforms,
      },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new Mesh(new PlaneGeometry(2, 2, SEGMENTS, SEGMENTS), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = options.renderOrder;
  }

  update(frame: FrameState) {
    const body = frame.bodies[this.id];
    const { uniforms } = this.object.material;
    uniforms.center.value.set(...rotate(frame.celestial, body.direction));
    uniforms.angularRadius.value = body.angularRadius;
    this.updateDisc(frame, body, uniforms);
    return false;
  }

  protected abstract updateDisc(
    frame: FrameState,
    body: SkyBody,
    uniforms: Record<string, IUniform>,
  ): void;

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
