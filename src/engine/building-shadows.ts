import {
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  OrthographicCamera,
  RedFormat,
  type Scene,
  UnsignedByteType,
  UnsignedIntType,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { SHADOW_SPANS_M, type SkyUniforms } from './sky-uniforms.ts';

const SIZE = 2048;
/** 投影时相机退到这么远，须在所有建筑以外 */
const AWAY_M = 15_000;
/** 裁剪空间的 −1–1 → 0–1 */
const TO_UNIT = new Matrix4().makeTranslation(0.5, 0.5, 0.5).scale(new Vector3(0.5, 0.5, 0.5));

/** 建筑的原点相对眼睛的位移，以及最低与最高处，也相对眼睛，米 */
export interface Extent {
  shift: Vector3;
  lowestM: number;
  highestM: number;
}

/** 走出这么远才重画，米；其间只平移原来的 */
const REDRAW_M = 4;

/**
 * 由日月的方向看去的深度图，据此求建筑投下的影子。
 * 由近到远几幅并排放在一个纹理里。光源与建筑都没有变化、也没有走远时不重画。
 */
export class BuildingShadows {
  private readonly target = new WebGLRenderTarget(SIZE * SHADOW_SPANS_M.length, SIZE, {
    format: RedFormat,
    type: UnsignedByteType,
    generateMipmaps: false,
    resolveDepthBuffer: false,
  });
  private readonly camera = new OrthographicCamera();
  private drawn: { light: Vector3; content: object; shift: Vector3; matrices: Matrix4[] } | null =
    null;

  constructor(private readonly uniforms: SkyUniforms) {
    const depth = new DepthTexture(this.target.width, this.target.height, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.target.depthTexture = depth;
  }

  /** light 为投下影子的光源，没有时为 null；content 变化时才重画 */
  render(
    renderer: WebGLRenderer,
    scene: Scene,
    light: Vector3 | null,
    extent: Extent | null,
    content: object,
  ) {
    const { shadowDirection, shadowMatrices, buildingShadow } = this.uniforms;
    if (!light || !extent) {
      shadowDirection.value.set(0, 0, 0);
      this.drawn = null;
      return;
    }
    const { shift, lowestM, highestM } = extent;
    const { drawn } = this;
    if (
      drawn?.content === content &&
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
      renderer.render(scene, camera);
      shadowMatrices.value[i]
        .copy(TO_UNIT)
        .multiply(camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
    });
    const matrices = shadowMatrices.value.map((matrix) => matrix.clone());
    this.drawn = { light: light.clone(), content, shift: shift.clone(), matrices };
    shadowDirection.value.copy(light);
    buildingShadow.value = target.depthTexture;
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
}
