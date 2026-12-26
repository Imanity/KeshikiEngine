import {
  AdditiveBlending,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  OrthographicCamera,
  RGFormat,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { type Aurora, BOUNDARY_COUNT, EARTH_KM, FOOT_KM } from '../../core/aurora/aurora.ts';
import {
  AURORA_COLORS,
  EDGES_KM,
  NOON,
  PROFILE,
  type Shades,
  STEPS,
  shadesOf,
} from '../../core/aurora/emission.ts';
import { memoizeLast } from '../../core/memoize.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import aurora from '../shaders/aurora.frag.glsl?raw';
import footprint from '../shaders/aurora-footprint.frag.glsl?raw';
import { GLSL, type SkyUniforms, setRows } from '../sky-uniforms.ts';

/**
 * 足迹图：以头顶为中心，向东、向北各为 ±km·sinh(span)，容得下地平线上看得见的最高处。
 * 头顶每格约 0.25 km，天边约 10 km；形状接连变化时边长减半，停下后再画细的。
 */
export const FOOTPRINT = { size: 2048, movingSize: 1024, km: 60, span: Math.asinh(2450 / 60) };

const DEFINES = {
  AURORA_STEPS: STEPS,
  BOUNDARY_COUNT,
  FOOTPRINT_KM: FOOTPRINT.km.toFixed(1),
  FOOTPRINT_SPAN: FOOTPRINT.span.toFixed(6),
  EARTH_KM: EARTH_KM.toFixed(1),
  FOOT_KM: FOOT_KM.toFixed(1),
  PROFILE_PEAK: PROFILE.peak.toFixed(2),
  PROFILE_EQUATORWARD: PROFILE.equatorward.toFixed(2),
  PROFILE_POLEWARD: PROFILE.poleward.toFixed(2),
  NOON: `vec2(${NOON.green.toFixed(2)}, ${NOON.red.toFixed(2)})`,
};

/** 场景时间一次跳过这么久以上，便从那一刻重新开始，否则形状连续地变化 */
const JUMP_S = 5;
/** 两次变化相隔不到这么久，便算接连变化，毫秒 */
const MOVING_MS = 200;
/** 时间过大时单精度不够用；每隔一天多换一种形状 */
const REPEAT_S = 100_000;

/** 褶皱的起伏与尺度之比：平静时为平缓的弧，磁暴时层层折叠 */
const foldingOf = (kp: number) => Math.min(0.75, 0.2 + 0.09 * kp);
/** 变化的快慢，km/s：平静的弧几乎不动，活跃时褶皱沿弧疾驰 */
const speedOf = (kp: number) => 0.2 + 0.25 * kp;

const vectors = (count: number) => Array.from({ length: count }, () => new Vector3());

/** 极光：先画出每条磁力线上有多少光，再沿视线累加。强度与位置有依据，弧与褶皱的形状为示意。 */
export class AuroraLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;
  private readonly target = new WebGLRenderTarget(FOOTPRINT.size, FOOTPRINT.size, {
    type: HalfFloatType,
    format: RGFormat,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: 4,
    depthBuffer: false,
  });
  private readonly camera = new OrthographicCamera();
  private readonly footprint = createFullscreenMesh({
    defines: DEFINES,
    fragmentShader: `${GLSL.constants}\n${footprint}`,
    uniforms: {
      size: { value: FOOTPRINT.size },
      magneticAxes: { value: new Matrix3() },
      magneticCenter: { value: new Vector3() },
      hemisphere: { value: 1 },
      boundaries: { value: new Array<number>(BOUNDARY_COUNT).fill(0) },
      intensity: { value: new Vector2() },
      folding: { value: 0 },
      speed: { value: 0 },
      seconds: { value: 0 },
      shutterS: { value: 0 },
    },
  });
  private readonly shades = memoizeLast(shadesOf);
  /** 上一帧的场景时间与动画时间，秒 */
  private last = { scene: Number.NaN, now: 0 };
  /** 形状所处的时间，秒 */
  private clock = 0;
  private drawn: Aurora | null = null;
  private stale = false;
  /** 形状上一次变化的时刻，毫秒 */
  private changedAt = Number.NEGATIVE_INFINITY;

  constructor(shared: SkyUniforms) {
    this.object = createFullscreenMesh({
      defines: DEFINES,
      fragmentShader: `${GLSL.constants}\n${GLSL.view}\n${GLSL.atmosphere}\nuniform float exposure;\n${aurora}`,
      uniforms: {
        ...shared,
        footprint: { value: this.target.texture },
        lean: { value: new Vector2() },
        edges: { value: EDGES_KM },
        greenShades: { value: vectors(STEPS) },
        redShades: { value: vectors(STEPS) },
      },
      blending: AdditiveBlending,
      premultipliedAlpha: true,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.aurora;
  }

  update({ aurora, timeMs, now, animate, motionShutterS, viewing, cameraBody }: FrameState) {
    this.object.visible = aurora !== null;
    if (!aurora) return false;
    this.show(this.shades(AURORA_COLORS[viewing === 'eye' ? 'eye' : cameraBody]));
    this.object.material.uniforms.lean.value.set(...aurora.lean);
    const { uniforms } = this.footprint.material;
    const clock = this.advance(timeMs / 1000, now / 1000, animate);
    const isMoving = now - this.changedAt < MOVING_MS;
    if (clock !== this.clock) this.changedAt = now;
    const size = isMoving ? FOOTPRINT.movingSize : FOOTPRINT.size;
    this.stale ||=
      aurora !== this.drawn ||
      clock !== this.clock ||
      motionShutterS !== uniforms.shutterS.value ||
      size !== uniforms.size.value;
    uniforms.size.value = size;
    this.clock = clock;
    this.drawn = aurora;
    setRows(uniforms.magneticAxes.value, aurora.frame.axes);
    uniforms.magneticCenter.value.set(...aurora.frame.center);
    uniforms.hemisphere.value = aurora.hemisphere;
    uniforms.boundaries.value = aurora.boundaries;
    uniforms.intensity.value.set(aurora.intensity.green, aurora.intensity.red);
    uniforms.folding.value = foldingOf(aurora.kp);
    uniforms.speed.value = speedOf(aurora.kp);
    uniforms.seconds.value = clock % REPEAT_S;
    uniforms.shutterS.value = motionShutterS;
    return animate || isMoving;
  }

  /** 足迹图：绿线与红线的强度，kR */
  get texture() {
    return this.target.texture;
  }

  /** 播放动画时，形状随实际流逝的时间变化；实时模式下场景时间每秒才走一次，不能直接跟随 */
  private advance(scene: number, now: number, animate: boolean) {
    const { last } = this;
    this.last = { scene, now };
    const isContinuous = animate && Math.abs(scene - last.scene) < JUMP_S;
    return isContinuous ? this.clock + (now - last.now) : scene;
  }

  private show({ green, red }: Shades) {
    const { greenShades, redShades } = this.object.material.uniforms;
    for (let i = 0; i < STEPS; i++) {
      greenShades.value[i].set(...green[i]);
      redShades.value[i].set(...red[i]);
    }
  }

  /** 在绘制画面之前更新足迹图 */
  drawFootprint(renderer: WebGLRenderer) {
    if (!this.object.visible || !this.stale) return;
    this.stale = false;
    const { size } = this.footprint.material.uniforms;
    this.target.setSize(size.value, size.value);
    renderer.setRenderTarget(this.target);
    renderer.render(this.footprint, this.camera);
  }

  dispose() {
    this.target.dispose();
    for (const { geometry, material } of [this.object, this.footprint]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
