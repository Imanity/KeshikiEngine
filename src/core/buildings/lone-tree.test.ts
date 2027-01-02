import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { TREE_VERTEX_STRIDE } from '../forest/tree-shape.ts';
import { LANDMARKS, placeLandmark } from './landmark.ts';
import { parseLandmark } from './landmark-file.ts';
import { isLoneTree, loneTreeOf } from './lone-tree.ts';

const read = (id: string) =>
  gunzipSync(readFileSync(new URL(`../../../public/data/landmarks/${id}.bin`, import.meta.url)));

describe.each(LANDMARKS.filter(isLoneTree))('$name', (landmark) => {
  const shape = parseLandmark(new Uint8Array(read(landmark.id)).buffer);
  const site = { ...landmark, latitude: landmark.latitude + 1e-5, refraction: true };
  const tree = loneTreeOf(landmark, placeLandmark(landmark, shape, site, 7));
  const vertices = Array.from({ length: tree.vertices.length / TREE_VERTEX_STRIDE }, (_, i) => {
    const [x, y, z, nx, ny, nz, u, v, shade] = tree.vertices.subarray(
      i * TREE_VERTEX_STRIDE,
      (i + 1) * TREE_VERTEX_STRIDE,
    );
    return { at: [x, y, z], normal: [nx, ny, nz], uv: [u, v], shade };
  });
  const cards = vertices.filter(({ uv }) => uv[0] >= 0);

  it('位置以树脚为原点，最高处为登记的树高', () => {
    expect(tree.root[1]).toBeCloseTo(-1e-5 * 6_378_137, 0);
    const highest = Math.max(...vertices.filter(({ uv }) => uv[0] < 0).map(({ at }) => at[2]));
    expect(highest).toBeCloseTo(landmark.heightM, 1);
    // 钻天杨细高，树冠的半径只有树高的两成
    expect(tree.radiusM).toBeGreaterThan(0.15 * landmark.heightM);
    expect(tree.radiusM).toBeLessThan(landmark.heightM);
  });

  // 推算只适用于北半球，见 core/forest/leaf-calendar.ts
  it.runIf(landmark.latitude < 0)('南半球的树登记了长叶与落叶的日子', () => {
    expect(tree.leafDates).toBeDefined();
  });

  it('每片枝叶铺满整张贴图，四个角的法线相同，因此一同长叶、落叶', () => {
    expect(cards.length % 4).toBe(0);
    let torn = 0;
    for (let i = 0; i < cards.length; i += 4) {
      const card = cards.slice(i, i + 4);
      expect(card.map(({ uv }) => uv.join())).toEqual(['0,0', '1,0', '1,1', '0,1']);
      if (card.some(({ normal }) => normal.some((n, k) => n !== card[0].normal[k]))) torn++;
    }
    expect(torn).toBe(0);
  });

  it('枝叶越靠里越暗', () => {
    const mean = (some: typeof cards) =>
      some.reduce((sum, { shade }) => sum + shade, 0) / some.length;
    const outward = ({ at }: (typeof cards)[number]) =>
      Math.hypot(at[0] - tree.axis[0], at[1] - tree.axis[1]) / tree.radiusM;
    const outer = mean(cards.filter((corner) => outward(corner) > 0.9));
    const lower = cards.filter(({ at }) => at[2] < 0.6 * landmark.heightM);
    expect(mean(lower.filter((corner) => outward(corner) < 0.3))).toBeLessThan(0.8 * outer);
  });
});
