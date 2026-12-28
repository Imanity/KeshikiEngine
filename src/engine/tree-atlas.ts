import {
  BufferAttribute,
  BufferGeometry,
  DataArrayTexture,
  DoubleSide,
  GLSL3,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  RawShaderMaterial,
  type Texture,
  WebGLArrayRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { drawSpray, SPRAYS, type Spray } from '../core/forest/sprays.ts';
import {
  CROWN_MARGIN,
  CROWNS,
  growTree,
  LOOKS,
  TREE_VERTEX_STRIDE,
  type TreeMesh,
} from '../core/forest/tree-shape.ts';
import { createFullscreenMesh } from './fullscreen.ts';
import copy from './shaders/copy.frag.glsl?raw';
import fragmentShader from './shaders/tree-portrait.frag.glsl?raw';
import vertexShader from './shaders/tree-portrait.vert.glsl?raw';

/** 每幅的边长，像素 */
const SIZE = 512;
const SAMPLES = 4;

/** 画的是有叶子的，还是叶子落光的 */
const DRESSES = 2;
/** 由侧面与上面各画一幅；由上面看的只用来投影子 */
const SIDES = 2;

/** 各幅的次序，与 shaders/tree.glsl 的 portraitAt 一致：先是枝叶的贴图，此后是各棵树 */
export const portraitLayer = (crown: number, look: number, bare: boolean, above: boolean) =>
  SPRAYS.length + ((crown * LOOKS + look) * DRESSES + Number(bare)) * SIDES + Number(above);
const LAYERS = SPRAYS.length + CROWNS.length * LOOKS * DRESSES * SIDES;

/** 供 shaders/tree.glsl 使用 */
export const PORTRAIT_DEFINES = {
  SPRAYS: SPRAYS.length,
  SPRIG: SPRAYS.indexOf('sprig').toFixed(1),
  LOOKS,
  PORTRAIT_SIZE: SIZE.toFixed(1),
  CROWN_MARGIN: CROWN_MARGIN.toFixed(3),
};

/** 供预先画成图与近处直接绘制 */
export function treeGeometry({ vertices, indices }: TreeMesh, geometry = new BufferGeometry()) {
  const buffer = new InterleavedBuffer(vertices, TREE_VERTEX_STRIDE);
  const attributes = { position: [3, 0], normal: [3, 3], uv: [2, 6], shade: [1, 8] } as const;
  for (const [name, [size, offset]] of Object.entries(attributes))
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

function sprayTexture() {
  const data = new Uint8Array(4 * SIZE * SIZE * SPRAYS.length);
  SPRAYS.forEach((spray, i) => {
    data.set(drawSpray(spray, SIZE), 4 * SIZE * SIZE * i);
  });
  const texture = new DataArrayTexture(data, SIZE, SIZE, SPRAYS.length);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const sprayLayer = (spray: Spray) => SPRAYS.indexOf(spray);
/** 某种树冠的枝条用哪一幅贴图 */
const dressOf = (crown: number, bare: boolean) =>
  crown < CROWNS.length / 2 ? 'needles' : bare ? 'twigs' : 'leaves';

/**
 * 预先画好的树：近处的树有几百个三角形，几万棵不能都这样画，稍远的便用它的画像代替。
 * 四个通道依次为叶或枝、亮度、离树干所在平面的远近、不透明度，颜色到使用时再定。
 */
export function paintTrees(renderer: WebGLRenderer): WebGLArrayRenderTarget {
  const portraits = new WebGLArrayRenderTarget(SIZE, SIZE, LAYERS, {
    depthBuffer: false,
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    anisotropy: 4,
  });
  const canvas = new WebGLRenderTarget(SIZE, SIZE, { samples: SAMPLES });
  const sprays = sprayTexture();
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader,
    fragmentShader,
    uniforms: {
      sprays: { value: sprays },
      spray: { value: 0 },
      above: { value: false },
      crown: { value: [0, 0] },
    },
    side: DoubleSide,
    blending: NoBlending,
  });
  const copying = createFullscreenMesh({
    fragmentShader: copy,
    uniforms: {
      flat2d: { value: null as Texture | null },
      stacked: { value: sprays },
      layer: { value: -1 },
    },
    blending: NoBlending,
  });
  const camera = new OrthographicCamera();
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.frustumCulled = false;

  const clearColor = { alpha: renderer.getClearAlpha() };
  renderer.setClearAlpha(0);
  const store = (layer: number, from: { sheet: Texture } | { spray: number }) => {
    const { uniforms } = copying.material;
    uniforms.layer.value = 'spray' in from ? from.spray : -1;
    uniforms.flat2d.value = 'sheet' in from ? from.sheet : null;
    renderer.setRenderTarget(portraits, layer);
    renderer.render(copying, camera);
  };
  for (const spray of SPRAYS) store(sprayLayer(spray), { spray: sprayLayer(spray) });
  CROWNS.forEach(({ base, radius }, crown) => {
    for (let look = 0; look < LOOKS; look++) {
      mesh.geometry = treeGeometry(growTree(crown, look));
      material.uniforms.crown.value = [base, radius * CROWN_MARGIN];
      for (const bare of [false, true])
        for (const above of [false, true]) {
          material.uniforms.spray.value = sprayLayer(dressOf(crown, bare));
          material.uniforms.above.value = above;
          renderer.setRenderTarget(canvas);
          renderer.clear();
          renderer.render(mesh, camera);
          store(portraitLayer(crown, look, bare, above), { sheet: canvas.texture });
        }
      mesh.geometry.dispose();
    }
  });
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clearColor.alpha);
  for (const used of [canvas, sprays, material, copying.material, copying.geometry]) used.dispose();
  return portraits;
}
