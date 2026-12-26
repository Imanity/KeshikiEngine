import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GLSL3,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  RepeatWrapping,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { COOL_LAMP, HOME_WINDOW, OFFICE_WINDOW, WARM_LAMP } from '../../core/buildings/lamps.ts';
import { HIGHEST_LAMP_M, MOST_LAMP_LUX } from '../../core/buildings/landmark.ts';
import { WALL_STRIDE } from '../../core/buildings/massing.ts';
import { FACES } from '../../core/buildings/photo-light.ts';
import type { ModelPart, Photo } from '../../data/building-models.ts';
import type { Buildings } from '../../data/buildings.ts';
import air from '../shaders/air.glsl?raw';
import fragmentShader from '../shaders/building.frag.glsl?raw';
import building from '../shaders/building.glsl?raw';
import model from '../shaders/building-model.vert.glsl?raw';
import roof from '../shaders/building-roof.vert.glsl?raw';
import wall from '../shaders/building-wall.vert.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { emptyGeometry } from './empty-geometry.ts';
import type { GroundLayer } from './ground-layer.ts';
import { placeholder } from './map-texture.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

const vector = (values: number[]) => `vec3(${values.map((v) => v.toFixed(5)).join(', ')})`;
const DEFINES = {
  ...TERRAIN_DEFINES,
  FACES,
  WARM_LAMP: vector(WARM_LAMP),
  COOL_LAMP: vector(COOL_LAMP),
  HOME_WINDOW: HOME_WINDOW.toFixed(1),
  OFFICE_WINDOW: OFFICE_WINDOW.toFixed(1),
  MOST_LAMP_LUX: MOST_LAMP_LUX.toFixed(1),
  HIGHEST_LAMP_M: HIGHEST_LAMP_M.toFixed(1),
};
const FRAGMENT = [GLSL.clouds, GLSL.view, terrain, daylight, air, fragmentShader].join('\n');

/** 每帧传送的贴图，像素；实测每百万像素 2–6 毫秒 */
const PIXELS_PER_FRAME = 1e6;

/** 每面墙一个四边形 */
function createWalls({ walls, wallTints }: Buildings) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const buffer = new InstancedInterleavedBuffer(walls, WALL_STRIDE);
  ['ends', 'rise', 'bays'].forEach((name, i) => {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, 4 * i));
  });
  const tints = new InstancedInterleavedBuffer(wallTints, 4);
  geometry.setAttribute('wallTint', new InterleavedBufferAttribute(tints, 4, 0, true));
  geometry.instanceCount = walls.length / WALL_STRIDE;
  return geometry;
}

function createRoofs({ roofs, roofNormals, roofTints }: Buildings) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(roofs, 3));
  geometry.setAttribute('normal', new BufferAttribute(roofNormals, 4, true));
  geometry.setAttribute('roofTint', new BufferAttribute(roofTints, 4, true));
  return geometry;
}

function createModel({ positions, normals, uvs, panes, tints, glows, indices }: ModelPart) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 4, true));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('panes', new BufferAttribute(panes, 4));
  geometry.setAttribute('modelTint', new BufferAttribute(tints, 4, true));
  if (glows.length > 0) geometry.setAttribute('glow', new BufferAttribute(glows, 4, true));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

