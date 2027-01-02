import {
  DepthTexture,
  FloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import type { LoneTree } from '../core/buildings/lone-tree.ts';
import type { Forest } from '../core/forest/forest.ts';
import { drawSpray } from '../core/forest/sprays.ts';
import { RAD } from '../core/math/vec3.ts';
import { fakeScene } from '../state/fake-scene.ts';
import type { FrameState } from './frame.ts';
import { GroundLayer } from './layers/ground-layer.ts';
import { LoneTreesLayer } from './layers/lone-trees-layer.ts';
import { TreesLayer } from './layers/trees-layer.ts';
import { createFrameBuilder } from './scene-frame.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms, updateSkyUniforms } from './sky-uniforms.ts';

const SIZE = 256;
const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(SIZE, SIZE) });
afterAll(() => renderer.dispose());

const SITE = { latitude: 42.5 * RAD, longitude: -72 * RAD };
/** 当地正午前后 */
const on = (date: string) => Date.parse(`${date}T17:00Z`);

const shared = createSkyUniforms();
const nothing = () => {};
const ground = new GroundLayer(shared, nothing, nothing);
const forest = new TreesLayer(shared, ground);
const layer = new LoneTreesLayer(shared, ground, forest);
afterAll(() => {
  layer.dispose();
  forest.dispose();
  ground.dispose();
});

/** 正北的一棵树：一根 1 m 宽、8 m 高的树干，两侧 4–12 m 高处挂着 100 片 1 m 见方的枝叶 */
function tree(distanceM: number): LoneTree {
  const [vertices, indices]: [number[], number[]] = [[], []];
  const square = (
    x: number,
    z: number,
    w: number,
    h: number,
    normal: number[],
    isLeaf: boolean,
  ) => {
    const first = vertices.length / 9;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ])
      vertices.push(x + u * w, 0, z + v * h, ...normal, ...(isLeaf ? [u, v] : [-1, -1]), 1);
    indices.push(...[0, 1, 2, 0, 2, 3].map((corner) => first + corner));
  };
  square(-0.5, 0, 1, 8, [0, -1, 0], false);
  for (let i = 0; i < 100; i++) {
    const tilt = 0.004 * i;
    const x = i % 10 < 5 ? (i % 10) + 1 : 3 - (i % 10);
    square(x, 4 + 0.8 * Math.floor(i / 10), 1, 1, [Math.sin(tilt), -Math.cos(tilt), 0], true);
  }
  return {
    vertices: Float32Array.from(vertices),
    indices: Uint32Array.from(indices),
    root: [0, distanceM, 0],
    heightM: 12,
    axis: [0, 0],
    radiusM: 6,
    base: 0.3,
    leaf: [0.06, 0.09, 0.028],
    bark: [0.13, 0.12, 0.1],
  };
}
const nearby = [tree(30)];

/** 画面正中的几列是树干 */
const isTrunk = (pixel: number) => Math.abs((pixel % SIZE) - SIZE / 2) < 6;

/** 树干与枝叶各盖住多少像素，以及颜色的合计 */
function drawn(timeMs: number, trees = nearby) {
  const empty = { site: SITE, trees: new Float32Array(), tints: new Uint8Array(), nearCount: 0 };
  const { scene: store, host } = fakeScene();
  store.setState({ timeMs, pointing: { azimuth: 0, altitude: 0, fov: 50 * RAD } });
  const canvas = { width: SIZE, height: SIZE, pixelRatio: 1, screenRatio: 1 };
  const frame = {
    ...createFrameBuilder(host)(store.getState(), canvas, 0),
    forest: empty as unknown as Forest,
    ground: { forest: empty, levels: [{ groundElevationM: 0 }] },
    buildings: { trees, site: { ...SITE, elevationM: 0 } },
    vantage: { ...SITE, eyeLevelM: 1.6 },
    reducedMotion: true,
  } as unknown as FrameState;
  updateSkyUniforms(shared, frame);
  forest.update(frame);
  layer.update(frame);
  forest.prepare(renderer, layer.isNeeded);
  const camera = createSkyCamera();
  applyView(camera, frame.view);
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(new Scene().add(layer.object), camera);
  const pixels = new Float32Array(4 * SIZE * SIZE);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  target.dispose();
  const [trunk, leaves] = [
    { count: 0, red: 0, green: 0 },
    { count: 0, red: 0, green: 0 },
  ];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue;
    const part = isTrunk(i / 4) ? trunk : leaves;
    part.count += pixels[i + 3];
    part.red += pixels[i];
    part.green += pixels[i + 1];
  }
  return { trunk, leaves, cover: pixels.filter((_, i) => i % 4 === 3) };
}

