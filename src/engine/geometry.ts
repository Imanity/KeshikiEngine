/** 每边 segments 格的方形网格的三角形索引，顶点逐行排列 */
export const gridIndices = (segments: number) =>
  Array.from({ length: segments * segments }, (_, i) => {
    const a = Math.floor(i / segments) * (segments + 1) + (i % segments);
    const b = a + segments + 1;
    return [a, a + 1, b, b, a + 1, b + 1];
  }).flat();
