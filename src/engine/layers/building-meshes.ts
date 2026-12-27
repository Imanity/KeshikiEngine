import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GLSL3,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LessEqualDepth,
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
import { type Bounds, countWithin, ROAMING_M, type Sector } from '../../core/buildings/sectors.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import { mayShow, type ViewFrame, viewRadius } from '../../core/optics/projection.ts';
import type { ModelPart, Photo } from '../../data/building-models.ts';
import type { Buildings } from '../../data/buildings.ts';
import { RENDER_ORDER } from '../frame.ts';
import { REFLECTED } from '../mirror.ts';
import air from '../shaders/air.glsl?raw';
import fragmentShader from '../shaders/building.frag.glsl?raw';
import building from '../shaders/building.glsl?raw';
import model from '../shaders/building-model.vert.glsl?raw';
import roof from '../shaders/building-roof.vert.glsl?raw';
import seen from '../shaders/building-seen.glsl?raw';
import wall from '../shaders/building-wall.vert.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import groundWeather from '../shaders/ground-weather.glsl?raw';
import lamps from '../shaders/lamps.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import snowfall from '../shaders/snow.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { emptyGeometry } from './empty-geometry.ts';
import type { GroundLayer } from './ground-layer.ts';
import { placeholder } from './map-texture.ts';
import { ROAD_DEFINES } from './road-uniforms.ts';
import { SNOW_DEFINES } from './snow-uniforms.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

const vector = (values: number[]) => `vec3(${values.map((v) => v.toFixed(5)).join(', ')})`;
const DEFINES = {
  ...TERRAIN_DEFINES,
  ...SNOW_DEFINES,
  ...ROAD_DEFINES,
  FACES,
  WARM_LAMP: vector(WARM_LAMP),
  COOL_LAMP: vector(COOL_LAMP),
  HOME_WINDOW: HOME_WINDOW.toFixed(1),
  OFFICE_WINDOW: OFFICE_WINDOW.toFixed(1),
  MOST_LAMP_LUX: MOST_LAMP_LUX.toFixed(1),
  HIGHEST_LAMP_M: HIGHEST_LAMP_M.toFixed(1),
};
const FRAGMENT = [
  GLSL.clouds,
  GLSL.view,
  terrain,
  seen,
  daylight,
  air,
  groundWeather,
  snowfall,
  lamps,
  fragmentShader,
].join('\n');
const DEPTH_ONLY = [GLSL.constants, terrain, seen, 'void main() { seenAlong(); }'].join('\n');

/** 每帧传送的贴图，像素；实测每百万像素 2–6 毫秒 */
const PIXELS_PER_FRAME = 1e6;

/** 同样的形体，但可以另外规定画出其中的多少 */
function share<T extends BufferGeometry>(geometry: T, shared: T) {
  for (const [name, attribute] of Object.entries(geometry.attributes))
    shared.setAttribute(name, attribute);
  shared.setIndex(geometry.index);
  shared.boundingSphere = geometry.boundingSphere;
  return shared;
}

/** 每面墙一个四边形 */
function createWalls({ walls, wallTints }: Buildings, [first, count]: Sector['walls']) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const part = <T extends Float32Array | Uint8Array>(data: T, stride: number) =>
    new InstancedInterleavedBuffer(data.subarray(first * stride, (first + count) * stride), stride);
  const buffer = part(walls, WALL_STRIDE);
  ['ends', 'rise', 'bays'].forEach((name, i) => {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, 4 * i));
  });
  const tints = part(wallTints, 4);
  geometry.setAttribute('wallTint', new InterleavedBufferAttribute(tints, 4, 0, true));
  geometry.instanceCount = count;
  return geometry;
}

