import { DataTexture, Matrix3, WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { ECLIPTIC } from '../core/astro/ecliptic.ts';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import { withoutHAlpha } from '../core/photometry/dss.ts';
import { decodeLuminance, encodeLuminance, H_ALPHA_MAP } from '../core/photometry/luminance-map.ts';
import { zodiacalLight } from '../core/photometry/zodiacal-light.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import { createZodiacalTable } from './layers/diffuse-light-layer.ts';
import zodiacal from './shaders/zodiacal-light.glsl?raw';
import { GLSL, setRows } from './sky-uniforms.ts';

const SIZE = 24;
const SUN_LONGITUDE = 200;

it('黄道光的着色器与 TypeScript 相差小于 2%', () => {
  const renderer = new WebGLRenderer();
  const values = evaluateGlsl(
    renderer,
    SIZE,
    {
      declarations: `${GLSL.constants}\n${zodiacal}`,
      // 横向为黄经 0–360°，纵向为黄纬 −90–90°；先转回赤道坐标，连同坐标变换一起检验
      body: `vec2 cell = gl_FragCoord.xy / ${SIZE}.0;
        float longitude = cell.x * 2.0 * PI, latitude = (cell.y - 0.5) * PI;
        vec3 v = vec3(cos(latitude) * cos(longitude), cos(latitude) * sin(longitude), sin(latitude));
        color = vec4(vec3(zodiacalLight(v * ecliptic)), 1.0);`,
    },
    {
      zodiacalTable: { value: createZodiacalTable() },
      ecliptic: { value: setRows(new Matrix3(), ECLIPTIC) },
      sunLongitude: { value: SUN_LONGITUDE * RAD },
    },
  );
  renderer.dispose();
  values.forEach(([value], i) => {
    const longitude = (((i % SIZE) + 0.5) / SIZE) * 360;
    const latitude = ((Math.floor(i / SIZE) + 0.5) / SIZE - 0.5) * 180;
    const elongation = Math.abs(((longitude - SUN_LONGITUDE + 540) % 360) - 180);
    const expected = zodiacalLight(elongation, latitude);
    expect(Math.abs(value / expected - 1), `${longitude} ${latitude}`).toBeLessThan(0.02);
  });
});

it('Hα 强度的解码、从影像中去掉 Hα 的算法与 TypeScript 一致', () => {
  const renderer = new WebGLRenderer();
  const map = new DataTexture(new Uint8Array([160, 0, 0, 255]), 1, 1);
  map.needsUpdate = true;
  const evaluate = (expression: string) =>
    evaluateGlsl(
      renderer,
      1,
      {
        declarations: `${GLSL.hAlpha}\nuniform sampler2D map;`,
        body: `float rayleighs = hAlphaIntensity(map, vec3(1.0, 0.0, 0.0), 1.0);
          color = vec4(${expression}, 1.0);`,
      },
      { map: { value: map } },
    )[0];
  const [intensity] = evaluate('vec3(rayleighs)');
  const nebula: Vec3 = [4e-4, 2e-4, 5e-5];
  const remaining = evaluate(`withoutHAlpha(vec3(${nebula.join(', ')}), dssNebula(rayleighs))`);
  renderer.dispose();

  const expected = decodeLuminance(160 / 255, H_ALPHA_MAP);
  expect(intensity / expected).toBeCloseTo(1, 3);
  withoutHAlpha(nebula, expected).forEach((value, c) => {
    expect(remaining[c] / value).toBeCloseTo(1, 3);
  });
});

it('亮度贴图的编码可逆', () => {
  for (const luminance of [0, 1e-5, 2e-4, 3e-3])
    expect(decodeLuminance(encodeLuminance(luminance))).toBeCloseTo(luminance, 9);
});
