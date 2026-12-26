import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import type { Forest } from '../core/forest/forest.ts';
import { BROADLEAF, CONIFER } from '../core/forest/tree-shape.ts';
import { RAD } from '../core/math/vec3.ts';
import { fakeScene } from '../state/fake-scene.ts';
import type { FrameState } from './frame.ts';
import { GroundLayer } from './layers/ground-layer.ts';
import { TreesLayer } from './layers/trees-layer.ts';
import { createFrameBuilder } from './scene-frame.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms, updateSkyUniforms } from './sky-uniforms.ts';

const SIZE = 512;
const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(SIZE, SIZE) });
afterAll(() => renderer.dispose());

const SITE = { latitude: 42.5 * RAD, longitude: -72 * RAD };
const HEIGHT_M = 15;
const SUMMER = Date.UTC(2026, 6, 10, 17);
const WINTER = Date.UTC(2026, 0, 10, 17);

const shared = createSkyUniforms();
const ground = new GroundLayer(
  shared,
  () => {},
  () => {},
);
const layer = new TreesLayer(shared, ground);
afterAll(() => {
  layer.dispose();
  ground.dispose();
});

interface Tree {
  distanceM: number;
  /** 树根比地面低多少，米 */
  sunkM?: number;
  kind?: number;
  crowding?: number;
  deciduous?: boolean;
}

/** 正北一棵树盖住的立体角，乘以距离的平方，即它侧面的面积，米² */
function sideArea(
  { distanceM, sunkM = 0, kind = BROADLEAF, crowding = 0, deciduous = true }: Tree,
  timeMs = SUMMER,
) {
  const forest = {
    site: SITE,
    trees: Float32Array.of(0, distanceM, HEIGHT_M, sunkM, kind, crowding, 1, 0.3),
    tints: Uint8Array.of(60, 90, 40, deciduous ? 255 : 0),
    nearCount: 0,
  } as unknown as Forest;
  const { scene: store, host } = fakeScene();
  const fov = 60 * RAD;
  store.setState({ timeMs, pointing: { azimuth: 0, altitude: 0, fov } });
  const canvas = { width: SIZE, height: SIZE, pixelRatio: 1, screenRatio: 1 };
  const frame = {
    ...createFrameBuilder(host)(store.getState(), canvas, 0),
    forest,
    ground: { forest, levels: [] },
    vantage: { ...SITE, eyeLevelM: 1.6 },
    reducedMotion: true,
  } as unknown as FrameState;
  updateSkyUniforms(shared, frame);
  layer.update(frame);
  layer.prepare(renderer);
  const camera = createSkyCamera();
  applyView(camera, frame.view);
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  const scene = new Scene();
  scene.add(layer.object);
  renderer.render(scene, camera);
  const pixels = new Float32Array(4 * SIZE * SIZE);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  target.dispose();
  let covered = 0;
  for (let i = 3; i < pixels.length; i += 4) covered += pixels[i];
  const pixel = (2 * frame.view.halfExtent[1]) / SIZE;
  // 相机退到眼睛后方 k 处，正前方的方向离它 1 + k
  return covered * (pixel * (1 + frame.view.k) * distanceM) ** 2;
}

describe('树', () => {
  it.each([
    ['密林中的针叶树', { kind: CONIFER, crowding: 1 }],
    ['孤立的针叶树', { kind: CONIFER, crowding: 0 }],
    ['密林中的阔叶树', { kind: BROADLEAF, crowding: 1 }],
    ['孤立的阔叶树', { kind: BROADLEAF, crowding: 0 }],
  ])('%s：枝叶换成画像以后，大小与浓密的程度不变', (_, tree) => {
    const mesh = sideArea({ ...tree, distanceM: 36 });
    const portrait = sideArea({ ...tree, distanceM: 48 });
    expect(mesh).toBeGreaterThan(8);
    expect(Math.abs(portrait / mesh - 1)).toBeLessThan(0.15);
  });

  it('缩得很小时，不会越远越稀', () => {
    const near = sideArea({ distanceM: 60 });
    expect(Math.abs(sideArea({ distanceM: 400 }) / near - 1)).toBeLessThan(0.25);
  });

  it('落叶树冬天只剩枝条，常绿的不变', () => {
    const tree = { distanceM: 60 };
    expect(sideArea(tree, WINTER)).toBeLessThan(0.6 * sideArea(tree));
    const evergreen = { ...tree, deciduous: false };
    expect(sideArea(evergreen, WINTER)).toBeCloseTo(sideArea(evergreen), 0);
  });

  it('换到近处没有树的地方，原来近处的树不再留在画面中', () => {
    const alone = sideArea({ distanceM: 60 });
    sideArea({ distanceM: 20 });
    // 留着的树近得多，按 400 m 折算后大上百倍
    expect(sideArea({ distanceM: 400 })).toBeLessThan(1.5 * alone);
  });

  it('紧挨着眼睛的树不画', () => {
    expect(sideArea({ distanceM: 2 })).toBe(0);
  });

  it('眼睛在枝叶之中的树不画，站在树冠底下时照常', () => {
    expect(sideArea({ distanceM: 5 })).toBeGreaterThan(0);
    expect(sideArea({ distanceM: 5, sunkM: 4 })).toBe(0);
    expect(sideArea({ distanceM: 9, sunkM: 4 })).toBeGreaterThan(0);
  });
});
