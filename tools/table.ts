/** 按列名取一行中的值 */
export type Row = (column: string) => string;

/** 解析带表头的分隔文本，每行返回一个按列名取值的函数。各目录的字段中都不含分隔符与换行。 */
export function parseTable(text: string, separator = ','): Row[] {
  const [header, ...rows] = text
    .trim()
    .split('\n')
    .map((line) => line.trim().replaceAll('"', '').split(separator));
  const columns = new Map(header.map((name, i) => [name, i]));
  return rows.map((cells) => (name) => {
    const index = columns.get(name);
    if (index === undefined) throw new Error(`缺少列 ${name}`);
    return cells[index] ?? '';
  });
}
