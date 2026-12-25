import {
  CustomBlending,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { randomizer } from '../../core/math/random.ts';
import { combine, dot } from '../../core/math/vec3.ts';
import { memoizeLast } from '../../core/memoize.ts';
import type { ViewFrame } from '../../core/optics/projection.ts';
import { FAINTEST_TRACE, traceOf } from '../../core/optics/trace.ts';
import { weatherAround } from '../../core/weather/cloud-layers.ts';
import { FALLS_DRAWN, faintestDrawn } from '../../core/weather/fall-budget.ts';
import { type Fall, rainfall, SIZE_CLASSES, snowfall } from '../../core/weather/precipitation.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import fragmentShader from '../shaders/fall.frag.glsl?raw';
import fall from '../shaders/fall.glsl?raw';
import vertexShader from '../shaders/fall.vert.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

/**
 * 肉眼模式下每帧留下多久的路程，秒：雨快得看不清，按每秒 60 帧画，各帧由看的人的眼睛连起来；
 * 雪慢得目光跟得上，看到的是清楚的一片片。
 */
const SEEN_FOR_S = { rainMmH: 1 / 60, snowCmH: 0 };
/** 画面以外多画一圈，运动与宽大的虚影才不会在边上突然出现 */
const MARGIN = 1.15;
/** 动画的周期，秒；过大的时间值会超出单精度范围 */
const PERIOD_S = 600;

/**
 * 雨与雪各自的样子。asymmetry 为折射与反射的光有多集中在前方：散射的光一半是衍射，几乎不改变方向，
 * 看清一片时便算不上，因此由总的不对称因子 g 得 2g − 1；大雨滴的 g 约 0.88，粗糙的冰晶聚合体约 0.75
 */
const LOOKS = {
  rain: { fluff: 0, asymmetry: 0.76, flutter: 0 },
  // 聚合的冰晶边缘松散，飘落时左右摇摆：都是示意
  snow: { fluff: 0.5, asymmetry: 0.5, flutter: 0.25 },
};
type Kind = keyof typeof LOOKS;

function createGeometry() {
  const geometry = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(2, 2);
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  const chance = Float32Array.from({ length: 4 * FALLS_DRAWN }, randomizer(1));
  geometry.setAttribute('chance', new InstancedBufferAttribute(chance, 4));
  geometry.instanceCount = FALLS_DRAWN;
  return geometry;
}

/** 所画范围的立体角，sr，按画面正中的投影比例计 */
const solidAngleOf = ({ k, halfExtent: [x, y] }: ViewFrame) => 4 * (MARGIN * (1 + k)) ** 2 * x * y;

/** 视线由 from 转到 to，画面的内容移动了多少，以所画范围的宽高计 */
function shiftBetween(from: ViewFrame, to: ViewFrame) {
  const depth = to.k + dot(from.forward, to.forward);
  if (depth <= 0) return [0, 0];
  return [to.right, to.up].map(
    (axis, i) => dot(from.forward, axis) / depth / (2 * MARGIN * to.halfExtent[i]),
  );
}

/** 快门太长时，最大的一片也抹匀了；都已计入能见度，不必画 */
function isSmeared({ sizes }: Fall, shutterS: number) {
  const [sizeMm, speed] = sizes[sizes.length - 1];
  return traceOf({ sizeMm, pathMm: 1000 * shutterS * speed }, 0, 0).opacity < FAINTEST_TRACE;
}

/** 眼前的雨丝与雪片。每一滴的位置是示意；大小、个数与速度取自实测的平均 */
export class FallsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly geometry = createGeometry();
  private readonly falls;
  private readonly common = {
    wind: { value: new Vector2() },
    lens: { value: 0 },
    seconds: { value: 0 },
    turned: { value: new Vector2() },
    beams: { value: new Vector3() },
    eyeHeightM: { value: 0 },
  };
  private view: ViewFrame | null = null;

  constructor(private readonly shared: SkyUniforms) {
    this.falls = [
      { kind: 'rain', mesh: this.add('rain'), fallAt: memoizeLast(rainfall), field: 'rainMmH' },
      { kind: 'snow', mesh: this.add('snow'), fallAt: memoizeLast(snowfall), field: 'snowCmH' },
    ] as const;
  }

  private add(kind: Kind) {
    const look = Object.entries(LOOKS[kind]).map(([name, value]) => [name, { value }]);
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: { SIZE_CLASSES, MARGIN },
      vertexShader: [GLSL.constants, GLSL.phase, GLSL.view, placed, fall, vertexShader].join('\n'),
      fragmentShader,
      uniforms: {
        ...this.shared,
        ...this.common,
        ...Object.fromEntries(look),
        sizes: { value: Array.from({ length: SIZE_CLASSES }, () => new Vector2()) },
        thirdMoment: { value: 0 },
        shutterS: { value: 0 },
        faintest: { value: 0 },
      },
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthWrite: false,
    });
    const mesh = new Mesh(this.geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = RENDER_ORDER.falls;
    this.object.add(mesh);
    return mesh;
  }

  update(frame: FrameState) {
    const weather = frame.weather && weatherAround(frame.weather, frame.site.elevationM);
    this.updateCommon(frame);
    for (const { kind, mesh, fallAt, field } of this.falls) {
      const { uniforms } = mesh.material;
      const fall = weather && fallAt(weather[field]);
      const shutterS = frame.viewing === 'eye' ? SEEN_FOR_S[field] : frame.motionShutterS;
      mesh.visible = !!fall && !isSmeared(fall, shutterS);
      if (!fall || !mesh.visible) continue;
      uniforms.faintest.value = faintestDrawn(fall, LOOKS[kind].fluff, {
        shutterS,
        lensMm: frame.lensMm,
        wind: this.common.wind.value.toArray(),
        forward: frame.view.forward,
        pixelAngle: frame.view.pixelAngle,
        solidAngle: solidAngleOf(frame.view),
      });
      uniforms.shutterS.value = shutterS;
      uniforms.thirdMoment.value = fall.thirdMoment;
      for (const [i, size] of fall.sizes.entries()) uniforms.sizes.value[i].set(...size);
    }
    this.object.visible = this.falls.some(({ mesh }) => mesh.visible);
    return this.object.visible && frame.animate;
  }

  private updateCommon({ view, wind, lensMm, lighting, unobstructed, ...frame }: FrameState) {
    const { common } = this;
    common.wind.value.set(Math.sin(wind.toward), Math.cos(wind.toward)).multiplyScalar(wind.speed);
    common.lens.value = lensMm;
    common.seconds.value = frame.animate ? (frame.now / 1000) % PERIOD_S : 0;
    const [sun, moon] = unobstructed.map((share) => share / (4 * Math.PI));
    common.beams.value.set(...combine([sun, lighting.sunlight], [moon, lighting.moonlight]));
    common.eyeHeightM.value = frame.outlook.eyeHeightM;
    if (this.view && this.view !== view) {
      const [x, y] = shiftBetween(this.view, view);
      const { value } = common.turned;
      value.set((value.x + x + 1) % 1, (value.y + y + 1) % 1);
    }
    this.view = view;
  }

  dispose() {
    this.geometry.dispose();
    for (const { mesh } of this.falls) mesh.material.dispose();
  }
}
