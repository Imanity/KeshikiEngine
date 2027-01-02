import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GLSL3,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  LessEqualDepth,
  Mesh,
  NoBlending,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { LoneTree } from '../../core/buildings/lone-tree.ts';
import { leafDatesAt, leavesAt } from '../../core/forest/leaf-calendar.ts';
import { TREE_VERTEX_STRIDE } from '../../core/forest/tree-shape.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import type { Buildings } from '../../data/buildings.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { REFLECTED } from '../mirror.ts';
import vertexShader from '../shaders/lone-tree.vert.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import shadowFragment from '../shaders/tree-shadow.frag.glsl?raw';
import type { Caster } from '../shadows.ts';
import { shiftFrom } from '../shift-from.ts';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import type { GroundLayer } from './ground-layer.ts';
import { TREE_COLOR, TREE_DEFINES, TREE_DEPTH } from './tree-shaders.ts';
import type { TreesLayer } from './trees-layer.ts';

/** 落叶前变黄的叶子 */
const AUTUMN: Vec3 = [0.15, 0.1, 0.02];
const NONE: Buildings['trees'] = [];
/**
 * 贴图取得比照常缩小的精细几级。照常缩小时，一枝小叶糊成半透明的一片，加浓以后像一张巨大的叶子，
 * 不加浓则几层叠起来仍是透的；取精细一些，叶与空当各自分明，层层相叠便自然变实
 */
const FINER = { seen: '1.5', casting: '3.0' };

const attributes = { position: [3, 0], normal: [3, 3], uv: [2, 6], shade: [1, 8] } as const;

function geometryOf({ vertices, indices }: Pick<LoneTree, 'vertices' | 'indices'>) {
  const geometry = new BufferGeometry();
  const buffer = new InterleavedBuffer(vertices, TREE_VERTEX_STRIDE);
  for (const [name, [size, offset]] of Object.entries(attributes))
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

/** 单独建模的名木，见 core/buildings/lone-tree.ts。画法与四周的树相同，只是不论远近都用真实的形体。 */
export class LoneTreesLayer implements SkyLayer, Caster {
  readonly pass = 'celestial';
  readonly object = new Group();
  readonly casting = new Group();
  placement = {};
  extent: Caster['extent'] = null;
  private trees = NONE;
  private standing: ReturnType<LoneTreesLayer['plant']>[] = [];
  /** 一直留着空的一棵，着色器便会预先编译 */
  private readonly precompiled;

  constructor(
    private readonly shared: SkyUniforms,
    private readonly ground: GroundLayer,
    private readonly forest: TreesLayer,
  ) {
    this.precompiled = this.plant({
      vertices: new Float32Array(),
      indices: new Uint32Array(),
      root: [0, 0, 0],
      heightM: 1,
      axis: [0, 0],
      radiusM: 1,
      base: 0,
      leaf: [0, 0, 0],
      bark: [0, 0, 0],
    });
  }

  /** 要用到枝叶的贴图 */
  get isNeeded() {
    return this.trees.length > 0;
  }

  update(frame: FrameState) {
    const { buildings, ground, vantage, timeMs } = frame;
    const trees = buildings?.trees ?? NONE;
    if (trees !== this.trees) this.replace(trees);
    this.object.visible = frame.layers.ground && this.isNeeded;
    this.extent = null;
    if (!this.object.visible || !buildings || !ground || !vantage) return false;
    const shift = new Vector3(...shiftFrom(vantage, ground, buildings));
    const usual = leafDatesAt(vantage.latitude, buildings.site.elevationM);
    const heights = this.standing.map(({ tree, uniforms }) => {
      const root = uniforms.root.value.set(...tree.root).add(shift);
      const { share, turned } = leavesAt(timeMs, tree.leafDates ?? usual);
      // 叶子多了少了，影子便要重画
      if (share !== uniforms.leafing.value) this.placement = {};
      uniforms.leafing.value = share;
      uniforms.leafAlbedo.value.set(...tree.leaf).lerp(new Vector3(...AUTUMN), turned);
      return [root.z, root.z + tree.heightM];
    });
    this.extent = {
      shift,
      lowestM: Math.min(...heights.map(([low]) => low)),
      highestM: Math.max(...heights.map(([, high]) => high)),
    };
    return false;
  }

  private replace(trees: LoneTree[]) {
    for (const { meshes } of this.standing) this.fell(meshes);
    this.trees = trees;
    this.standing = trees.map((tree) => this.plant(tree));
    this.placement = {};
  }

  private plant(tree: LoneTree) {
    const uniforms = {
      root: { value: new Vector3() },
      crown: { value: new Vector3(tree.heightM, tree.radiusM, tree.base) },
      axis: { value: tree.axis },
      leafAlbedo: { value: new Vector3() },
      barkAlbedo: { value: new Vector3(...tree.bark) },
      leafing: { value: 1 },
      foliage: this.forest.foliage,
    };
    const common = {
      glslVersion: GLSL3,
      defines: { ...TREE_DEFINES, MESH: true, FINER: FINER.seen },
      vertexShader: [GLSL.constants, placed, vertexShader].join('\n'),
      uniforms: { ...this.shared, ...this.ground.uniforms, ...uniforms, grown: { value: 1 } },
      side: DoubleSide,
      transparent: true, // 与其他图层一起按 renderOrder 排序
      blending: NoBlending,
      alphaToCoverage: true,
    } as const;
    // 分两遍画：先只写深度，再给看得见的像素着色，见 building-meshes.ts
    const depth = new ShaderMaterial({
      ...common,
      fragmentShader: TREE_DEPTH,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetUnits: 2,
    });
    const visible = new ShaderMaterial({
      ...common,
      fragmentShader: TREE_COLOR,
      depthFunc: LessEqualDepth,
      depthWrite: false,
    });
    const casting = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: { ...TREE_DEFINES, CASTING: true, FINER: FINER.casting },
      vertexShader: common.vertexShader,
      fragmentShader: shadowFragment,
      uniforms: { ...uniforms, pixelAngle: { value: 0 } },
      side: DoubleSide,
      colorWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    const geometry = geometryOf(tree);
    const meshes = [depth, visible, casting].map((material) => new Mesh(geometry, material));
    const [first, second, shadow] = meshes;
    [first, second].forEach((mesh, pass) => {
      mesh.renderOrder = RENDER_ORDER.trees + pass;
      mesh.layers.enable(REFLECTED);
    });
    for (const mesh of meshes) mesh.frustumCulled = false;
    this.object.add(first, second);
    this.casting.add(shadow);
    return { tree, uniforms, meshes };
  }

  private fell(meshes: Mesh<BufferGeometry, ShaderMaterial>[]) {
    this.object.remove(...meshes);
    this.casting.remove(...meshes);
    for (const { geometry, material } of meshes) {
      geometry.dispose();
      material.dispose();
    }
  }

  dispose() {
    this.replace([]);
    this.fell(this.precompiled.meshes);
  }
}
