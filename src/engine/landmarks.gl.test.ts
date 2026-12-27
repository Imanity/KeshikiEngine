import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { boxes } from '../core/buildings/box.fixture.ts';
import { dressLandmark, type LandmarkPart } from '../core/buildings/landmark.ts';
import { ModelBuilder } from '../core/buildings/model-mesh.ts';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import type { Buildings } from '../data/buildings.ts';
import { BuildingMeshes } from './layers/building-meshes.ts';
import { createSnowUniforms } from './layers/snow-uniforms.ts';
import { createTerrainUniforms } from './layers/terrain-uniforms.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms } from './sky-uniforms.ts';

const EYE_HEIGHT_M = 200;
const LAMP: Vec3 = [90, 60, 30];

/** 没有天光时，正北 1 km 处一座方塔的南面在画面正中的亮度；floodlit 与 allNight 为两类灯是否亮着 */
function glowOf(part: Partial<LandmarkPart>, floodlit: number, keepsGlows = true, allNight = 0) {
  const parts = [{ vertices: 24, color: [0.5, 0.5, 0.5] as Vec3, ...part }];
  const mesh = boxes({ west: -50, south: 1000, width: 100, depth: 100, bottom: 0, top: 400 });
  const builder = new ModelBuilder();
  const landmark = { id: 'tower', name: '塔', latitude: 0, longitude: 0, heightM: 400, parts };
  builder.add(mesh, dressLandmark(landmark, { center: [0, 1050], groundM: 0 }, 0));
  const shape = builder.finish();
  const buildings = {
    sectors: [],
    models: [{ ...shape, glows: keepsGlows ? shape.glows : new Uint8Array(), photo: null }],
  } as unknown as Buildings;
  const meshes = new BuildingMeshes(buildings, {
    ...createSkyUniforms(),
    ...createTerrainUniforms(),
    ...createSnowUniforms(),
  } as never);
  meshes.place(0, 0, -EYE_HEIGHT_M);
  meshes.uniforms.landmarkLamps.value.set(floodlit, allNight);
  const camera = createSkyCamera();
  applyView(camera, frameView({ forward: fromHorizontal(0, 0), fov: 2 * RAD, k: 0 }, 1, 1));
  const renderer = new WebGLRenderer();
  const target = new WebGLRenderTarget(1, 1, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.render(new Scene().add(meshes.object), camera);
  const pixel = new Float32Array(4);
  renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
  meshes.dispose();
  target.dispose();
  renderer.dispose();
  return [...pixel.subarray(0, 3)];
}

it('夜间照明按登记的照度照亮竖直的面', () => {
  const lit = glowOf({ lamp: LAMP }, 1);
  // 反照率 × 照度 / π；空气中的消光使之略暗
  lit.forEach((value, k) => {
    const expected = (0.5 * LAMP[k]) / Math.PI;
    expect(value).toBeLessThan(1.1 * expected);
    expect(value).toBeGreaterThan(0.6 * expected);
  });
  expect(glowOf({ lamp: LAMP }, 0)).toEqual([0, 0, 0]);
  // 路灯的余光只有几 lx，颜色仍不偏
  const [red, green] = glowOf({ lamp: [5, 2, 0] }, 1);
  expect(red / green).toBeGreaterThan(2.3);
  expect(red / green).toBeLessThan(2.7);
});

it('只照到登记的高度以上', () => {
  expect(glowOf({ lamp: LAMP, litAboveM: 150 }, 1)[0]).toBeGreaterThan(5);
  expect(glowOf({ lamp: LAMP, litAboveM: 250 }, 1)).toEqual([0, 0, 0]);
});

it('彻夜亮着的灯不随其余的在午夜熄灭', () => {
  expect(glowOf({ lamp: LAMP, allNight: true }, 0, true, 1)[0]).toBeGreaterThan(5);
  expect(glowOf({ lamp: LAMP, allNight: true }, 1, true, 0)).toEqual([0, 0, 0]);
  expect(glowOf({ lamp: LAMP }, 0, true, 1)).toEqual([0, 0, 0]);
});

it('没有登记灯光的形体不会被照亮', () => {
  expect(glowOf({}, 1)).toEqual([0, 0, 0]);
  expect(glowOf({ lamp: LAMP }, 1, false)).toEqual([0, 0, 0]);
});
