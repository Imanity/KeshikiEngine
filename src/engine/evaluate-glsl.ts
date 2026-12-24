import {
  FloatType,
  GLSL3,
  type IUniform,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Vec3 } from '../core/math/vec3.ts';

/** 仅供测试：在 size×size 的每个像素上求表达式的值，由下至上逐行返回。 */
export function evaluateGlsl(
  renderer: WebGLRenderer,
  size: number,
  { declarations, body }: { declarations: string; body: string },
  uniforms: Record<string, IUniform>,
) {
  const target = new WebGLRenderTarget(size, size, { type: FloatType });
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    uniforms,
    vertexShader:
      'in vec3 position; void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: `precision highp float;\nout vec4 color;\n${declarations}\nvoid main() { ${body} }`,
  });
  renderer.setRenderTarget(target);
  renderer.render(new Mesh(new PlaneGeometry(), material), new OrthographicCamera());
  const pixels = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  target.dispose();
  return Array.from({ length: size * size }, (_, i) => [...pixels.slice(i * 4, i * 4 + 3)] as Vec3);
}
