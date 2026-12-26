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
  Mesh,
  NoBlending,
  type Object3D,
  ShaderMaterial,
  Vector2,
  Vector3,
  type WebGLArrayRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { Forest } from '../../core/forest/forest.ts';
import { isBareInWinter } from '../../core/forest/forest-type.ts';
import { leaflessDays, PER_METER } from '../../core/forest/leaf-calendar.ts';
import { TREE, TREE_STRIDE } from '../../core/forest/planting.ts';
import { CROWDED, CROWNS, crownOf, growTree, LOOKS } from '../../core/forest/tree-shape.ts';
import { smoothstep } from '../../core/math/smoothstep.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import { mayShow, viewRadius } from '../../core/optics/projection.ts';
import { eastNorthOf, groundTrack } from '../../core/terrain/geodesy.ts';
import { smoothGroundAt } from '../../core/terrain/ground-levels.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer, type Vantage } from '../frame.ts';
import { REFLECTED } from '../mirror.ts';
import air from '../shaders/air.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import groundWeather from '../shaders/ground-weather.glsl?raw';
import lamps from '../shaders/lamps.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import seasonal from '../shaders/season.glsl?raw';
import snowfall from '../shaders/snow.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import fragmentShader from '../shaders/tree.frag.glsl?raw';
import tree from '../shaders/tree.glsl?raw';
import cover from '../shaders/tree-cover.glsl?raw';
import seen from '../shaders/tree-seen.vert.glsl?raw';
import shadowFragment from '../shaders/tree-shadow.frag.glsl?raw';
import shadow from '../shaders/tree-shadow.vert.glsl?raw';
import underTrees from '../shaders/under-trees.glsl?raw';
import type { Caster } from '../shadows.ts';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { PORTRAIT_DEFINES, paintTrees, treeGeometry } from '../tree-atlas.ts';
import type { GroundLayer } from './ground-layer.ts';
import { ROAD_DEFINES } from './road-uniforms.ts';
import { SEASON_DEFINES } from './season-uniforms.ts';
import { SNOW_DEFINES } from './snow-uniforms.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

/** 刚载入时逐渐显现所用的时间，毫秒 */
const FADE_MS = 900;
/** 这么远以内的树画出枝叶，与 shaders/tree.glsl 的 MESH_RANGE 一致；走开这么远后重新挑选，米 */
const MESH_REACH_M = 46;
const RESELECT_M = 2;
/** 每种样子至多画这么多棵；四周全是同一种时约 240 棵 */
const MOST_NEARBY = 400;
/** 画像按远近与方位分块，画面以外的块不画；米 */
const RINGS_M = [0, 120, 450, 900, 1_500];
const SECTORS = 12;
/** 各块之中，树根高低相差至多这么大，米：只用来判断是否在画面以内 */
const RELIEF_M = 400;
/** 近处的树是否在画面以内，放宽这么多，米：脚边画的是平坡，与高程有出入 */
const SPARE_M = 3;

const DEFINES = {
  ...TERRAIN_DEFINES,
  ...SNOW_DEFINES,
  ...ROAD_DEFINES,
  ...SEASON_DEFINES,
  ...PORTRAIT_DEFINES,
  CROWDED: CROWDED.toFixed(3),
  LEAF_FALL_PER_M: (-PER_METER.leafFall).toFixed(5),
  LEAF_OUT_PER_M: PER_METER.leafOut.toFixed(5),
};
const CROWN_TABLE = `const vec3 CROWNS[${CROWNS.length}] = vec3[](${CROWNS.map(
  ({ base, radius, droop }) => `vec3(${[base, radius, droop].map((n) => n.toFixed(4))})`,
).join(', ')});`;
const PLACING = [terrain, seasonal, CROWN_TABLE, tree].join('\n');
/** 远处的树每棵只在四角算一次的光 */
const LIT = [GLSL.clouds, terrain, daylight, groundWeather, snowfall, lamps].join('\n');
const FRAGMENT = [
  GLSL.clouds,
  GLSL.view,
  terrain,
  cover,
  daylight,
  underTrees,
  air,
  groundWeather,
  snowfall,
  lamps,
  fragmentShader,
].join('\n');
const DEPTH_ONLY = [
  GLSL.constants,
  terrain,
  cover,
  // 第四通道决定多重采样中盖住几个，因此只写深度时也要给出
  'out vec4 color;\nvoid main() { color = vec4(foliageSeen().a); }',
].join('\n');

