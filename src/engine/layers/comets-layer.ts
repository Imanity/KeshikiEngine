import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
} from 'three';
import { cometSize } from '../../core/astro/comet.ts';
import { angleBetween, combine, cross, normalize, type Vec3 } from '../../core/math/vec3.ts';
import { magnitudeToIlluminance, tintOf } from '../../core/photometry/units.ts';
import { type FrameComet, type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import fragmentShader from '../shaders/comet.frag.glsl?raw';
import vertexShader from '../shaders/comet.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

/** 更暗的彗星在画面上与背景难以区分，不绘制 */
const FAINTEST = 14;
/** 沿彗尾的分段数，使弯曲的尘埃尾平滑 */
const ROWS = 32;
/** 彗发在画面上不小于此半径，像素；总照度不变 */
const MIN_COMA_RADIUS = 2;

/** 0..1 上的定积分，中点法 */
function integrate(f: (x: number) => number) {
  const count = 200;
  return Array.from({ length: count }, (_, i) => f((i + 0.5) / count) / count).reduce(
    (sum, value) => sum + value,
  );
}

/**
 * 示意性的外观，不预测具体的彗星：
 * 彗发因 C₂ 发射略带绿色；离子尾笔直、偏蓝、狭窄；尘埃尾反射阳光而偏黄，宽阔并落后于轨道运动。
 * 长度以经验公式的彗尾长度为单位，width 为尾端半宽与长度之比，share 为相对彗发的总照度。
 */
const COMA_TINT = tintOf([0.72, 1, 0.82]);
const TAILS = [
  { tint: tintOf([0.45, 0.72, 1.4]), length: 1, width: 0.05, lag: 0, share: 0.15 },
  { tint: tintOf([1.08, 1, 0.82]), length: 0.75, width: 0.2, lag: 0.3, share: 0.35 },
];
/** ∫ exp(−4.5 t²) dt，−1..1 */
const ACROSS_INTEGRAL = 0.833;
/**
 * 彗发的亮度轮廓，ρ 以绘制半径为单位。稳定外流的气体与尘埃，柱密度与到彗核的距离成反比；
 * 向外逐渐离解，因此再乘以指数衰减。comaProfile 与 shaders/comet.frag.glsl 一致。
 */
const COMA_FALLOFF = 5;
/** 经验公式给出的是目视可辨的直径，实际向外延伸得更远 */
const COMA_EXTENT = 2.2;
const comaProfile = (rho: number) =>
  ((1 - rho) ** 2 * Math.exp(-COMA_FALLOFF * rho)) / Math.max(1e-3, rho);
const COMA_INTEGRAL = integrate((rho) => comaProfile(rho) * 2 * Math.PI * rho);

interface Vertex {
  position: Vec3;
  uv: [number, number];
  density: number;
  tint: Vec3;
  tail: number;
}

/** 四个一组的顶点 */
type Quads = Vertex[];

function coma({ position, direction }: FrameComet, radius: number, illuminance: number): Quads {
  const right = normalize(cross(direction, [0, 0, 1]));
  const up = cross(right, direction);
  const distance = Math.hypot(...position);
  const reach = Math.tan(radius) * distance;
  const density = illuminance / (COMA_INTEGRAL * radius ** 2);
  return [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([x, y]) => ({
    position: normalize(combine([1, position], [x * reach, right], [y * reach, up])),
    uv: [x, y],
    density,
    tint: COMA_TINT,
    tail: 0,
  }));
}

/** 沿彗尾的亮度分布，靠近彗头处最亮 */
const tailProfile = (s: number) => (1 - s) ** 2 / (1 + 5 * s);
const TAIL_INTEGRAL = integrate(tailProfile);

function tail(
  { position, heliocentric, heading }: FrameComet,
  { tint, length, width, lag, share }: (typeof TAILS)[number],
  size: { comaAu: number; tailAu: number },
  minWidth: number,
  illuminance: number,
): Quads {
  const away = normalize(heliocentric);
  const side = normalize(cross(away, position));
  const extent = length * size.tailAu;
  /** 彗发半径相对彗尾长度 */
  const head = size.comaAu / 2 / extent;
  const axis = (s: number) =>
    combine([1, position], [s * extent, away], [-lag * s * s * extent, heading]);
  const rows = Array.from({ length: ROWS + 1 }, (_, i): Vertex[] => {
    const s = (i / ROWS) ** 2; // 彗头处更密
    const center = axis(s);
    const distance = Math.hypot(...center);
    // 包络在彗头处近似抛物面，向后逐渐张开
    const envelope = size.comaAu * 0.6 * Math.sqrt(s / (s + head)) + s * width * extent;
    const halfWidth = Math.max(minWidth * distance, envelope);
    const ds = 0.01;
    const angularSpeed = angleBetween(axis(s - ds), axis(s + ds)) / (2 * ds);
    // 从彗核处由 0 升起，使起始边缘隐没在彗发中
    const rise = 1 - Math.exp((-2 * s) / head);
    const density =
      (illuminance * share * rise * tailProfile(s)) /
      (TAIL_INTEGRAL * ACROSS_INTEGRAL * Math.max(angularSpeed, minWidth) * (halfWidth / distance));
    return [-1, 1].map((x) => ({
      position: normalize(combine([1, center], [x * halfWidth, side])),
      uv: [x, s],
      density,
      tint,
      tail: 1,
    }));
  });
  return rows.slice(1).flatMap((row, i) => [...rows[i], ...row]);
}

/** 彗发与彗尾。位置与总亮度依据 MPC 的根数，形状与颜色为示意。 */
export class CometsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(shared: SkyUniforms) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: `${GLSL.constants}\n${GLSL.atmosphere}\n${vertexShader}`,
      defines: { COMA_FALLOFF: COMA_FALLOFF.toFixed(1) },
      fragmentShader,
      uniforms: { ...shared },
      blending: AdditiveBlending,
      premultipliedAlpha: true,
      side: DoubleSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new Mesh(new BufferGeometry(), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.comets;
  }

  update({ comets, view }: FrameState) {
    const vertices = comets
      .filter(({ magnitude }) => magnitude < FAINTEST)
      .flatMap((comet) => {
        const illuminance = magnitudeToIlluminance(comet.magnitude);
        const size = cometSize(comet.comet.elements, Math.hypot(...comet.heliocentric));
        const smallest = MIN_COMA_RADIUS * view.pixelAngle;
        const radius = Math.max(smallest, comet.comaRadius) * COMA_EXTENT;
        return [
          ...TAILS.flatMap((shape) => tail(comet, shape, size, smallest, illuminance)),
          ...coma(comet, radius, illuminance),
        ];
      });
    this.object.visible = vertices.length > 0;
    if (this.object.visible) this.rebuild(vertices);
    return false;
  }

  private rebuild(vertices: Quads) {
    this.object.geometry.dispose();
    const geometry = new BufferGeometry();
    const attribute = (name: string, size: number, read: (vertex: Vertex) => number[]) =>
      geometry.setAttribute(name, new Float32BufferAttribute(vertices.flatMap(read), size));
    attribute('position', 3, ({ position }) => position);
    attribute('uv', 2, ({ uv }) => uv);
    attribute('density', 1, ({ density }) => [density]);
    attribute('tint', 3, ({ tint }) => tint);
    attribute('tail', 1, ({ tail }) => [tail]);
    geometry.setIndex(
      Array.from({ length: vertices.length / 4 }, (_, i) =>
        [0, 1, 2, 2, 1, 3].map((corner) => 4 * i + corner),
      ).flat(),
    );
    this.object.geometry = geometry;
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
