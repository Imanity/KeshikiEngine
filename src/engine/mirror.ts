import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  type Object3D,
  PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { SkyUniforms } from './sky-uniforms.ts';

/** 倒影中出现的物体所在的 three.js 图层 */
export const REFLECTED = 1;
/** 倒影相对画面的分辨率：水面总有些波动，不必更细 */
const SCALE = 0.5;
const FLIP = new Matrix4().makeScale(1, 1, -1);

/**
 * 以水平面为镜，把天空上下颠倒后再画一遍，供水面取倒影。
 * 平静水面上某个像素的倒影，恰好在这幅图的同一位置。建筑很近，须由水面以下的对称处去看，
 * 相当于把它们抬高，见 building.glsl。日月不在其中，由着色器计算反光；
 * 山也不在其中，它的倒影与水面的远近有关，由着色器沿反射光线寻找。
 */
export class Mirror {
  private readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    resolveDepthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly camera = new PerspectiveCamera();

  constructor(private readonly uniforms: SkyUniforms) {
    uniforms.mirror.value = this.target.texture;
    this.camera.matrixWorldAutoUpdate = false;
    this.camera.layers.set(REFLECTED);
  }

  /** 使物体出现在倒影中 */
  add(object: Object3D) {
    object.traverse(({ layers }) => layers.enable(REFLECTED));
  }

  resize(width: number, height: number) {
    this.target.setSize(Math.ceil(width * SCALE), Math.ceil(height * SCALE));
    this.uniforms.mirrorSize.value.set(this.target.width, this.target.height);
  }

  /** camera 与 uniforms 须已按这一帧设好；waterLevelM 为水面相对眼睛的高度 */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, waterLevelM: number) {
    this.camera.projectionMatrix.copy(camera.projectionMatrix);
    this.camera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.camera.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, FLIP);

    const { viewBasis, viewport, pixelAngle, mirrorRise } = this.uniforms;
    const original = { basis: viewBasis.value.clone(), viewport: viewport.value.clone() };
    const { elements } = viewBasis.value;
    // 按列存储，末行为天顶方向的分量
    for (const i of [2, 5, 8]) elements[i] *= -1;
    viewport.value.set(this.target.width, this.target.height);
    pixelAngle.value /= SCALE;
    mirrorRise.value = -2 * waterLevelM;

    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.camera);

    viewBasis.value.copy(original.basis);
    viewport.value.copy(original.viewport);
    pixelAngle.value *= SCALE;
    mirrorRise.value = 0;
  }

  dispose() {
    this.target.dispose();
  }
}
