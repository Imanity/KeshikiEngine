/** 四周有多密集的建筑：正方形的图，中心为机位，东西南北各延伸这么远，米 */
export const BUILT_UP_SPAN_M = 4000;
export const BUILT_UP_SIZE = 128;
const CELL_M = (2 * BUILT_UP_SPAN_M) / BUILT_UP_SIZE;
/** 占地达到这一比例，就算完全是市区；城市街区的建筑密度多在 20%–40% */
const DENSE = 0.25;

/** 图中某处的密集程度，0–1；x、y 为在机位以东、以北的距离，米。图外为 0 */
export function builtUpAt(map: Uint8Array, x: number, y: number) {
  const [column, row] = [x, y].map((value) => Math.floor((value + BUILT_UP_SPAN_M) / CELL_M));
  if (Math.min(column, row) < 0 || Math.max(column, row) >= BUILT_UP_SIZE) return 0;
  return map[row * BUILT_UP_SIZE + column] / 255;
}

/** 逐栋累加占地面积，得到各处的密集程度，0–255；由西南角起，逐行向北 */
export class BuiltUpMap {
  private readonly areas = new Float32Array(BUILT_UP_SIZE ** 2);

  /** x、y 为建筑在机位以东、以北的距离，米 */
  add(x: number, y: number, areaM2: number) {
    const [column, row] = [x, y].map((value) => Math.floor((value + BUILT_UP_SPAN_M) / CELL_M));
    if (Math.min(column, row) < 0 || Math.max(column, row) >= BUILT_UP_SIZE) return;
    this.areas[row * BUILT_UP_SIZE + column] += areaM2;
  }

  finish() {
    const map = new Uint8Array(BUILT_UP_SIZE ** 2);
    // 四周一圈留空，取样越出边缘时便得到零
    for (let row = 1; row < BUILT_UP_SIZE - 1; row++)
      for (let column = 1; column < BUILT_UP_SIZE - 1; column++) {
        const share = this.around(column, row) / (9 * CELL_M ** 2);
        map[row * BUILT_UP_SIZE + column] = Math.round(255 * Math.min(1, share / DENSE));
      }
    return map;
  }

  /** 连同相邻八格的占地面积 */
  private around(column: number, row: number) {
    let sum = 0;
    for (let y = row - 1; y <= row + 1; y++)
      for (let x = column - 1; x <= column + 1; x++) sum += this.areas[y * BUILT_UP_SIZE + x];
    return sum;
  }
}
