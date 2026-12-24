import {
  HalfFloatType,
  LinearFilter,
  OrthographicCamera,
  type Texture,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { createFullscreenMesh } from './fullscreen.ts';
import down from './shaders/bloom-down.frag.glsl?raw';
import up from './shaders/bloom-up.frag.glsl?raw';

/** 每级半径加倍；8 级在 1440p 下覆盖约半个画面 */
const BLOOM_LEVELS = 8;

/**
 * 每一级分走的光占总量的比例。各级能量相等，合起来正好是散射随角度平方反比衰减的眩光：
 * 肉眼取 CIE 失能眩光公式 L = 10E/θ²，积分得每倍角 1.3%；
 * 相机的镜头眩光总量取 1.6%；商用镜头约为 1%–10%（McCann & Rizzi 2006），这里属于较好的一端。
 */
export const BLOOM_SCATTER = { eye: 0.0133, camera: 0.002 };

/**
 * 点光源在第一级中的方差，像素²；往后每级乘以 4。
 * 由实际结果拟合，相距 8–400 像素时误差在 10% 以内，见 bloom.gl.test.ts。
 */
const BLOOM_VARIANCE = 4;

/** 供 shaders/glare.glsl 使用 */
export const BLOOM_DEFINES = {
  BLOOM_LEVELS,
  BLOOM_VARIANCE: BLOOM_VARIANCE.toFixed(1),
  PI: Math.PI,
};

/** 光晕：把画面逐级缩小，再逐级放大累加。 */
export class Bloom {
  private readonly camera = new OrthographicCamera();
  private readonly down = createFullscreenMesh({
    fragmentShader: down,
    uniforms: { source: { value: null } },
  });
  private readonly up = createFullscreenMesh({
    fragmentShader: up,
    uniforms: { source: { value: null }, detail: { value: null } },
  });
  private readonly reduced = this.createChain();
  private readonly summed = this.createChain();

  /** 累加结果，半分辨率 */
  get texture(): Texture {
    return this.summed[0].texture;
  }

  private createChain() {
    const options = {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    };
    return Array.from({ length: BLOOM_LEVELS }, () => new WebGLRenderTarget(1, 1, options));
  }

  /** 画面在屏幕上的像素尺寸；临时降低绘制分辨率时不变，光晕的大小因此稳定 */
  resize(width: number, height: number) {
    for (const chain of [this.reduced, this.summed])
      chain.forEach((target, i) => {
        const scale = 2 ** (i + 1);
        target.setSize(
          Math.max(1, Math.ceil(width / scale)),
          Math.max(1, Math.ceil(height / scale)),
        );
      });
  }

  render(renderer: WebGLRenderer, source: Texture) {
    let previous = source;
    for (const target of this.reduced) {
      this.down.material.uniforms.source.value = previous;
      renderer.setRenderTarget(target);
      renderer.render(this.down, this.camera);
      previous = target.texture;
    }
    for (let i = BLOOM_LEVELS - 1; i >= 0; i--) {
      // 最小一级没有更小的结果可放大，直接从自身开始
      const smallest = i === BLOOM_LEVELS - 1;
      const pass = smallest ? this.down : this.up;
      pass.material.uniforms.source.value = smallest
        ? this.reduced[i].texture
        : this.summed[i + 1].texture;
      if (!smallest) this.up.material.uniforms.detail.value = this.reduced[i].texture;
      renderer.setRenderTarget(this.summed[i]);
      renderer.render(pass, this.camera);
    }
  }

  dispose() {
    for (const target of [...this.reduced, ...this.summed]) target.dispose();
    for (const { geometry, material } of [this.down, this.up]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
