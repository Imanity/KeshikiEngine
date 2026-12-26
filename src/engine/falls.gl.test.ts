import { FloatType, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { combine, cross, RAD } from '../core/math/vec3.ts';
import { planeHalfExtent, unproject } from '../core/optics/projection.ts';
import { traceOf } from '../core/optics/trace.ts';
import { FALLS_DRAWN } from '../core/weather/fall-budget.ts';
import type { Forecast, Weather } from '../core/weather/forecast.ts';
import { rainfall, snowfall } from '../core/weather/precipitation.ts';
import { fakeScene } from '../state/fake-scene.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import { FallsLayer } from './layers/falls-layer.ts';
import { createFrameBuilder } from './scene-frame.ts';
import fall from './shaders/fall.glsl?raw';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { createSkyUniforms, GLSL, updateSkyUniforms } from './sky-uniforms.ts';

const SIZE = 1024;
const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(SIZE, SIZE) });
afterAll(() => renderer.dispose());

const TIME_MS = Date.UTC(2026, 11, 24, 3);
const HOUR_MS = 3_600_000;
const CALM: Weather = {
  groundM: 0,
  cover: [1, 1, 0],
  lowCloud: null,
  drift: [
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  wind: [0, 0],
  humidity: null,
  visibilityM: 5000,
  rainMmH: 0,
  snowCmH: 0,
  aerosolDepth: null,
  dustShare: 0,
};
const forecastOf = (weather: Partial<Weather>): Forecast => ({
  startMs: TIME_MS - HOUR_MS,
  hours: Array.from({ length: 4 }, () => ({ ...CALM, ...weather })),
  loadedAtMs: TIME_MS,
  thunder: [],
  ground: null,
});

/** 投影平面上单位面积对应的立体角，由相邻两点的方向求得 */
function solidAnglePerArea(x: number, y: number, k: number) {
  const step = 1e-4;
  const at = unproject(x, y, k);
  const [along, up] = [unproject(x + step, y, k), unproject(x, y + step, k)].map((v) =>
    combine([1 / step, v], [-1 / step, at]),
  );
  return Math.hypot(...cross(along, up));
}

interface Exposure {
  shutterS: number;
  /** 视线依次转到的方位 */
  azimuths?: number[];
  fov?: number;
}

/** 逐像素画出雨雪遮住背景的比例 */
function coverage(
  weather: Partial<Weather>,
  { shutterS, azimuths = [0], fov = 30 * RAD }: Exposure,
) {
  const { scene: store, host } = fakeScene();
  const { layers } = store.getState();
  store.setState({
    timeMs: TIME_MS,
    viewing: 'camera',
    manualExposure: true,
    cameraSettings: { iso: 100, aperture: 1000, shutterS },
    layers: { ...layers, weather: true },
    forecast: { status: 'ready', items: forecastOf(weather) },
  });
  const uniforms = createSkyUniforms();
  const layer = new FallsLayer(uniforms);
  const buildFrame = createFrameBuilder(host);
  const camera = createSkyCamera();
  const canvas = { width: SIZE, height: SIZE, pixelRatio: 1, screenRatio: 1 };
  for (const azimuth of azimuths) {
    store.setState({ pointing: { azimuth, altitude: 0, fov } });
    const frame = buildFrame(store.getState(), canvas, 0);
    applyView(camera, frame.view);
    updateSkyUniforms(uniforms, frame);
    layer.update(frame);
  }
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
  layer.dispose();
  return pixels.filter((_, i) => i % 4 === 3);
}
const meanOf = (values: Float32Array) => values.reduce((a, b) => a + b, 0) / values.length;
const maxOf = (values: Float32Array) => values.reduce((a, b) => Math.max(a, b), 0);

it.each([
  ['雨', { rainMmH: 5 }, rainfall(5)],
  ['雪', { snowCmH: 0.7 }, snowfall(0.7)],
] as const)('%s遮住的天空，与大小、个数的统计相符', (_, weather, expected) => {
  const thirdMoment = expected?.thirdMoment ?? 0;
  const fov = 110 * RAD;
  // 画面外多画的一圈，与 falls-layer.ts 一致
  const extent = planeHalfExtent(fov, 1);
  const area = (2 * 1.15 * extent) ** 2;
  /** 画面某处遮住的比例；第 i 个看起来有多大，见 Fall.thirdMoment */
  const coveredAt = (x: number, y: number) => {
    const share = area * solidAnglePerArea(x * extent, y * extent, 1);
    let covered = 0;
    for (let i = 0; i < FALLS_DRAWN; i++)
      covered += Math.cbrt((share * thirdMoment) / (3 * (i + 0.5))) ** 2;
    // 前后重叠的只遮一次
    return 1 - Math.exp((-Math.PI * covered) / 4 / share);
  };
  const grid = Array.from({ length: 64 }, (_, i) =>
    coveredAt(((i % 8) + 0.5) / 4 - 1, (Math.floor(i / 8) + 0.5) / 4 - 1),
  );
  const mean = grid.reduce((sum, value) => sum + value, 0) / grid.length;
  expect(Math.abs(meanOf(coverage(weather, { shutterS: 1e-6, fov })) / mean - 1)).toBeLessThan(
    0.06,
  );
});

describe('快门', () => {
  // 小雪，因 fall-budget.ts 的上限而省去的极少
  const [short, slow, long] = [1 / 250, 1 / 60, 10].map((s) =>
    coverage({ snowCmH: 0.06 }, { shutterS: s }),
  );

  it('1/250 秒看得见雪片，10 秒什么也没有', () => {
    expect(short.filter((value) => value > 0.1).length).toBeGreaterThan(500);
    expect(maxOf(long)).toBe(0);
  });

  it('快门越长越淡，平均遮住的不变', () => {
    expect(maxOf(slow)).toBeLessThan(0.7 * maxOf(short));
    expect(Math.abs(meanOf(slow) / meanOf(short) - 1)).toBeLessThan(0.1);
  });
});

it('转动视线时，雪片留在原来的方向', () => {
  const pixels = 48;
  const angle = (pixels * 2 * 2 * Math.tan((15 * RAD) / 2)) / SIZE;
  const [before, after] = [[0], [0, angle]].map((path) =>
    coverage({ snowCmH: 0.7 }, { shutterS: 1e-6, azimuths: path }),
  );
  let [difference, total] = [0, 0];
  for (let y = 400; y < 624; y++)
    for (let x = 400; x < 624; x++) {
      const value = before[y * SIZE + x];
      total += value;
      difference += Math.abs(value - after[y * SIZE + x - pixels]);
    }
  expect(difference / total).toBeLessThan(0.3);
});

it('痕迹的浓淡与投影的伸缩同 TypeScript 一致', () => {
  const renderer = new WebGLRenderer();
  const declarations = `${GLSL.constants}\n${fall}\nvec2 cell() { return gl_FragCoord.xy / 16.0; }`;
  const evaluate = (body: string) => evaluateGlsl(renderer, 16, { declarations, body }, {});
  const cellOf = (i: number) => [((i % 16) + 0.5) / 16, (Math.floor(i / 16) + 0.5) / 16];
  evaluate('color = vec4(traceOf(8.0 * cell().x, 90.0 * cell().y, 3.0, 0.4), 0.0, 1.0);').forEach(
    ([width, opacity], i) => {
      const [x, y] = cellOf(i);
      const expected = traceOf({ sizeMm: 8 * x, pathMm: 90 * y }, 3, 0.4);
      expect(width).toBeCloseTo(expected.widthMm, 4);
      expect(opacity).toBeCloseTo(expected.opacity, 4);
    },
  );
  evaluate(
    'color = vec4(solidAnglePerArea(cell(), 0.0), solidAnglePerArea(cell(), 1.0), 0.0, 1.0);',
  ).forEach((values, i) => {
    const [x, y] = cellOf(i);
    for (const k of [0, 1])
      expect(Math.abs(values[k] / solidAnglePerArea(x, y, k) - 1)).toBeLessThan(1e-3);
  });
  renderer.dispose();
});
