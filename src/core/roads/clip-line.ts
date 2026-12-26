/** 瓦片向四周多带一条边；截到瓦片以内，相邻两块才不会重叠 */
export function clipLine(points: { x: number; y: number }[], extent: number) {
  const pieces: (readonly [number, number])[][] = [];
  let piece: (readonly [number, number])[] = [];
  const end = () => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    let [from, to] = [0, 1];
    // Liang 与 Barsky 1984
    for (const [p, q] of [
      [-dx, a.x],
      [dx, extent - a.x],
      [-dy, a.y],
      [dy, extent - a.y],
    ]) {
      if (p === 0) {
        if (q < 0) to = -1;
      } else if (p < 0) from = Math.max(from, q / p);
      else to = Math.min(to, q / p);
    }
    if (from >= to) {
      end();
      continue;
    }
    if (piece.length === 0 || from > 0) {
      end();
      piece.push([a.x + from * dx, a.y + from * dy]);
    }
    piece.push([a.x + to * dx, a.y + to * dy]);
    if (to < 1) end();
  }
  end();
  return pieces;
}
