import {
  DataTexture,
  FloatType,
  OrthographicCamera,
  RGFormat,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { auroraAt, crossing, meanIntensity } from '../core/aurora/aurora.ts';
import { AURORA_COLORS, EDGES_KM, shadesOf } from '../core/aurora/emission.ts';
import { combine, RAD } from '../core/math/vec3.ts';
import { memoizeLast } from '../core/memoize.ts';
import { frameView, ndcToDirection } from '../core/optics/projection.ts';
import type { FrameState } from './frame.ts';
import { createFullscreenMesh } from './fullscreen.ts';
import { AuroraLayer, FOOTPRINT } from './layers/aurora-layer.ts';
import { createSkyUniforms, setRows } from './sky-uniforms.ts';

const TROMSO = { latitude: 69.65 * RAD, longitude: 18.96 * RAD };
const NIGHT = Date.UTC(2026, 11, 10, 21);

const renderer = new WebGLRenderer();
const camera = new OrthographicCamera();
afterAll(() => renderer.dispose());

const auroraNow = memoizeLast(auroraAt);
const frameOf = (kp: number, change: Partial<FrameState> = {}) =>
  ({
    aurora: auroraNow(TROMSO, NIGHT, kp),
    timeMs: NIGHT,
    now: 0,
    animate: false,
    motionShutterS: 1,
    viewing: 'camera',
    cameraBody: 'stock',
    ...change,
  }) as FrameState;

function layerAt(kp: number, change?: Partial<FrameState>) {
  const layer = new AuroraLayer(createSkyUniforms());
  const frame = frameOf(kp, change);
  // 相隔一瞬又有变化，只画较小的一张
  layer.update({ ...frame, timeMs: NIGHT - 1, now: -1 });
  layer.update(frame);
  layer.drawFootprint(renderer);
  return { layer, aurora: frame.aurora };
}

/** 足迹图缩小到边长 size 之后的强度 */
function readFootprint(layer: AuroraLayer, size: number) {
  const target = new WebGLRenderTarget(size, size, { type: FloatType });
  const copy = createFullscreenMesh({
    uniforms: { footprint: { value: layer.texture } },
    fragmentShader: `in vec2 screen; out vec4 color; uniform sampler2D footprint;
      void main() { color = textureLod(footprint, screen, log2(float(textureSize(footprint, 0).x) / ${size}.0)); }`,
  });
  renderer.setRenderTarget(target);
  renderer.render(copy, camera);
  const pixels = new Float32Array(4 * size * size);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  target.dispose();
  return pixels;
}

describe('足迹', () => {
  const SIZE = 128;
  const at = (i: number) => {
    const along = (((i + 0.5) / SIZE) * 2 - 1) * FOOTPRINT.span;
    return { km: FOOTPRINT.km * Math.sinh(along), stretch: Math.cosh(along) };
  };

  it.each([1, 4, 7])('Kp %i 时，弧与褶皱不改变平均强度', (kp) => {
    const { layer, aurora } = layerAt(kp);
    if (!aurora) throw new Error('特罗姆瑟应当看得到极光');
    // 一时只有几条弧，取相隔两小时的 12 个时刻平均
    const TIMES = 12;
    const sum = new Float32Array(4 * SIZE * SIZE);
    for (let i = 0; i < TIMES; i++) {
      layer.update(frameOf(kp, { timeMs: NIGHT + i * 7.2e6, now: i }));
      layer.drawFootprint(renderer);
      readFootprint(layer, SIZE).forEach((value, j) => {
        sum[j] += value / TIMES;
      });
    }
    const drawn = { green: 0, red: 0 };
    const expected = { green: 0, red: 0 };
    for (let row = 0; row < SIZE; row++)
      for (let column = 0; column < SIZE; column++) {
        const [east, north] = [at(column), at(row)];
        if (Math.hypot(east.km, north.km) > 2000) continue;
        const area = east.stretch * north.stretch;
        const mean = meanIntensity(aurora, [east.km, north.km]);
        expected.green += area * mean.green;
        expected.red += area * mean.red;
        drawn.green += area * sum[4 * (row * SIZE + column)];
        drawn.red += area * sum[4 * (row * SIZE + column) + 1];
      }
    layer.dispose();
    expect([drawn.green / expected.green, drawn.red / expected.red]).toEqual([
      expect.closeTo(1, 1),
      expect.closeTo(1, 1),
    ]);
  });
});

/** 沿弧变化最急的小范围内，绿光最亮与平均之比 */
function contrast(shutterS: number) {
  const { layer } = layerAt(4, { motionShutterS: shutterS });
  const pixels = readFootprint(layer, FOOTPRINT.movingSize / 2).filter((_, i) => i % 4 === 0);
  layer.dispose();
  const sum = pixels.reduce((total, value) => total + value, 0);
  return pixels.reduce((most, value) => Math.max(most, value), 0) / (sum / pixels.length);
}

it('快门越长，褶皱抹得越平', () => {
  const [short, medium, long] = [0.5, 5, 60].map(contrast);
  expect(medium).toBeLessThan(0.8 * short);
  expect(long).toBeLessThan(0.6 * medium);
});

it('形状接连变化时画得粗些，停下后重新画细；没有变化时不重画', () => {
  const { layer } = layerAt(4);
  const width = () => (layer.texture.image as { width: number }).width;
  const at = (timeMs: number, now: number) => {
    const again = layer.update(frameOf(4, { timeMs, now }));
    layer.drawFootprint(renderer);
    return again;
  };
  at(NIGHT + 1000, 1000);
  expect(width()).toBe(FOOTPRINT.size);
  expect(at(NIGHT + 60_000, 1016)).toBe(true);
  expect(width()).toBe(FOOTPRINT.movingSize);
  expect(at(NIGHT + 60_000, 1300)).toBe(false);
  expect(width()).toBe(FOOTPRINT.size);
  const draw = vi.spyOn(renderer, 'render');
  at(NIGHT + 60_000, 2000);
  expect(draw).not.toHaveBeenCalled();
  draw.mockRestore();
  layer.dispose();
});

it('强度处处为 1 kR 时，各高度角上的亮度与逐层累加的结果一致', () => {
  const SIZE = 8;
  const { layer } = layerAt(4);
  const { uniforms } = layer.object.material;
  const even = new DataTexture(new Float32Array([1, 1]), 1, 1, RGFormat, FloatType);
  even.needsUpdate = true;
  const view = frameView({ forward: fromHorizontal(0, 50 * RAD), fov: 80 * RAD, k: 0 }, 1, 1);
  setRows(uniforms.viewBasis.value, [view.right, view.up, view.forward]).transpose();
  uniforms.halfExtent.value.set(...view.halfExtent);
  uniforms.k.value = view.k;
  uniforms.footprint.value = even;
  uniforms.extinction.value.set(0, 0, 0);
  uniforms.airDensity.value = 0;
  uniforms.exposure.value = 1;
  const target = new WebGLRenderTarget(SIZE, SIZE, { type: FloatType });
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(layer.object, camera);
  const pixels = new Float32Array(4 * SIZE * SIZE);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  target.dispose();
  layer.dispose();
  const { green, red } = shadesOf(AURORA_COLORS.stock);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const at = (n: number) => ((n + 0.5) / SIZE) * 2 - 1;
    const direction = ndcToDirection(at(i % SIZE), at(Math.floor(i / SIZE)), view);
    const layers = green.map((shade, j) => {
      const { sin } = crossing(direction, EDGES_KM[j + 1]);
      return combine([1 / sin, shade], [1 / sin, red[j]]);
    });
    const expected = layers.reduce((sum, light) => combine([1, sum], [1, light]));
    for (let c = 0; c < 3; c++) expect(pixels[4 * i + c] / expected[c]).toBeCloseTo(1, 2);
  }
});