function createPhoto({ image, repeats }: Photo) {
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  if (repeats) [texture.wrapS, texture.wrapT] = [RepeatWrapping, RepeatWrapping];
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** 一份建筑的全部形体；新旧两份交替时各自有一套，同时画在画面中 */
export class BuildingMeshes {
  readonly object = new Group();
  /** 只画深度，供求影子 */
  readonly casting = new Group();
  readonly uniforms = {
    /** 坐标的原点（载入时机位的地面）相对眼睛的位移；移动后，新的建筑就绪前仍是原来的 */
    shift: { value: new Vector3() },
    /** 画出其中的哪些像素：新的一份由 0 到某处，旧的由那里到 1 */
    shown: { value: new Vector2(0, 1) },
    /** 亮着灯的窗所占的比例 */
    litShares: { value: new Vector2() },
    /** 地标的夜间照明是否亮着，0 或 1 */
    floodlit: { value: 0 },
  };

  /** 还没有传到显卡的贴图 */
  private readonly waiting: Texture[] = [];

  /** 没有给出建筑时为空的形体，供预先编译着色器 */
  constructor(
    readonly buildings: Buildings | null,
    private readonly shared: SkyUniforms & GroundLayer['terrain'],
    /** 供倒影辨认，见 mirror.ts */
    layers = 1,
  ) {
    this.add(wall, buildings ? createWalls(buildings) : emptyGeometry('position'));
    this.add(roof, buildings ? createRoofs(buildings) : emptyGeometry('position', 'normal'));
    if (!buildings) {
      const empty = () => emptyGeometry('position', 'normal', 'uv');
      this.add(model, empty());
      this.add(model, empty(), { texture: placeholder([0, 0, 0]), gains: [] });
    }
    for (const part of buildings?.models ?? []) {
      const photo = part.photo && { ...part.photo, texture: createPhoto(part.photo) };
      if (photo) this.waiting.push(photo.texture);
      this.add(model, createModel(part), photo);
    }
    this.object.traverse((object) => {
      object.layers.mask = layers;
    });
  }

  /** 相对眼睛的位移，以及最低与最高处，米 */
  get extent() {
    if (!this.buildings) return null;
    const { lowestM, highestM } = this.buildings;
    const shift = this.uniforms.shift.value;
    return { shift, lowestM: lowestM + shift.z, highestM: highestM + shift.z };
  }

  get isUploaded() {
    return this.waiting.length === 0;
  }

  /** 传送一部分贴图；全部放在一帧里会停顿 0.1–0.2 秒 */
  upload(renderer: WebGLRenderer) {
    let pixels = 0;
    while (pixels < PIXELS_PER_FRAME) {
      const texture = this.waiting.pop();
      if (!texture) return;
      renderer.initTexture(texture);
      const { width, height } = texture.image as ImageBitmap;
      pixels += width * height;
    }
  }

  private add(
    shape: string,
    geometry: BufferGeometry,
    photo: { texture: Texture; gains: ArrayLike<number> } | null = null,
  ) {
    // 不按大小剔除，也不必由 three 逐个顶点去求
    geometry.boundingSphere = new Sphere();
    const vertexShader = `${GLSL.constants}\n${placed}\n${building}\n${shape}`;
    const gains = Array.from({ length: FACES }, (_, i) =>
      new Vector3().fromArray(photo?.gains ?? [], 3 * i),
    );
    const visible = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: photo ? { ...DEFINES, PHOTOGRAPHED: true } : DEFINES,
      vertexShader,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...this.shared,
        ...this.uniforms,
        ...(photo && {
          photo: { value: photo.texture },
          photoGains: { value: gains },
        }),
      },
      side: DoubleSide,
      transparent: true, // 与其他图层一起按 renderOrder 排序
      blending: NoBlending,
    });
    // 没有夜间照明的形体不必带上这一项
    Object.assign(visible.defaultAttributeValues, { glow: [0, 0, 0, 0] });
    const casting = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: { CASTING: true },
      vertexShader,
      fragmentShader: 'void main() {}',
      uniforms: this.uniforms,
      side: DoubleSide,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    const [mesh, shadow] = [new Mesh(geometry, visible), new Mesh(geometry, casting)];
    for (const each of [mesh, shadow]) each.frustumCulled = false;
    this.object.add(mesh);
    this.casting.add(shadow);
  }

  set renderOrder(order: number) {
    for (const mesh of this.object.children) mesh.renderOrder = order;
  }

  dispose() {
    for (const child of [...this.object.children, ...this.casting.children]) {
      const { geometry, material } = child as Mesh<BufferGeometry, ShaderMaterial>;
      geometry.dispose();
      (material.uniforms.photo?.value as Texture | undefined)?.dispose();
      material.dispose();
    }
  }
}
