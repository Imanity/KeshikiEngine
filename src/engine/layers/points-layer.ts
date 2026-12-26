import {
  AdditiveBlending,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import type { StarCatalog } from '../../core/astro/star-tile.ts';
import { RAD } from '../../core/math/vec3.ts';
import { STARLIGHT } from '../../core/photometry/sky-brightness.ts';
import { FIELD_FACTOR } from '../../core/photometry/vision.ts';
import type { FrameState, SkyLayer } from '../frame.ts';
import fragmentShader from '../shaders/stars.frag.glsl?raw';
import vertexShader from '../shaders/stars.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

/** 点扩散宽度，CSS 像素；分辨率不足时改为画布像素，否则星点移动时会忽明忽暗 */
export const SPREAD = 0.9;
/** 大气视宁使星像不会小于约 2.5″（半高全宽），高倍放大时起作用；此处为 Moffat 轮廓的尺度 */
const SEEING = (2.2 / 3600) * RAD;
/** 天顶处的闪烁幅度，随大气质量增大；只用于示意现场观感 */
const TWINKLE = 0.12;
/** 闪烁动画的周期，秒；过大的时间值会超出单精度范围 */
const TWINKLE_PERIOD = 600;

export type Points = Mesh<InstancedBufferGeometry, ShaderMaterial>;

export function createPoints(
  { count, directions, illuminances }: StarCatalog,
  renderOrder: number,
  shared: SkyUniforms,
): Points {
  const quad = new PlaneGeometry(2, 2);
  const geometry = new InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('direction', new InstancedBufferAttribute(directions, 3));
  geometry.setAttribute('illuminance', new InstancedBufferAttribute(illuminances, 3));
  geometry.instanceCount = count;

  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    defines: {
      FIELD_FACTOR: FIELD_FACTOR.toFixed(2),
      STARLIGHT: STARLIGHT.toExponential(4),
      SEEING: SEEING.toExponential(4),
    },
    vertexShader: `${GLSL.skyBrightness}\n${vertexShader}`,
    fragmentShader,
    uniforms: {
      ...shared,
      weight: { value: 1 },
      spread: { value: SPREAD },
      twinkle: { value: 0 },
      seconds: { value: 0 },
    },
    blending: AdditiveBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const points = new Mesh(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = renderOrder;
  return points;
}

/** 更新淡入淡出与像素比；权重为 0 时不绘制。 */
export function updatePoints(points: Points, weight: number, { pixelRatio }: FrameState) {
  points.visible = weight > 0;
  points.material.uniforms.weight.value = weight;
  points.material.uniforms.spread.value = SPREAD * Math.max(1, pixelRatio);
}

export function disposePoints(points: Points) {
  points.geometry.dispose();
  points.material.dispose();
}

/** 点光源图层：恒星与行星共用。 */
export abstract class PointsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object: Points;
  protected readonly twinkles: boolean = true;

  constructor(sources: StarCatalog, renderOrder: number, shared: SkyUniforms) {
    this.object = createPoints(sources, renderOrder, shared);
  }

  /** 0–1，用于淡入淡出；0 时不绘制 */
  protected abstract weight(frame: FrameState): number;

  update(frame: FrameState) {
    const { uniforms } = this.object.material;
    updatePoints(this.object, this.weight(frame), frame);
    const twinkling = this.twinkles && this.object.visible && frame.animate;
    uniforms.twinkle.value = twinkling ? TWINKLE : 0;
    uniforms.seconds.value = (frame.now / 1000) % TWINKLE_PERIOD;
    return twinkling;
  }

  dispose() {
    disposePoints(this.object);
  }
}
