import { describe, expect, it } from 'vitest';
import { fromHorizontal, toHorizontal } from '../astro/horizontal.ts';
import { angleBetween, RAD } from '../math/vec3.ts';
import {
  type AspectRatio,
  type CameraSetup,
  cameraView,
  contains,
  fieldOfView,
  imageSize,
  npfShutterS,
  outline,
  rule500ShutterS,
  type Sensor,
  trailPixels,
} from './camera.ts';
import { ndcToDirection, project } from './projection.ts';

const fullFrame: Sensor = { widthMm: 36, heightMm: 24, megapixels: 24 };
const apsC: Sensor = { widthMm: 23.5, heightMm: 15.6, megapixels: 26 };
const landscape = { sensor: fullFrame, focalLengthMm: 24, portrait: false };
const portrait = { ...landscape, portrait: true };

describe('相机视场', () => {
  it('全画幅 24 mm 为 73.7° × 53.1°，竖拍时对调', () => {
    const [across, up] = fieldOfView(landscape);
    expect(across / RAD).toBeCloseTo(73.74, 2);
    expect(up / RAD).toBeCloseTo(53.13, 2);
    expect(fieldOfView(portrait)).toEqual([up, across]);
  });

  it.each([landscape, portrait])('画框四边中点之间的夹角等于视场', (camera) => {
    const view = cameraView(camera, { azimuth: 2, altitude: 0.6, roll: 0.3 });
    const across = angleBetween(ndcToDirection(-1, 0, view), ndcToDirection(1, 0, view));
    const up = angleBetween(ndcToDirection(0, -1, view), ndcToDirection(0, 1, view));
    expect(across).toBeCloseTo(fieldOfView(camera)[0], 10);
    expect(up).toBeCloseTo(fieldOfView(camera)[1], 10);
  });

  it.each<[AspectRatio, Sensor, number, number]>([
    ['3:2', fullFrame, 36, 24],
    ['4:3', fullFrame, 32, 24],
    ['1:1', fullFrame, 24, 24],
    ['16:9', fullFrame, 36, 20.25],
    ['3:2', { widthMm: 17.3, heightMm: 13, megapixels: 20 }, 17.3, 17.3 / 1.5],
  ])('宽高比 %s 由画幅裁切，另一边不变', (aspect, sensor, widthMm, heightMm) => {
    const camera: CameraSetup = { ...landscape, sensor, aspect };
    const [width, height] = imageSize(camera);
    expect(width).toBeCloseTo(widthMm, 12);
    expect(height).toBeCloseTo(heightMm, 12);
    expect(imageSize({ ...camera, portrait: true })).toEqual([height, width]);
    expect(fieldOfView(camera)[0]).toBeCloseTo(2 * Math.atan(widthMm / 48), 12);
    // 像素的大小不变，快门建议也不变
    expect(npfShutterS(camera, 2.8)).toBe(npfShutterS({ ...landscape, sensor }, 2.8));
  });

  it('不倾斜时上边水平居中，顺时针倾斜时上边转向右侧', () => {
    const top = (roll: number) =>
      toHorizontal(
        ndcToDirection(0, 0.1, cameraView(landscape, { azimuth: 1, altitude: 0, roll })),
      );
    expect(top(0)[0]).toBeCloseTo(1, 12);
    expect(top(0.5)[0]).toBeGreaterThan(1);
  });

  it('轮廓上的点都在画面边缘，内外判断正确', () => {
    const view = cameraView(portrait, { azimuth: 3, altitude: 0.4, roll: 0 });
    const points = outline(view, 4);
    expect(points).toHaveLength(16);
    const nudge = (scale: number) =>
      points.map((_, i) => {
        const edge = (i % 4) / 2 - 1;
        const [x, y] = [
          [edge, 1],
          [1, -edge],
          [-edge, -1],
          [-1, edge],
        ][Math.floor(i / 4)];
        return ndcToDirection(x * scale, y * scale, view);
      });
    expect(nudge(0.999).every((direction) => contains(view, direction))).toBe(true);
    expect(nudge(1.001).some((direction) => contains(view, direction))).toBe(false);
    expect(contains(view, fromHorizontal(3 + Math.PI, -0.4))).toBe(false);
  });
});

describe('快门建议', () => {
  it('全画幅 2400 万像素、24 mm f/2.8：NPF 约 11.6 秒，500 法则 20.8 秒', () => {
    // 像素间距 6 µm：(35 × 2.8 + 30 × 6) / 24
    expect(npfShutterS(landscape, 2.8)).toBeCloseTo(278 / 24, 6);
    expect(rule500ShutterS(landscape)).toBeCloseTo(500 / 24, 6);
  });

  it('500 法则按等效焦距折算', () => {
    const ratio = rule500ShutterS({ ...landscape, sensor: apsC }) / rule500ShutterS(landscape);
    expect(ratio).toBeCloseTo(1 / 1.534, 3);
  });

  it('20 秒内，24 mm 画面上的赤道恒星移动约 5.8 个像素', () => {
    // 15.041″ × 20 = 300.8″；每像素 6 µm / 24 mm = 51.6″
    expect(trailPixels(landscape, 20)).toBeCloseTo(300.82 / 51.566, 2);
  });
});

describe('鱼眼镜头', () => {
  const circular = { ...landscape, focalLengthMm: 8, fisheye: true };
  const diagonal = { ...landscape, focalLengthMm: 15, fisheye: true };

  it('全画幅 8 mm 为 180° 圆形，15 mm 充满画面、对角约 180°', () => {
    expect(fieldOfView(circular).map((fov) => fov / RAD)).toEqual([180, 180]);
    const [across, up] = fieldOfView(diagonal);
    // 等立体角投影：4·asin(d / 4f)
    expect(Math.abs(across / (4 * Math.asin(36 / 60)) - 1)).toBeLessThan(0.02);
    expect(Math.abs(up / (4 * Math.asin(24 / 60)) - 1)).toBeLessThan(0.02);
  });

  it('像高与等立体角投影相差不到 1.6%', () => {
    const view = cameraView(circular, { azimuth: 0, altitude: 0, roll: 0 });
    for (let degrees = 5; degrees <= 90; degrees += 5) {
      const point = project([Math.sin(degrees * RAD), 0, Math.cos(degrees * RAD)], view.k);
      if (!point) throw new Error('应当在画面内');
      const heightMm = (point[0] / view.halfExtent[0]) * 18;
      expect(Math.abs(heightMm / (2 * 8 * Math.sin((degrees * RAD) / 2)) - 1)).toBeLessThan(0.016);
    }
  });

  it('像圈以外不算在画面内，轮廓不超过像圈', () => {
    const aim = { azimuth: 1, altitude: 80 * RAD, roll: 0 };
    const view = cameraView(circular, aim);
    expect(contains(view, fromHorizontal(1, 0))).toBe(true);
    expect(contains(view, fromHorizontal(1 + Math.PI, 0))).toBe(false);
    for (const direction of outline(view))
      expect(angleBetween(direction, view.forward)).toBeLessThanOrEqual(90 * RAD + 1e-9);
  });
});