/** 一组树的位置与颜色，附在某种形状上。形状不能与别的共用：释放时会一同释放 */
function instanced(shape: BufferGeometry, trees: Float32Array, tints: Uint8Array) {
  const geometry = new InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes))
    geometry.setAttribute(name, attribute);
  geometry.setIndex(shape.index);
  const buffer = new InstancedInterleavedBuffer(trees, TREE_STRIDE);
  geometry.setAttribute('stand', new InterleavedBufferAttribute(buffer, 4, 0));
  geometry.setAttribute('nature', new InterleavedBufferAttribute(buffer, 4, 4));
  const colors = new InstancedInterleavedBuffer(tints, 4);
  geometry.setAttribute('tint', new InterleavedBufferAttribute(colors, 4, 0, true));
  geometry.instanceCount = trees.length / TREE_STRIDE;
  return geometry;
}

/** 朝着眼睛的一块画像 */
function cardShape() {
  const geometry = new BufferGeometry();
  const corners = [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0];
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  return geometry;
}

/** 投影子用的三块：两块竖立，一块平放；见 tree-shadow.vert.glsl */
function shadowShape() {
  const [positions, portraits, indices]: number[][] = [[], [], []];
  for (const place of [
    (u: number, v: number) => [u, 0, v],
    (u: number, v: number) => [0, u, v],
    (u: number, v: number) => [u, 2 * v - 1, 0],
  ]) {
    const first = positions.length / 3;
    for (const [u, v] of [
      [-1, 0],
      [1, 0],
      [-1, 1],
      [1, 1],
    ]) {
      // biome-ignore format: 四个角
      positions.push(...place(u, v));
      portraits.push(0.5 + 0.5 * u, v, Number(first === 8));
    }
    indices.push(...[0, 1, 2, 2, 1, 3].map((i) => first + i));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('portrait', new BufferAttribute(new Float32Array(portraits), 3));
  geometry.setIndex(indices);
  return geometry;
}

/** 某几棵树的数值与颜色 */
function pick({ trees, tints }: Pick<Forest, 'trees' | 'tints'>, chosen: number[]) {
  const picked = {
    trees: new Float32Array(chosen.length * TREE_STRIDE),
    tints: new Uint8Array(chosen.length * 4),
  };
  chosen.forEach((from, to) => {
    const start = from * TREE_STRIDE;
    picked.trees.set(trees.subarray(start, start + TREE_STRIDE), to * TREE_STRIDE);
    picked.tints.set(tints.subarray(4 * from, 4 * from + 4), 4 * to);
  });
  return picked;
}

/** 按远近与方位分块，由近到远 */
function chunksOf({ trees }: Forest, count: number) {
  const chunks = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const [east, north] = trees.subarray(i * TREE_STRIDE + TREE.east, i * TREE_STRIDE + 2);
    const away = Math.hypot(east, north);
    const ring = RINGS_M.findLastIndex((from) => away >= from);
    const sector = Math.floor((Math.atan2(east, north) / (2 * Math.PI) + 1) * SECTORS) % SECTORS;
    // 最近的一圈总在四周，不必再分
    const key = ring * SECTORS + (ring === 0 ? 0 : sector);
    const chunk = chunks.get(key);
    if (chunk) chunk.push(i);
    else chunks.set(key, [i]);
  }
  return [...chunks].sort(([a], [b]) => a - b).map(([, chosen]) => chosen);
}

/** 眼睛四周的一棵 */
interface Close {
  index: number;
  /** 属于 nearby 中的哪一组 */
  group: number;
  /** 半腰处相对眼睛的位置，以及由此到树梢与枝头的距离，米 */
  middle: Vec3;
  reachM: number;
}

interface Chunk {
  meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];
  center: [east: number, north: number];
  radiusM: number;
}

