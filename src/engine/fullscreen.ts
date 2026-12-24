import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
  type ShaderMaterialParameters,
} from 'three';
import vertexShader from './shaders/fullscreen.vert.glsl?raw';

/** 覆盖全屏的单个三角形。 */
export function createFullscreenMesh(parameters: ShaderMaterialParameters) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader,
    depthTest: false,
    depthWrite: false,
    ...parameters,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
