import { pixcoord2VecNest } from 'healpix-ts';
import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  LinearMipmapLinearFilter,
  Mesh,
  ShaderMaterial,
  Texture,
} from 'three';
import {
  DSS_GHOST_RADIUS,
  DSS_GHOSTS,
  DSS_PLATE_LIMIT,
  DSS_STRETCH,
  DSS_ZERO_POINT,
} from '../../core/photometry/dss.ts';
import { gridIndices } from '../geometry.ts';
import fragmentShader from '../shaders/survey.frag.glsl?raw';
import vertexShader from '../shaders/survey.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';

type Shared = SkyUniforms & Record<'plate' | 'resolvedShare', IUniform<Texture>>;

const FADE_MS = 350;
/** 底片光晕的亮度由 START 升至 END 时影像过渡为按公式续画，以影像零点（22 等）为单位；影像最亮约 6.4 */
const HALO = { START: 1, END: 3 };
/** 每边细分数，使瓦片弯曲边缘的误差远小于 1 像素 */
const SEGMENTS = 16;

function createGeometry(order: number, pixel: number) {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++)
    for (let j = 0; j <= SEGMENTS; j++) {
      const [ne, nw] = [i / SEGMENTS, j / SEGMENTS];
      positions.push(...pixcoord2VecNest(2 ** order, pixel, ne, nw));
      // HiPS 图像的列沿西北方向、行沿东北方向，已用亮星位置验证
      uvs.push(nw, ne);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(gridIndices(SEGMENTS));
  return geometry;
}

/** 已加载的瓦片。低级瓦片先画，高级瓦片淡入覆盖其上。 */
export class SurveyTile {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly texture: Texture;
  private readonly loadedAt = performance.now();

  constructor(order: number, pixel: number, image: ImageBitmap, shared: Shared) {
    this.texture = new Texture(image);
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = 4;
    this.texture.needsUpdate = true;
    this.mesh = new Mesh(
      createGeometry(order, pixel),
      new ShaderMaterial({
        glslVersion: GLSL3,
        defines: {
          STRETCH: DSS_STRETCH.toFixed(3),
          PLATE_LIMIT: DSS_PLATE_LIMIT.toExponential(6),
          HALO_START: HALO.START.toFixed(1),
          HALO_END: HALO.END.toFixed(1),
          GHOST_COUNT: DSS_GHOSTS.length,
          GHOST_RADIUS: DSS_GHOST_RADIUS.toFixed(6),
        },
        vertexShader: `${GLSL.atmosphere}\n${vertexShader}`,
        fragmentShader: `${GLSL.hAlpha}\n${fragmentShader}`,
        uniforms: {
          ...shared,
          map: { value: this.texture },
          opacity: { value: 0 },
          zeroPoint: { value: DSS_ZERO_POINT },
          ghosts: { value: DSS_GHOSTS.flat() },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  /** 返回 true 表示仍在淡入 */
  update(now: number, weight: number) {
    const progress = Math.min(1, (now - this.loadedAt) / FADE_MS);
    this.mesh.material.uniforms.opacity.value = progress * weight;
    return progress < 1;
  }

  dispose() {
    (this.texture.image as ImageBitmap).close();
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
