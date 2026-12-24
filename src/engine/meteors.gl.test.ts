import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { afterAll, expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { rotateInverse } from '../core/math/mat3.ts';
import { angleBetween, RAD } from '../core/math/vec3.ts';
import { SHOWERS } from '../core/meteors/showers.ts';
import type { Meteor } from '../core/meteors/simulate.ts';
import { trailOf } from '../core/meteors/trail.ts';
import { luminanceOf } from '../core/photometry/units.ts';
import { fakeScene } from '../state/fake-scene.ts';
import { MeteorsLayer } from './layers/meteors-layer.ts';
import { createFrameBuilder } from './scene-frame.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms, updateSkyUniforms } from './sky-uniforms.ts';

const SIZE = 512;
const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(SIZE, SIZE) });
afterAll(() => renderer.dispose());

it.each([
  [30, 'stars'],
  [12, 'stars'],
  [30, 'ground'],
] as const)('视场 %d°、对齐方式 %s 时，流星的总光量与模拟一致', (fov, alignment) => {
  const direction = fromHorizontal(180 * RAD, 60 * RAD);
  const radiant = fromHorizontal(120 * RAD, 50 * RAD);
  const { scene: store, host } = fakeScene();
  store.setState({
    timeMs: Date.UTC(2026, 7, 12, 19),
    pointing: { azimuth: 180 * RAD, altitude: 60 * RAD, fov: fov * RAD },
  });
  const canvas = { width: SIZE, height: SIZE, pixelRatio: 1, screenRatio: 1 };
  const frame = createFrameBuilder(host)(store.getState(), canvas, 0);
  const meteor: Meteor = {
    shower: SHOWERS[4],
    timeMs: frame.timeMs,
    direction: rotateInverse(frame.celestial, direction),
    distance: 115,
    radiant: rotateInverse(frame.celestial, radiant),
    overhead: { direction, radiant },
    magnitude: 0,
    seen: true,
    recorded: true,
  };
  const uniforms = createSkyUniforms();
  updateSkyUniforms(uniforms, frame);
  const layer = new MeteorsLayer(uniforms);
  const span = { since: -Infinity, until: Infinity };
  layer.update({ ...frame, meteors: { meteors: [meteor], ...span, alignment, traced: null } });

  const scene = new Scene().add(layer.object);
  const camera = createSkyCamera();
  applyView(camera, frame.view);
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const pixels = new Float32Array(4 * SIZE * SIZE);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  target.dispose();
  layer.dispose();

  let luminance = 0;
  for (let i = 0; i < pixels.length; i += 4)
    luminance += luminanceOf([pixels[i], pixels[i + 1], pixels[i + 2]]) / frame.exposure;
  // 亮度 × 立体角 × 曝光时间，lx·s
  const drawn = luminance * frame.view.pixelAngle ** 2 * frame.shutterS;

  const trail = trailOf(meteor);
  const expected = trail
    .slice(1)
    .reduce(
      (sum, { direction: at, dose }, i) =>
        sum + (angleBetween(trail[i].direction, at) * (trail[i].dose + dose)) / 2,
      0,
    );
  expect(drawn / expected).toBeGreaterThan(0.95);
  expect(drawn / expected).toBeLessThan(1.05);
});
