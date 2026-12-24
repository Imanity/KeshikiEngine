import { RAD } from '../math/vec3.ts';

/**
 * 光污染图集的分块格式：每块 10°×10°，网格间距 2′，每格一字节，为人工天顶亮度的对数。
 * 沿用原图集的取样位置：纬度落在网格线上，经度落在两线之间。
 */
export const CELLS_PER_DEGREE = 30;
export const TILE_DEGREES = 10;
export const TILE_CELLS = CELLS_PER_DEGREE * TILE_DEGREES;
const COLUMNS = 360 * CELLS_PER_DEGREE;
const TILES_AROUND = 360 / TILE_DEGREES;
/** 图集南至南纬 60°；再往南没有数据，视为没有人工光 */
export const TILE_ROWS = (90 + 60) / TILE_DEGREES;

/** 对数编码的下限，cd/m²，约为自然夜空的 2%；更暗的差别看不出来 */
const FLOOR = 4e-6;
/** 每一级相差 4.4%，约 0.05 等；上限约 0.25 cd/m² */
const STEPS_PER_DOUBLING = 16;

export const encodeLuminance = (luminance: number) =>
  Math.min(255, Math.round(Math.log2(1 + luminance / FLOOR) * STEPS_PER_DOUBLING));

const LUMINANCE = Float32Array.from(
  { length: 256 },
  (_, code) => FLOOR * (2 ** (code / STEPS_PER_DOUBLING) - 1),
);

const wrap = (value: number, period: number) => ((value % period) + period) % period;

/** 用左、上、左上三格预测当前格，只存差值；亮度变化平缓，因此压缩率高得多。 */
function predict(cells: Uint8Array, at: number) {
  const left = at % TILE_CELLS ? cells[at - 1] : 0;
  const up = at >= TILE_CELLS ? cells[at - TILE_CELLS] : 0;
  const corner = at % TILE_CELLS && at >= TILE_CELLS ? cells[at - TILE_CELLS - 1] : 0;
  return left + up - corner;
}

export const packTile = (cells: Uint8Array) => cells.map((cell, at) => cell - predict(cells, at));

export function unpackTile(packed: Uint8Array) {
  const cells = new Uint8Array(packed.length);
  packed.forEach((difference, at) => {
    cells[at] = difference + predict(cells, at);
  });
  return cells;
}

export const tileName = (column: number, row: number) => `${column}-${row}`;

export interface Point {
  /** 弧度 */
  latitude: number;
  longitude: number;
}

const toCell = ({ latitude, longitude }: Point) => ({
  column: (longitude / RAD + 180) * CELLS_PER_DEGREE - 0.5,
  row: (90 - latitude / RAD) * CELLS_PER_DEGREE,
});

/** 覆盖四周 radius（弧度）范围的各块 */
export function tilesAround({ latitude, longitude }: Point, radius: number): string[] {
  const reach =
    radius / Math.max(0.05, Math.cos(Math.min(Math.PI / 2, Math.abs(latitude) + radius)));
  const from = toCell({ latitude: latitude + radius, longitude: longitude - reach });
  const to = toCell({ latitude: latitude - radius, longitude: longitude + reach });
  const tile = (cell: number) => Math.floor(cell / TILE_CELLS);
  const names = new Set<string>();
  const lastRow = Math.min(TILE_ROWS - 1, tile(to.row + 1));
  for (let row = Math.max(0, tile(from.row)); row <= lastRow; row++)
    for (let column = tile(from.column); column <= tile(to.column + 1); column++)
      names.add(tileName(wrap(column, TILES_AROUND), row));
  return [...names];
}

/** 由已载入的各块查询人工天顶亮度，cd/m²；没有的块视为没有人工光。 */
export function createAtlas(tiles: ReadonlyMap<string, Uint8Array>) {
  const cell = (column: number, row: number) => {
    const x = wrap(column, COLUMNS);
    const tile = tiles.get(tileName(Math.floor(x / TILE_CELLS), Math.floor(row / TILE_CELLS)));
    return tile ? LUMINANCE[tile[(row % TILE_CELLS) * TILE_CELLS + (x % TILE_CELLS)]] : 0;
  };
  return (point: Point) => {
    const { column, row } = toCell(point);
    const [x, y] = [Math.floor(column), Math.floor(row)];
    const [fx, fy] = [column - x, row - y];
    return (
      (1 - fy) * ((1 - fx) * cell(x, y) + fx * cell(x + 1, y)) +
      fy * ((1 - fx) * cell(x, y + 1) + fx * cell(x + 1, y + 1))
    );
  };
}

export type Atlas = ReturnType<typeof createAtlas>;