/** 由正南平行照来的光，在树冠东半边 5 m 宽、7 m 高的一块里被挡住多少；影子贴图每格 0.33 m，与远处的一幅相当 */
function shaded() {
  const [width, height] = [15, 21];
  const target = new WebGLRenderTarget(width, height, { type: FloatType });
  target.depthTexture = new DepthTexture(width, height, FloatType);
  const light = new OrthographicCamera(1, 6, 11, 4, 1, 60);
  light.up.set(0, 0, 1);
  light.lookAt(0, 1, 0);
  light.updateMatrixWorld();
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(new Scene().add(layer.casting), light);

  const seen = new WebGLRenderTarget(width, height, { type: FloatType });
  const material = new ShaderMaterial({
    uniforms: { depth: { value: target.depthTexture } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D depth;
      void main() { gl_FragColor = vec4(texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r < 1.0); }`,
  });
  const screen = new Mesh(new PlaneGeometry(2, 2), material);
  screen.frustumCulled = false;
  renderer.setRenderTarget(seen);
  renderer.render(new Scene().add(screen), light);
  const pixels = new Float32Array(4 * width * height);
  renderer.readRenderTargetPixels(seen, 0, 0, width, height, pixels);
  for (const used of [target, seen, material, screen.geometry]) used.dispose();
  return pixels.filter((_, i) => i % 4 === 0).reduce((sum, hit) => sum + hit, 0) / (width * height);
}

describe('名木', () => {
  const summer = drawn(on('2026-07-10'));

  it('夏天枝叶茂密，冬天只剩枝干', () => {
    expect(summer.leaves.count).toBeGreaterThan(500);
    const winter = drawn(on('2026-01-10'));
    expect(winter.leaves.count).toBe(0);
    expect(winter.trunk.count).toBeGreaterThan(50);
  });

  it('落叶时一片片地少下去，并已变黄', () => {
    const autumn = drawn(on('2026-10-20'));
    expect(autumn.leaves.count).toBeGreaterThan(0.2 * summer.leaves.count);
    expect(autumn.leaves.count).toBeLessThan(0.9 * summer.leaves.count);
    const hue = ({ leaves }: typeof summer) => leaves.red / leaves.green;
    // 其中混有小枝与空气的颜色，差别比叶子本身的小
    expect(hue(autumn)).toBeGreaterThan(1.1 * hue(summer));
  });

  it('离远后仍是细碎的小叶，不会糊成一张张巨大的叶子', () => {
    // 一枝 1 m 长，画在约 20 个像素里
    const { cover } = drawn(on('2026-07-10'), [tree(14)]);
    const isSolid = (i: number) => cover[i] > 0.5;
    const solid = [...cover.keys()].filter((i) => isSolid(i) && !isTrunk(i));
    const amid = solid.filter((i) => [-2, 2, -2 * SIZE, 2 * SIZE].every((d) => isSolid(i + d)));
    expect(solid.length).toBeGreaterThan(1000);
    // 贴图照常缩小时为 0.25
    expect(amid.length / solid.length).toBeLessThan(0.21);
  });

  it('影子的浓淡与枝叶的疏密相称；落叶以后没有', () => {
    drawn(on('2026-07-10'));
    const spray = drawSpray('sprig', 256).filter((_, i) => i % 4 === 3);
    const leafy = spray.reduce((sum, alpha) => sum + alpha / 255, 0) / spray.length;
    expect(shaded() / leafy).toBeGreaterThan(0.75);
    expect(shaded() / leafy).toBeLessThan(1.5);
    drawn(on('2026-01-10'));
    expect(shaded()).toBe(0);
  });

  it('叶子多了少了，影子都重画', () => {
    drawn(on('2026-07-10'));
    const { placement } = layer;
    drawn(on('2026-07-11'));
    expect(layer.placement).toBe(placement);
    drawn(on('2026-10-20'));
    expect(layer.placement).not.toBe(placement);
  });
});
