import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { RAD } from '../core/math/vec3.ts';
import { frameView } from '../core/optics/projection.ts';
import { discGlare } from './disc-glare.ts';

const [WIDTH, HEIGHT] = [1200, 800];
const RADIUS = 0.266 * RAD;

type Frame = Parameters<typeof discGlare>[0];

/** 太阳在正南高 40° 处；视线朝南，比太阳低 below 度 */
function glareOf(below: number, { k = 1, fov = 70, visible = 1 } = {}) {
  const view = { forward: fromHorizontal(Math.PI, (40 - below) * RAD), fov: fov * RAD, k };
  const sun = { apparent: fromHorizontal(Math.PI, 40 * RAD), angularRadius: RADIUS };
  const frame = {
    bodies: { Sun: sun, Moon: sun },
    view: frameView(view, WIDTH, HEIGHT),
    exposure: 4e-5,
    lighting: { sunlight: [1e5, 1e5, 1e5] },
    unobstructed: [visible, 1],
    layers: { ground: true, sun: true },
  } as unknown as Frame;
  return discGlare(frame, 'Sun', WIDTH, HEIGHT);
}

describe('日月的光晕', () => {
  it('光源在画面中央时，位置与总光量正确', () => {
    const { center, flux, spread } = glareOf(0);
    expect(center[0]).toBeCloseTo(WIDTH / 2, 6);
    expect(center[1]).toBeCloseTo(HEIGHT / 2, 6);
    // 画面中心每像素的角度，球极投影：长边的平面宽度为 4·tan(fov/4)
    const pixelAngle = (4 * Math.tan((70 * RAD) / 4)) / WIDTH;
    const pixels = (Math.PI * RADIUS ** 2) / pixelAngle ** 2;
    expect(spread).toBeCloseTo(pixels / (4 * Math.PI), 6);
    expect(flux[1] / ((1e5 * 4e-5) / pixelAngle ** 2 - 1000 * pixels)).toBeCloseTo(1, 6);
  });

  it('移出画面的前后连续，不会突然消失', () => {
    const fluxes = [20, 22, 24, 26, 28].map((below) => glareOf(below));
    // 画面上缘约在 23° 处
    expect(fluxes[0].center[1]).toBeLessThan(HEIGHT);
    expect(fluxes[4].center[1]).toBeGreaterThan(HEIGHT);
    for (let i = 1; i < fluxes.length; i++)
      expect(fluxes[i].flux[1] / fluxes[i - 1].flux[1]).toBeCloseTo(1, 1);
  });

  it('被山挡住时没有光晕；取景器的直线投影中，身后的太阳也没有', () => {
    expect(glareOf(0, { visible: 0 }).flux).toEqual([0, 0, 0]);
    expect(glareOf(120, { k: 0, fov: 60 }).flux).toEqual([0, 0, 0]);
  });
});