/** 某处的一个球是否可能出现在画面中、倒影中 */
function seenIn({ view, waterLevelM }: FrameState) {
  const radius = viewRadius(view);
  const [x, y, z] = view.forward;
  return (at: Vec3, reachM: number): [direct: boolean, mirrored: boolean] => [
    mayShow(view.forward, radius, at, reachM),
    waterLevelM !== null && mayShow([x, y, -z], radius, at, reachM),
  ];
}

/** 四周的树林。接在建筑之后绘制，由深度缓冲决定与山体、楼房、彼此之间的遮挡。 */
export class TreesLayer implements SkyLayer, Caster {
  readonly pass = 'celestial';
  readonly object = new Group();
  readonly casting = new Group();
  placement = {};
  extent: Caster['extent'] = null;
  private readonly uniforms = {
    forestShift: { value: new Vector2() },
    leafless: { value: new Vector2() },
    bareInWinter: { value: false },
    foliage: { value: null as WebGLArrayRenderTarget['texture'] | null },
    grown: { value: 1 },
  };
  private portraits: WebGLArrayRenderTarget | null = null;
  private readonly materials;
  private readonly shadowMaterial;
  /** 近处的树，每种树冠的每一棵各一组 */
  private readonly nearby: Mesh<InstancedBufferGeometry, ShaderMaterial>[][];
  private close: Close[] = [];
  /** 其中画出来的有哪些；重新挑过、还没有画时为 null，一棵也没有时才知道要撤下原来的 */
  private drawn: Close[] | null = null;
  private chunks: Chunk[] = [];
  private shadow: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
  private forest: Forest | null = null;
  private season: FrameState['season'] = null;
  private count = 0;
  /** 上次挑选近处的树时，眼睛在哪里 */
  private selectedAt: Vector2 | null = null;
  private fadeStart = 0;

  constructor(
    private readonly shared: SkyUniforms,
    private readonly ground: GroundLayer,
  ) {
    this.materials = { mesh: this.createMaterials(true), card: this.createMaterials(false) };
    this.shadowMaterial = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: DEFINES,
      vertexShader: `${GLSL.constants}\n${PLACING}\n${shadow}`,
      fragmentShader: shadowFragment,
      uniforms: { ...ground.uniforms, ...this.uniforms },
      side: DoubleSide,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    this.nearby = CROWNS.flatMap((_, crown) =>
      Array.from({ length: LOOKS }, (_, look) => {
        const trees = new Float32Array(MOST_NEARBY * TREE_STRIDE);
        const tints = new Uint8Array(MOST_NEARBY * 4);
        const geometry = instanced(treeGeometry(growTree(crown, look)), trees, tints);
        geometry.instanceCount = 0;
        return this.addMeshes(geometry, this.materials.mesh);
      }),
    );
    // 一直留着空的一块，着色器便会预先编译
    this.addMeshes(
      instanced(cardShape(), new Float32Array(), new Uint8Array()),
      this.materials.card,
    );
  }

  private createMaterials(isMesh: boolean) {
    const defines = isMesh ? { ...DEFINES, MESH: true } : DEFINES;
    const common = {
      glslVersion: GLSL3,
      defines,
      vertexShader: [GLSL.constants, PLACING, placed, seen].join('\n'),
      uniforms: { ...this.shared, ...this.ground.uniforms, ...this.uniforms },
      side: DoubleSide,
      transparent: true, // 与其他图层一起按 renderOrder 排序
      blending: NoBlending,
      // 叶缘只盖住一部分的像素，由多重采样画出，不必由远到近排序
      alphaToCoverage: true,
    } as const;
    // 分两遍画：先只写深度，再给看得见的像素着色，见 building-meshes.ts
    const depth = new ShaderMaterial({
      ...common,
      fragmentShader: DEPTH_ONLY,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetUnits: 2,
    });
    const visible = new ShaderMaterial({
      ...common,
      ...(!isMesh && {
        defines: { ...defines, LIT: true },
        vertexShader: [LIT, seasonal, CROWN_TABLE, tree, placed, seen].join('\n'),
      }),
      fragmentShader: FRAGMENT,
      depthFunc: LessEqualDepth,
      depthWrite: false,
    });
    return [depth, visible];
  }

