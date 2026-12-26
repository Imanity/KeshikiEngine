import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { boxes } from '../core/buildings/box.fixture.ts';
import { dressLandmark } from '../core/buildings/landmark.ts';
import { ModelBuilder } from '../core/buildings/model-mesh.ts';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import { LEVEL_SIZE } from '../core/terrain/ground-levels.ts';
import type { Buildings } from '../data/buildings.ts';
import { BuildingMeshes } from './layers/building-meshes.ts';
import { COVER_LAYERS, createSnowUniforms } from './layers/snow-uniforms.ts';
import { createTerrainUniforms } from './layers/terrain-uniforms.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms } from './sky-uniforms.ts';

const EYE_HEIGHT_M = 200;
/** 屋顶与外墙的反照率 */
const PAINT = 0.3;

/** 天光之下，一座方楼在 altitude 方向上的亮度，以全白的水平面为 1；layer 为四周盖满雪的一层 */
function lightOf(altitude: number, layer?: keyof typeof COVER_LAYERS) {
  const mesh = boxes({ west: -50, south: 100, width: 100, depth: 100, bottom: 0, top: 100 });
  const parts = [{ vertices: 24, color: [PAINT, PAINT, PAINT] as Vec3 }];
  const landmark = { id: 'block', name: '楼', latitude: 0, longitude: 0, heightM: 100, parts };
  const builder = new ModelBuilder();
  builder.add(mesh, dressLandmark(landmark, { center: [0, 150], groundM: 0 }, 0));
  const buildings = {
    sectors: [],
    models: [{ ...builder.finish(), photo: null }],
  } as unknown as Buildings;
  const snow = createSnowUniforms();
  snow.snowKnown.value = layer !== undefined;
  if (layer) {
    const cells = LEVEL_SIZE ** 2;
    const from = COVER_LAYERS[layer] * cells;
    (snow.covers.value.image.data as Uint8Array).fill(255, from, from + cells);
  }
  const sky = createSkyUniforms();
  sky.skylight.value.setScalar(Math.PI);
  const meshes = new BuildingMeshes(buildings, {
    ...sky,
    ...createTerrainUniforms(),
    ...snow,
  } as never);
  meshes.place(0, 0, -EYE_HEIGHT_M);
  const camera = createSkyCamera();
  applyView(camera, frameView({ forward: fromHorizontal(0, altitude), fov: 2 * RAD, k: 0 }, 1, 1));
  const renderer = new WebGLRenderer();
  const target = new WebGLRenderTarget(1, 1, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(new Scene().add(meshes.object), camera);
  const pixel = new Float32Array(4);
  renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
  snow.covers.value.dispose();
  meshes.dispose();
  target.dispose();
  renderer.dispose();
  return pixel[1];
}

const ROOF = -34 * RAD;
const WALL = -56 * RAD;

it('四周有积雪时，屋顶也是白的', () => {
  const bare = lightOf(ROOF);
  expect(bare).toBeGreaterThan(0);
  expect(lightOf(ROOF, 'snow') / bare).toBeCloseTo(0.8 / PAINT, 1);
  expect(lightOf(ROOF, 'fallen') / bare, '此后又下的雪').toBeCloseTo(0.8 / PAINT, 1);
});

it('外墙挂不住雪，只被雪地映亮', () => {
  const brighter = lightOf(WALL, 'snow') / lightOf(WALL);
  expect(brighter).toBeGreaterThan(1.05);
  expect(brighter).toBeLessThan(2);
});
