import {
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  type Object3D,
  OrthographicCamera,
  RedFormat,
  Scene,
  UnsignedByteType,
  UnsignedIntType,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { SHADOW_SPANS_M, type SkyUniforms } from './sky-uniforms.ts';

const SIZE = 2048;
/** 投影时相机退到这么远，须在所有形体以外 */
const AWAY_M = 15_000;
/** 裁剪空间的 −1–1 → 0–1 */
const TO_UNIT = new Matrix4().makeTranslation(0.5, 0.5, 0.5).scale(new Vector3(0.5, 0.5, 0.5));

/** 投下影子的一类东西 */
export interface Caster {
  /** 只画深度的形体 */
  readonly casting: Object3D;
  /** 每当形体更换就换成新的，影子据此重画 */
  readonly placement: object;
  /** 坐标的原点相对眼睛的位移，以及最低与最高处，也相对眼睛，米；没有东西时为 null */
  readonly extent: { shift: Vector3; lowestM: number; highestM: number } | null;
}

/** 走出这么远才重画，米；其间只平移原来的 */
const REDRAW_M = 4;

/**
 * 由日月的方向看去的深度图，据此求建筑与树投下的影子。
 * 由近到远几幅并排放在一个纹理里。光源与形体都没有变化、也没有走远时不重画。
 */
export class Shadows {
  private readonly target = new WebGLRenderTarget(SIZE * SHADOW_SPANS_M.length, SIZE, {
    format: RedFormat,
    type: UnsignedByteType,
    generateMipmaps: false,
    resolveDepthBuffer: false,
  });
  private readonly camera = new OrthographicCamera();
  private readonly scene = new Scene();
  private drawn: {
    light: Vector3;
    placements: object[];
    shift: Vector3;
    matrices: Matrix4[];
  } | null = null;

  constructor(
    private readonly uniforms: SkyUniforms,
    private readonly casters: Caster[],
  ) {
    this.scene.add(...casters.map(({ casting }) => casting));
    const depth = new DepthTexture(this.target.width, this.target.height, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.target.depthTexture = depth;
  }

  /** light 为投下影子的光源，太低或没有时为 null */
  render(renderer: WebGLRenderer, light: Vector3 | null) {
    const { shadowDirection, shadowMatrices, buildingShadow } = this.uniforms;
    const extents = this.casters.flatMap(({ extent }) => extent ?? []);
    if (!light || extents.length === 0) {
      shadowDirection.value.set(0, 0, 0);
      this.drawn = null;
      return;
    }
    const lowestM = Math.min(...extents.map((extent) => extent.lowestM));
    const highestM = Math.max(...extents.map((extent) => extent.highestM));
    // 眼睛移动时，各类东西相对眼睛移动得一样多，看其中一类即可
    const [{ shift }] = extents;
    const placements = this.casters.map(({ placement }) => placement);
    const { drawn } = this;
    if (
      drawn?.placements.every((placement, i) => placement === placements[i]) &&
      drawn.light.equals(light) &&
      drawn.shift.distanceTo(shift) < REDRAW_M
    ) {
      const back = drawn.shift.clone().sub(shift);
      const moved = new Matrix4().makeTranslation(back);
      shadowMatrices.value.forEach((matrix, i) => {
        matrix.multiplyMatrices(drawn.matrices[i], moved);
      });
      return;
    }

    const { camera, target } = this;
    camera.up.set(0, light.z > 0.99 ? 1 : 0, light.z > 0.99 ? 0 : 1);
    camera.position.copy(light).multiplyScalar(AWAY_M);
    camera.lookAt(0, 0, 0);
    camera.near = 0;
    camera.far = 2 * AWAY_M;
    // 光线斜射时，地面上的一段在画幅中变短，而高处的偏向上方。
    // 各幅只管高低不超过自身宽度的地方，其余由更远的一幅接手，近处才足够清晰
    const flat = Math.hypot(light.x, light.y);
    target.viewport.set(0, 0, target.width, SIZE);
    renderer.setRenderTarget(target);
    renderer.clear();
    SHADOW_SPANS_M.forEach((spanM, i) => {
      camera.left = -spanM;
      camera.right = spanM;
      camera.bottom = -spanM * light.z + Math.max(lowestM, -spanM) * flat;
      camera.top = spanM * light.z + Math.min(highestM, spanM) * flat;
      if (light.z > 0.99) [camera.bottom, camera.top] = [-spanM, spanM];
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      target.viewport.set(i * SIZE, 0, SIZE, SIZE);
      renderer.setRenderTarget(target);
      renderer.render(this.scene, camera);
      shadowMatrices.value[i]
        .copy(TO_UNIT)
        .multiply(camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
    });
    const matrices = shadowMatrices.value.map((matrix) => matrix.clone());
    this.drawn = { light: light.clone(), placements, shift: shift.clone(), matrices };
    shadowDirection.value.copy(light);
    buildingShadow.value = target.depthTexture;
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
}
