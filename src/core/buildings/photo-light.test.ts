import { expect, it } from 'vitest';
import { boxes } from './box.fixture.ts';
import { WALL_ALBEDO } from './daylit-walls.ts';
import { addColors, faceOf, meanAlbedo, noColors, photoGains } from './photo-light.ts';

/** 每个像素依次为给定的灰度 */
const photo = (width: number, ...grays: number[]) => ({
  data: grays.flatMap((gray) => [gray, gray, gray, 255]),
  width,
  height: grays.length / width,
});
const linear = (gray: number) => ((gray / 255 + 0.055) / 1.055) ** 2.4;

it('墙面按朝向分为八类，屋顶另算', () => {
  expect([faceOf(0, 1, 0), faceOf(1, 0, 0), faceOf(0, -1, 0), faceOf(-1, 0, 0)]).toEqual([
    0, 2, 4, 6,
  ]);
  expect(faceOf(0.1, 0.1, 0.99)).toBe(8);
});

it('同一栋楼向阳与背阴的墙，除去光照后一样亮；深浅不同的楼仍有差别', () => {
  const size = { west: 0, south: 50, width: 30, depth: 30, bottom: 0, top: 60 };
  /** 三角形按南、东、北、西、顶、底排列，每面两个 */
  const facesOf = (mesh: ReturnType<typeof boxes>, face: number) => ({
    ...mesh,
    indices: mesh.indices.subarray(face * 6, face * 6 + 6),
  });
  const shoot = (south: number, others: number) => {
    const colors = noColors();
    [south, others, others, others, others].forEach((gray, face) => {
      addColors(facesOf(boxes(size), face), photo(1, gray), () => colors);
    });
    return { colors, facade: 'windows' as const };
  };
  const [pale, dark] = [shoot(240, 120), shoot(120, 60)];
  const gains = photoGains([pale, dark]);
  const south = (gray: number) => linear(gray) * gains[4 * 3];
  const north = (gray: number) => linear(gray) * gains[0];
  expect(south(240) + south(120)).toBeCloseTo(north(120) + north(60), 5);
  expect((south(240) + south(120)) / 2).toBeCloseTo(WALL_ALBEDO.windows, 5);
  const [bright, dim] = [pale, dark].map(({ colors }) => meanAlbedo(colors, gains, 'walls')?.[0]);
  expect(bright).toBeGreaterThan(3 * (dim ?? 1));
});

it('贴图超出 0–1 时重复排列；没有贴图的楼没有颜色', () => {
  const mesh = boxes({ west: 0, south: 50, width: 10, depth: 10, bottom: 0, top: 10 });
  const colors = noColors();
  const shifted = { ...mesh, uvs: (mesh.uvs ?? new Float32Array()).map((value) => value + 3) };
  const [plain, repeated] = [mesh, shifted].map((each) => {
    const sums = noColors();
    addColors(each, photo(2, 0, 80, 160, 240), () => sums);
    return sums;
  });
  expect([...repeated]).toEqual([...plain]);
  addColors({ ...mesh, uvs: null }, photo(1, 255), () => colors);
  expect(meanAlbedo(colors, new Float32Array(27), 'walls')).toBeNull();
});
