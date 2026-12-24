import type { ModelMesh, Placement } from './model-mesh.ts';

export interface Box {
  west: number;
  south: number;
  width: number;
  depth: number;
  bottom: number;
  top: number;
  feature?: number;
}

/** 由外侧看去逆时针的四边形，拆成两个三角形 */
const QUADS = [
  [0, 1, 5, 4], // 南
  [1, 3, 7, 5], // 东
  [3, 2, 6, 7], // 北
  [2, 0, 4, 6], // 西
  [4, 5, 7, 6], // 顶
  [1, 0, 2, 3], // 底
];

/** 一栋栋长方体的楼；每面的贴图坐标铺满 0–1 */
export function boxes(...list: Box[]): ModelMesh {
  const [positions, uvs, features, indices]: number[][] = [[], [], [], []];
  for (const { west, south, width, depth, bottom, top, feature = 0 } of list)
    for (const quad of QUADS) {
      const first = features.length;
      for (const corner of quad) {
        positions.push(west + (corner & 1) * width, south + ((corner >> 1) & 1) * depth);
        positions.push(corner & 4 ? top : bottom);
        features.push(feature);
      }
      uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
      indices.push(...[0, 1, 2, 0, 2, 3].map((i) => first + i));
    }
  return {
    positions: Float32Array.from(positions),
    uvs: Float32Array.from(uvs),
    features,
    indices: Uint32Array.from(indices),
  };
}

export const placed = (change: Partial<Placement> = {}): Placement => ({
  center: [0, 0],
  raiseM: 0,
  baseM: 0,
  groundM: 0,
  floorM: 3,
  bayM: 4,
  seed: 0.5,
  tint: [100, 100, 100, 1],
  roofTint: [50, 50, 50, 0],
  owner: 0,
  ...change,
});
