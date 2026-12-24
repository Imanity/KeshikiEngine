import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Matrix3,
  Mesh,
  ShaderMaterial,
} from 'three';
import { combine, cross, normalize, type Vec3 } from '../../core/math/vec3.ts';
import type { Meteor } from '../../core/meteors/simulate.ts';
import { TRAIL_SEGMENTS, trailOf } from '../../core/meteors/trail.ts';
import { tintOf } from '../../core/photometry/units.ts';
import { EYE_INTEGRATION_S } from '../../core/photometry/vision.ts';
import type { MeteorAlignment } from '../../state/scene.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import fragmentShader from '../shaders/meteor.frag.glsl?raw';
import vertexShader from '../shaders/meteor.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

/**
 * 颜色为示意。高速流星的前段因氧原子的 557.7 nm 发射而发绿：1971 年分析的英仙座流星光谱中均有这条线；
 * 慢的流星几乎没有。之后以流星体自身的钠、镁、铁为主，略偏暖白。
 */
const GREEN = tintOf([0.3, 1, 0.5]);
const WARM = tintOf([1.2, 1, 0.72]);
const [SLOW, FAST] = [30, 60];
const greenness = (speed: number) => Math.min(1, Math.max(0, (speed - SLOW) / (FAST - SLOW)));

const colorAt = (progress: number, green: number): Vec3 =>
  combine([green * (1 - progress), GREEN], [1 - green * (1 - progress), WARM]);

const NONE: Meteor[] = [];
const VERTICES_PER_METEOR = 2 * (TRAIL_SEGMENTS + 1);
const INDICES_PER_METEOR = 6 * TRAIL_SEGMENTS;

/** 固定地景时，几何已在地平坐标系中，不再随星空转动 */
const FIXED = { value: new Matrix3() };

/** 每颗流星一条带子，每个横截面两个顶点；宽度随缩放变化，由顶点着色器展开。 */
function buildGeometry(meteors: Meteor[], alignment: MeteorAlignment) {
  const [position, pole, dose, index]: number[][] = [[], [], [], []];
  for (const [i, aligned] of meteors.entries()) {
    const meteor = alignment === 'ground' ? { ...aligned, ...aligned.overhead } : aligned;
    const green = greenness(meteor.shower.speed);
    // 轨迹为大圆，处处垂直于此方向
    const normal = normalize(cross(meteor.radiant, meteor.direction));
    for (const point of trailOf(meteor)) {
      const light = combine([point.dose, colorAt(point.progress, green)]);
      position.push(...point.direction, ...point.direction);
      pole.push(...normal, ...normal);
      dose.push(...light, ...light);
    }
    for (let segment = 0; segment < TRAIL_SEGMENTS; segment++)
      for (const corner of [0, 1, 2, 2, 1, 3])
        index.push(i * VERTICES_PER_METEOR + 2 * segment + corner);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('pole', new Float32BufferAttribute(pole, 3));
  geometry.setAttribute('dose', new Float32BufferAttribute(dose, 3));
  geometry.setIndex(index);
  return geometry;
}

/** 流星雨堆栈：一夜之中的流星，对齐星空或固定地景后叠在一起。 */
export class MeteorsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private meteors: Meteor[] = [];
  private alignment: MeteorAlignment = 'stars';

  constructor(private readonly shared: SkyUniforms) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: `${GLSL.constants}\n${GLSL.atmosphere}\n${vertexShader}`,
      fragmentShader,
      uniforms: { ...shared, exposureS: { value: 1 } },
      blending: AdditiveBlending,
      premultipliedAlpha: true,
      side: DoubleSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new Mesh(new BufferGeometry(), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.meteors;
  }

  update({ meteors: stack, viewing, shutterS }: FrameState) {
    const { meteors, alignment } = stack ?? { meteors: NONE, alignment: this.alignment };
    const { uniforms } = this.object.material;
    if (meteors !== this.meteors || alignment !== this.alignment) {
      this.meteors = meteors;
      this.alignment = alignment;
      this.object.geometry.dispose();
      this.object.geometry = buildGeometry(meteors, alignment);
      uniforms.celestial = alignment === 'ground' ? FIXED : this.shared.celestial;
    }
    const before = (limit: number) => meteors.filter(({ timeMs }) => timeMs < limit).length;
    const [first, last] = stack ? [before(stack.since), before(stack.until)] : [0, 0];
    this.object.visible = last > first;
    this.object.geometry.setDrawRange(
      first * INDICES_PER_METEOR,
      (last - first) * INDICES_PER_METEOR,
    );
    uniforms.exposureS.value = viewing === 'eye' ? EYE_INTEGRATION_S : shutterS;
    return false;
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