function createRoofs(
  { roofs, roofNormals, roofTints }: Buildings,
  [first, count]: Sector['roofs'],
) {
  const geometry = new BufferGeometry();
  const part = <T extends Float32Array | Int8Array | Uint8Array>(data: T, stride: number) =>
    data.subarray(3 * first * stride, 3 * (first + count) * stride);
  geometry.setAttribute('position', new BufferAttribute(part(roofs, 3), 3));
  geometry.setAttribute('normal', new BufferAttribute(part(roofNormals, 4), 4, true));
  geometry.setAttribute('roofTint', new BufferAttribute(part(roofTints, 4), 4, true));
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

type Materials = ReturnType<BuildingMeshes['createMaterials']>;
/** 眼睛离原点的水平距离与高度改变后，重新决定画出多少，米 */
type Trim = (awayM: number, heightM: number) => void;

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
    /** 地标的灯是否亮着，0 或 1：午夜熄灭的，与彻夜亮着的 */
    landmarkLamps: { value: new Vector2() },
  };

  /** 还没有传到显卡的贴图 */
  private readonly waiting: Texture[] = [];
  /** 各块在画面与倒影中的形体；空的形体没有范围 */
  private readonly pieces: { bounds: Bounds | null; meshes: Mesh[]; trim: Trim }[] = [];

  /** 没有给出建筑时为空的形体，供预先编译着色器 */
  constructor(
    readonly buildings: Buildings | null,
    private readonly shared: SkyUniforms &
      GroundLayer['terrain'] &
      GroundLayer['snowfall'] &
      GroundLayer['roadway'],
  ) {
    if (!buildings) {
      const empty = () => emptyGeometry('position', 'normal', 'uv');
      this.add(this.createMaterials(wall), emptyGeometry('position'));
      this.add(this.createMaterials(roof), emptyGeometry('position', 'normal'));
      this.add(this.createMaterials(model), empty());
      const photo = { texture: placeholder([0, 0, 0]), gains: [] };
      this.add(this.createMaterials(model, photo), empty());
      return;
    }
    const [walls, roofs] = [this.createMaterials(wall), this.createMaterials(roof)];
    for (const sector of buildings.sectors) {
      if (sector.walls[1] > 0) this.addWalls(walls, buildings, sector);
      if (sector.roofs[1] > 0) this.addRoofs(roofs, buildings, sector);
    }
    for (const part of buildings.models) {
      const photo = part.photo && { ...part.photo, texture: createPhoto(part.photo) };
      if (photo) this.waiting.push(photo.texture);
      this.add(this.createMaterials(model, photo), createModel(part), part.bounds);
    }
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

  /** 按眼睛所在放好 */
  place(east: number, north: number, up: number) {
    this.uniforms.shift.value.set(east, north, up);
    // 着色器自行平移；这里供 three 求影子时剔除光照不到的块
    this.casting.position.set(east, north, up);
  }

  /** 画面与倒影中看不到的块不画。reflected 为倒影中的建筑抬高多少，米；没有倒影时为 null */
  cull(view: ViewFrame, reflected: number | null) {
    const { x, y, z } = this.uniforms.shift.value;
    const radius = viewRadius(view);
    const [fx, fy, fz] = view.forward;
    for (const { bounds, meshes, trim } of this.pieces) {
      if (!bounds) continue;
      const { center, radiusM } = bounds;
      const at: Vec3 = [center[0] + x, center[1] + y, center[2] + z];
      const direct = mayShow(view.forward, radius, at, radiusM);
      const mirrored =
        reflected !== null &&
        mayShow([fx, fy, -fz], radius, [at[0], at[1], at[2] + reflected], radiusM);
      for (const { layers } of meshes) {
        layers.disableAll();
        if (direct) layers.enable(0);
        if (mirrored) layers.enable(REFLECTED);
      }
      if (direct || mirrored) trim(Math.hypot(x, y), -z);
    }
  }

  /** 背向眼睛的墙不画。眼睛离原点多远，就可能看见多远以内才看得见的 */
  private addWalls(materials: Materials, buildings: Buildings, sector: Sector) {
    const geometry = createWalls(buildings, sector.walls);
    const seen = share(geometry, new InstancedBufferGeometry());
    this.add(materials, geometry, sector, seen, (away) => {
      seen.instanceCount = countWithin(buildings.wallReaches, sector.walls, away);
    });
  }

  /** 高过眼睛的平屋顶不画 */
  private addRoofs(materials: Materials, buildings: Buildings, sector: Sector) {
    const geometry = createRoofs(buildings, sector.roofs);
    const seen = share(geometry, new BufferGeometry());
    this.add(materials, geometry, sector, seen, (away, height) => {
      const limit = away < ROAMING_M ? height : Number.POSITIVE_INFINITY;
      seen.setDrawRange(0, 3 * countWithin(buildings.roofHeights, sector.roofs, limit));
    });
  }

  private createMaterials(
    shape: string,
    photo: { texture: Texture; gains: ArrayLike<number> } | null = null,
  ) {
    const vertexShader = `${GLSL.constants}\n${placed}\n${building}\n${shape}`;
    const gains = Array.from({ length: FACES }, (_, i) =>
      new Vector3().fromArray(photo?.gains ?? [], 3 * i),
    );
    const common = { glslVersion: GLSL3, vertexShader, side: DoubleSide };
    const uniforms = { ...this.shared, ...this.uniforms };
    /*
     * 分两遍画：先只写深度，再给看得见的像素着色。城里的楼一层层地互相遮挡，
     * 直接绘制时，同一像素要把后面的十来面墙都算一遍。
     */
    const depth = new ShaderMaterial({
      ...common,
      defines: TERRAIN_DEFINES,
      fragmentShader: DEPTH_ONLY,
      uniforms,
      transparent: true, // 与其他图层一起按 renderOrder 排序
      colorWrite: false,
      // 两遍的着色器不同，深度的末位或许不一致，因此退后一点
      polygonOffset: true,
      polygonOffsetUnits: 2,
    });
    const visible = new ShaderMaterial({
      ...common,
      defines: photo ? { ...DEFINES, PHOTOGRAPHED: true } : DEFINES,
      fragmentShader: FRAGMENT,
      uniforms: {
        ...uniforms,
        ...(photo && {
          photo: { value: photo.texture },
          photoGains: { value: gains },
        }),
      },
      transparent: true,
      blending: NoBlending,
      depthFunc: LessEqualDepth,
      depthWrite: false,
    });
    // 没有夜间照明的形体不必带上这一项
    Object.assign(visible.defaultAttributeValues, { glow: [0, 0, 0, 0] });
    const casting = new ShaderMaterial({
      ...common,
      defines: { CASTING: true },
      fragmentShader: 'void main() {}',
      uniforms: this.uniforms,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    return { depth, visible, casting };
  }

  private add(
    { depth, visible, casting }: Materials,
    geometry: BufferGeometry,
    bounds: Bounds | null = null,
    /** 画面与倒影中所用的；影子总要画出全部 */
    seen = geometry,
    trim: Trim = () => {},
  ) {
    geometry.boundingSphere = new Sphere(
      new Vector3(...(bounds?.center ?? [0, 0, 0])),
      bounds?.radiusM ?? 0,
    );
    const meshes = [new Mesh(seen, depth), new Mesh(seen, visible)];
    meshes.forEach((mesh, pass) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = RENDER_ORDER.buildings + pass;
      this.object.add(mesh);
    });
    const shadow = new Mesh(geometry, casting);
    shadow.frustumCulled = bounds !== null;
    this.casting.add(shadow);
    this.pieces.push({ bounds, meshes, trim });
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
