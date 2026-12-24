import { DataTexture, FloatType, LinearFilter, RGBAFormat, WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { BLOOM_DEFINES, Bloom } from './bloom.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import glare from './shaders/glare.glsl?raw';

const SIZE = 512;
const CENTER = SIZE / 2;
/** 画面中央的圆面 */
const disc = (radius: number, value: number) => (x: number, y: number) =>
  Math.hypot(x - CENTER, y - CENTER) < radius ? value : 0;

/**
 * 把图像送入光晕，返回结果的逐像素值，已除以级数。
 * drawn 为绘制时的边长，跟不上时会低于屏幕的 SIZE；pixel 的坐标始终以屏幕像素计。
 */
function bloomOf(pixel: (x: number, y: number) => number, drawn = SIZE) {
  const renderer = new WebGLRenderer();
  const data = new Float32Array(drawn * drawn * 4);
  const step = SIZE / drawn;
  for (let y = 0; y < drawn; y++)
    for (let x = 0; x < drawn; x++)
      data.fill(
        pixel((x + 0.5) * step, (y + 0.5) * step),
        (y * drawn + x) * 4,
        (y * drawn + x + 1) * 4,
      );
  const source = new DataTexture(data, drawn, drawn, RGBAFormat, FloatType);
  source.minFilter = source.magFilter = LinearFilter;
  source.needsUpdate = true;
  const bloom = new Bloom();
  bloom.resize(SIZE, SIZE);
  bloom.render(renderer, source);
  const values = evaluateGlsl(
    renderer,
    SIZE,
    {
      declarations: 'uniform sampler2D map;',
      body: `color = texture(map, gl_FragCoord.xy / ${SIZE}.0) / ${BLOOM_DEFINES.BLOOM_LEVELS}.0;`,
    },
    { map: { value: bloom.texture } },
  );
  bloom.dispose();
  renderer.dispose();
  return values.map(([value]) => value);
}

/** 圆面实际覆盖的像素数 */
const pixelsIn = (radius: number) =>
  Array.from({ length: SIZE ** 2 }, (_, i) =>
    disc(radius, 1)((i % SIZE) + 0.5, Math.floor(i / SIZE) + 0.5),
  ).reduce((sum, value) => sum + value, 0);

it('均匀画面经过光晕后亮度不变', () => {
  for (const value of bloomOf(() => 0.5)) expect(value).toBeCloseTo(0.5, 2);
});

it('亮点的光晕向外单调衰减，近似与角距离的平方成反比', () => {
  const values = bloomOf(disc(4, 1000));
  const at = (distance: number) => values[CENTER * SIZE + CENTER + distance];
  const [near, middle, far] = [12, 24, 48].map(at);
  expect(near).toBeGreaterThan(middle);
  expect(middle).toBeGreaterThan(far);
  for (const ratio of [near / middle, middle / far]) {
    expect(ratio).toBeGreaterThan(2);
    expect(ratio).toBeLessThan(8);
  }
});

it('临时降低绘制分辨率时，光晕的大小与亮度不变', () => {
  const [full, half] = [SIZE, SIZE / 2].map((drawn) => bloomOf(disc(16, 1000), drawn));
  for (const distance of [0, 24, 48, 96, 192]) {
    const i = CENTER * SIZE + CENTER + distance;
    expect(half[i] / full[i]).toBeGreaterThan(0.95);
    expect(half[i] / full[i]).toBeLessThan(1.05);
  }
});

it('直接算出的日月光晕与逐级模糊的结果相当', () => {
  const radius = 4;
  const blurred = bloomOf(disc(radius, 1000));
  const flux = 1000 * pixelsIn(radius);
  const renderer = new WebGLRenderer();
  const defines = Object.entries(BLOOM_DEFINES).map(([name, value]) => `#define ${name} ${value}`);
  const direct = evaluateGlsl(
    renderer,
    SIZE,
    {
      declarations: `${defines.join('\n')}\n${glare}`,
      body: `color = vec3(glare(gl_FragCoord.xy - ${CENTER}.0, ${(radius ** 2 / 4).toFixed(2)})).rgbb;`,
    },
    {},
  ).map(([value]) => (value * flux) / BLOOM_DEFINES.BLOOM_LEVELS);
  renderer.dispose();
  // 更远处受测试画面大小所限：逐级模糊到边缘时会重复边缘的像素
  for (const distance of [8, 16, 32, 64, 96]) {
    const i = CENTER * SIZE + CENTER + distance;
    expect(direct[i] / blurred[i]).toBeGreaterThan(0.75);
    expect(direct[i] / blurred[i]).toBeLessThan(1.3);
  }
});
