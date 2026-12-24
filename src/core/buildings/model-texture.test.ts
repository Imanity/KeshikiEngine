import { expect, it } from 'vitest';
import { boxes } from './box.fixture.ts';
import { cropPhoto, photoNeed } from './model-texture.ts';

const size = { width: 20, depth: 20, bottom: 0, top: 50 };
const all = () => true;

/** 贴图坐标由 0–1 换到 from–to */
function within(mesh: ReturnType<typeof boxes>, from: number, to: number) {
  return { ...mesh, uvs: (mesh.uvs ?? new Float32Array()).map((v) => from + v * (to - from)) };
}

it('近处的楼需要更清晰的贴图，像素数与距离的平方成反比', () => {
  const need = (south: number) => photoNeed(boxes({ ...size, west: 0, south }), all)?.pixels ?? 0;
  expect(need(1000) / need(2000)).toBeCloseTo(4, 0);
  // 100 m 以内一视同仁
  expect(need(20)).toBeCloseTo(need(50));
});

it('只留下用到的范围，裁剪后的坐标又铺满 0–1', () => {
  const mesh = within(boxes({ ...size, west: 0, south: 100 }), 0.25, 0.5);
  const need = photoNeed(mesh, all);
  expect(need).toMatchObject({ crop: [0.25, 0.25, 0.5, 0.5], repeats: false });
  cropPhoto(mesh.uvs, [0.25, 0.25, 0.5, 0.5]);
  expect([Math.min(...mesh.uvs), Math.max(...mesh.uvs)]).toEqual([0, 1]);
  expect(photoNeed(mesh, () => false)).toBeNull();
});

it('重复排列的贴图不裁剪；略微超出边缘的只是误差', () => {
  const mesh = boxes({ ...size, west: 0, south: 100 });
  const whole = { crop: [0, 0, 1, 1] };
  expect(photoNeed(within(mesh, 0.2, 3.2), all)).toMatchObject({ ...whole, repeats: true });
  expect(photoNeed(within(mesh, -0.005, 1.005), all)).toMatchObject({ ...whole, repeats: false });
});