  private addMeshes(geometry: InstancedBufferGeometry, materials: ShaderMaterial[]) {
    return materials.map((material, pass) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = RENDER_ORDER.trees + pass;
      mesh.layers.enable(REFLECTED);
      this.object.add(mesh);
      return mesh;
    });
  }

  /** 首次用到时画好各种树的画像 */
  prepare(renderer: WebGLRenderer) {
    if (this.portraits || !this.forest) return;
    this.portraits = paintTrees(renderer);
    this.uniforms.foliage.value = this.portraits.texture;
  }

  update(frame: FrameState) {
    const { forest, ground, vantage, now } = frame;
    const count = forest && forest === ground?.forest ? forest.trees.length : 0;
    // 留着的是原来的树林时，远处的地面没有抬高，只画近处的
    const shown = forest ? (count > 0 ? count / TREE_STRIDE : forest.nearCount) : 0;
    if (forest !== this.forest || shown !== this.count) this.replace(forest, shown, frame);
    // 有没有落叶要看当季的影像，影子也随之改变
    if (frame.season !== this.season) this.placement = {};
    this.season = frame.season;
    this.object.visible = frame.layers.ground && shown > 0;
    this.extent = null;
    if (!this.object.visible || !forest || !ground || !vantage) return false;
    const [east, north] = eastNorthOf(vantage)(forest.site);
    this.uniforms.forestShift.value.set(east, north);
    const { sinceFall, untilOut } = leaflessDays(frame.timeMs, vantage.latitude);
    this.uniforms.leafless.value.set(sinceFall, untilOut);
    this.uniforms.bareInWinter.value = isBareInWinter(vantage.latitude);
    if (this.select(forest, shown, ground, vantage)) this.drawn = null;
    this.drawClose(forest, frame);
    this.extent = this.reachOf(forest, ground, vantage);
    this.cull(frame);
    const progress = frame.reducedMotion ? 1 : smoothstep(0, FADE_MS, now - this.fadeStart);
    this.uniforms.grown.value = progress;
    return progress < 1;
  }

  private replace(forest: Forest | null, count: number, { now }: FrameState) {
    // 只是换了份地形时，同一处的树没有变，不必重新显现
    if (!this.forest) this.fadeStart = now;
    this.clear();
    this.forest = forest;
    this.count = count;
    this.selectedAt = null;
    this.placement = {};
    if (!forest || count === 0) return;
    this.chunks = chunksOf(forest, count).map((chosen) => {
      const { trees, tints } = pick(forest, chosen);
      const span = (axis: number) => {
        const values = chosen.map((i) => forest.trees[i * TREE_STRIDE + axis]);
        return [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))];
      };
      const [[west, east], [south, north]] = [span(TREE.east), span(TREE.north)];
      return {
        meshes: this.addMeshes(instanced(cardShape(), trees, tints), this.materials.card),
        center: [(west + east) / 2, (south + north) / 2],
        radiusM: Math.hypot(east - west, north - south) / 2,
      };
    });
    const near = forest.nearCount;
    this.shadow = new Mesh(
      instanced(
        shadowShape(),
        forest.trees.subarray(0, near * TREE_STRIDE),
        forest.tints.subarray(0, 4 * near),
      ),
      this.shadowMaterial,
    );
    this.shadow.frustumCulled = false;
    this.casting.add(this.shadow);
  }

  /** 眼睛走动后，重新挑出四周画出枝叶的树；返回是否重挑过 */
  private select(
    forest: Forest,
    count: number,
    { levels }: NonNullable<FrameState['ground']>,
    vantage: Vantage,
  ) {
    const { value: shift } = this.uniforms.forestShift;
    if (this.selectedAt && this.selectedAt.distanceTo(shift) < RESELECT_M) return false;
    this.selectedAt = shift.clone();
    this.close = [];
    for (let index = 0; index < count; index++) {
      const values = forest.trees.subarray(index * TREE_STRIDE, (index + 1) * TREE_STRIDE);
      const [east, north] = [values[TREE.east] + shift.x, values[TREE.north] + shift.y];
      const away = Math.hypot(east, north);
      if (away > MESH_REACH_M + RESELECT_M) continue;
      const crown = crownOf(values[TREE.kind], values[TREE.crowding]);
      // 与 shaders/tree.glsl 的 treeAt 一致
      const look = Math.floor(values[TREE.chance] * 97) % LOOKS;
      const heightM = values[TREE.heightM];
      const at = groundTrack(vantage, Math.atan2(east, north))(away);
      const middle = smoothGroundAt(levels, ...at) - vantage.eyeLevelM + heightM / 2;
      const radiusM = CROWNS[crown].radius * heightM * values[TREE.width];
      this.close.push({
        index,
        group: crown * LOOKS + look,
        middle: [east, north, middle],
        reachM: Math.hypot(heightM / 2, radiusM) + RESELECT_M + SPARE_M,
      });
    }
    return true;
  }

  /** 近处的树有许多枝叶，只画画面与倒影中看得到的 */
  private drawClose(forest: Forest, frame: FrameState) {
    const isShown = seenIn(frame);
    const shown = this.close.filter(({ middle, reachM }) => isShown(middle, reachM).some(Boolean));
    const { drawn } = this;
    if (drawn?.length === shown.length && drawn.every((tree, i) => tree === shown[i])) return;
    this.drawn = shown;
    const groups: number[][] = this.nearby.map(() => []);
    for (const { group, index } of shown) groups[group].push(index);
    groups.forEach((chosen, group) => {
      const picked = pick(forest, chosen.slice(0, MOST_NEARBY));
      const [{ geometry }] = this.nearby[group];
      geometry.instanceCount = picked.trees.length / TREE_STRIDE;
      for (const [name, values] of [
        ['stand', picked.trees],
        ['tint', picked.tints],
      ] as const) {
        const { data } = geometry.getAttribute(name) as InterleavedBufferAttribute;
        data.array.set(values);
        data.clearUpdateRanges();
        data.addUpdateRange(0, values.length);
        data.needsUpdate = values.length > 0;
      }
    });
  }

  /** 近处的树最低与最高到哪里，相对眼睛，米 */
  private reachOf(
    { site, trees, nearCount }: Forest,
    { levels }: NonNullable<FrameState['ground']>,
    { eyeLevelM }: Vantage,
  ) {
    if (nearCount === 0) return null;
    const { x, y } = this.uniforms.forestShift.value;
    const up = smoothGroundAt(levels, site.latitude, site.longitude) - eyeLevelM;
    const last = (nearCount - 1) * TREE_STRIDE;
    const slope = Math.hypot(trees[last], trees[last + 1]);
    return { shift: new Vector3(x, y, up), lowestM: up - slope, highestM: up + slope };
  }

  /** 画面与倒影中看不到的块不画 */
  private cull(frame: FrameState) {
    const { x, y } = this.uniforms.forestShift.value;
    const isShown = seenIn(frame);
    for (const { meshes, center, radiusM } of this.chunks) {
      const at: Vec3 = [center[0] + x, center[1] + y, 0];
      const [direct, mirrored] = isShown(at, Math.hypot(radiusM, RELIEF_M));
      for (const { layers } of meshes) {
        layers.disableAll();
        if (direct) layers.enable(0);
        if (mirrored) layers.enable(REFLECTED);
      }
    }
  }

  private clear() {
    for (const { meshes } of this.chunks) this.remove(this.object, ...meshes);
    if (this.shadow) this.remove(this.casting, this.shadow);
    this.chunks = [];
    this.shadow = null;
  }

  private remove(parent: Object3D, ...meshes: Mesh[]) {
    parent.remove(...meshes);
    for (const { geometry } of meshes) geometry.dispose();
  }

  dispose() {
    this.clear();
    for (const meshes of this.nearby) this.remove(this.object, ...meshes);
    for (const material of [...this.materials.mesh, ...this.materials.card, this.shadowMaterial])
      material.dispose();
    this.portraits?.dispose();
  }
}
