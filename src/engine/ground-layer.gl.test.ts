import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { afterAll, expect, it } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { fakeScene } from '../state/fake-scene.ts';
import { GroundLayer } from './layers/ground-layer.ts';
import { createFrameBuilder } from './scene-frame.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms, updateSkyUniforms } from './sky-uniforms.ts';

const SIZE = 32;
const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(SIZE, SIZE) });
const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType, depthBuffer: true });
const shared = createSkyUniforms();
const layer = new GroundLayer(
  shared,
  () => {},
  () => {},
);
afterAll(() => {
  layer.dispose();
  target.dispose();
  renderer.dispose();
});

it('先以草稿画出地面，换上完整的着色器后，没有水与山脊处不变', async () => {
  const { scene: store, host } = fakeScene();
  store.setState({
    timeMs: Date.UTC(2026, 6, 10, 4),
    pointing: { azimuth: 0, altitude: 0, fov: 60 * RAD },
  });
  const canvas = { width: SIZE, height: SIZE, pixelRatio: 1, screenRatio: 1 };
  const frame = createFrameBuilder(host)(store.getState(), canvas, 0);
  updateSkyUniforms(shared, frame);
  layer.update(frame);
  const camera = createSkyCamera();
  applyView(camera, frame.view);
  const scene = new Scene();
  scene.add(layer.object);
  const draw = () => {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Float32Array(4 * SIZE * SIZE);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
    return pixels;
  };

  const draft = draw();
  // 画面最下一行是脚下的地面
  expect(draft[0]).toBeGreaterThan(0);
  await layer.refine((object) => renderer.compileAsync(object, camera, scene));
  const finished = draw();
  expect(Math.max(...finished.map((value, i) => Math.abs(value - draft[i])))).toBeLessThan(1e-3);
});
