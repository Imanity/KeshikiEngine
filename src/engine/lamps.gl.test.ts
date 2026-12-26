import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import { packLights } from '../core/roads/street-lamps.ts';
import type { FrameState } from './frame.ts';
import { LampsLayer } from './layers/lamps-layer.ts';
import { createTerrainUniforms } from './layers/terrain-uniforms.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms } from './sky-uniforms.ts';

const SIZE = 128;
const EXPOSURE = 0.1;
const SITE = { latitude: 0.6, longitude: 2.4, elevationM: 0 };

/** 正北 distanceM 处、与眼睛同高的一盏障碍灯；返回画面中红光的总和，与第四通道的最小值 */
function beaconAt(distanceM: number, sunAltitude: number) {
  const view = frameView({ forward: [0, 1, 0], fov: 20 * RAD, k: 0 }, 1, 1);
  const uniforms = createSkyUniforms();
  const pixelAngle = (20 * RAD) / SIZE;
  uniforms.pixelAngle.value = pixelAngle;
  uniforms.viewport.value.set(SIZE, SIZE);
  uniforms.exposure.value = EXPOSURE;
  uniforms.haze.value.set(0, 0, 0);
  const layer = new LampsLayer(uniforms, { terrain: createTerrainUniforms() } as never);
  const none = new Float32Array();
  const beacons = packLights([{ x: 0, y: distanceM, z: 50, candela: 100, tone: 0 }]);
  layer.update({
    roads: null,
    buildings: { site: SITE, lights: { decks: none, cables: none, beacons } },
    ground: { levels: [{ groundElevationM: 0 }] },
    vantage: { ...SITE, eyeLevelM: 50 },
    layers: { ground: true },
    pixelRatio: 1,
    lampsLit: 1,
    localHour: 20,
    sky: { sun: { direction: [0, Math.cos(sunAltitude), Math.sin(sunAltitude)] } },
  } as unknown as FrameState);
  const camera = createSkyCamera();
  applyView(camera, view);
  const renderer = new WebGLRenderer();
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.render(new Scene().add(layer.object), camera);
  const pixels = new Float32Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  layer.dispose();
  target.dispose();
  renderer.dispose();
  let [red, farthest] = [0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    red += pixels[i];
    farthest = Math.min(farthest, pixels[i + 3]);
  }
  // 总照度等于各像素的亮度乘以其立体角
  return { lux: (red * pixelAngle ** 2) / EXPOSURE, farthest };
}

it('灯光的总量按距离的平方减弱，与画出的大小无关', () => {
  for (const distanceM of [300, 3_000]) {
    const { lux, farthest } = beaconAt(distanceM, -10 * RAD);
    // 红光的亮度为 1 时，红色通道约为 4.4
    const expected = (4.4 * 100) / distanceM ** 2;
    expect(lux / expected).toBeGreaterThan(0.85);
    expect(lux / expected).toBeLessThan(1.15);
    // 供水面判断倒影中的灯有多远
    expect(farthest).toBeCloseTo(-distanceM, -1);
  }
});

it('太阳还在地平线以上时不亮', () => {
  expect(beaconAt(300, 5 * RAD).lux).toBe(0);
});
