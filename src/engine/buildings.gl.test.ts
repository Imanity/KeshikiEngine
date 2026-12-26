import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { WALL_STRIDE } from '../core/buildings/massing.ts';
import { bySector } from '../core/buildings/sectors.ts';
import { RAD } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import type { Buildings } from '../data/buildings.ts';
import { BuildingMeshes } from './layers/building-meshes.ts';
import { createSnowUniforms } from './layers/snow-uniforms.ts';
import { createTerrainUniforms } from './layers/terrain-uniforms.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms } from './sky-uniforms.ts';

const SIZE = 64;
const EYE_HEIGHT_M = 200;
const DISTANCE_M = 3_000;

/** 正北 3 km 处一面朝南的墙，宽 200 m，由地面到眼睛的高度。返回画面中它占的像素数 */
function pixelsOfWall(azimuth: number, altitude: number, k: number, culled = false) {
  const wall = [-100, DISTANCE_M, 100, DISTANCE_M, 0, EYE_HEIGHT_M, EYE_HEIGHT_M, 3, 0, 60, 0, 0.5];
  const walls = Object.assign(new Float32Array(WALL_STRIDE), wall);
  const massing = bySector({
    walls,
    wallTints: new Uint8Array(4),
    wallOwners: new Uint32Array(1),
    roofs: new Float32Array(),
    roofNormals: new Int8Array(),
    roofTints: new Uint8Array(),
  });
  const buildings = { ...massing, models: [] } as unknown as Buildings;
  const meshes = new BuildingMeshes(buildings, {
    ...createSkyUniforms(),
    ...createTerrainUniforms(),
    ...createSnowUniforms(),
  } as never);
  meshes.place(0, 0, -EYE_HEIGHT_M);
  const camera = createSkyCamera();
  const view = frameView({ forward: fromHorizontal(azimuth, altitude), fov: 80 * RAD, k }, 1, 1);
  applyView(camera, view);
  if (culled) meshes.cull(view, null);
  const scene = new Scene().add(meshes.object);
  const renderer = new WebGLRenderer();
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const pixels = new Float32Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  meshes.dispose();
  target.dispose();
  renderer.dispose();
  return pixels.filter((value, i) => i % 4 === 3 && value !== 0).length;
}

it.each([0, 1])('正对视线背后的墙不会翻过来盖住画面，k = %d', (k) => {
  // 望向正北时宽约 3.8°、高约 3.8°，按投影占 4–9 个像素
  const ahead = pixelsOfWall(0, -2 * RAD, k);
  expect(ahead).toBeGreaterThanOrEqual(4);
  expect(ahead).toBeLessThan(20);
  // 视线的反方向落在墙的正中
  expect(pixelsOfWall(180 * RAD, 2 * RAD, k)).toBe(0);
  // 剔除看不见的块以后，看得见的一点不少
  for (const azimuth of [0, 30 * RAD, -42 * RAD])
    expect(pixelsOfWall(azimuth, -2 * RAD, k, true)).toBe(pixelsOfWall(azimuth, -2 * RAD, k));
});
