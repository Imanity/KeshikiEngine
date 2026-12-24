import {
  FloatType,
  GLSL3,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { expect, it } from 'vitest';
import { unproject } from '../core/optics/projection.ts';
import projection from './shaders/projection.glsl?raw';

it.each([0, 0.4, 1])('k=%d 时 GLSL 与 TypeScript 的反投影一致', (k) => {
  const size = 16;
  const extent = 1.5;
  const renderer = new WebGLRenderer();
  const target = new WebGLRenderTarget(size, size, { type: FloatType });
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { k: { value: k } },
    vertexShader:
      'in vec3 position; void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform float k; out vec4 color; ${projection}
      void main() { color = vec4(unproject((gl_FragCoord.xy / ${size}.0 * 2.0 - 1.0) * ${extent}, k), 1.0); }`,
  });
  renderer.setRenderTarget(target);
  renderer.render(new Mesh(new PlaneGeometry(), material), new OrthographicCamera());
  const pixels = new Float32Array(size * size * 4);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);

  for (let i = 0; i < size * size; i++) {
    const at = (n: number) => (((n + 0.5) / size) * 2 - 1) * extent;
    const expected = unproject(at(i % size), at(Math.floor(i / size)), k);
    for (let c = 0; c < 3; c++) expect(pixels[i * 4 + c]).toBeCloseTo(expected[c], 5);
  }
  renderer.dispose();
});
