/** 把若干份数据合为一个压缩文件：首行为说明，JSON 格式，其后各份首尾相接 */
export function pack(index: unknown, parts: (Uint8Array | Uint16Array)[]) {
  const file = new Blob([JSON.stringify(index), '\n', ...parts.map((part) => part.slice())]);
  return new Response(file.stream().pipeThrough(new CompressionStream('gzip')));
}

/** 与 pack 相反；take 依次取出后面的若干字节，left 为还剩多少 */
export async function unpack<T>(response: Response) {
  const file = (await response.blob()).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(file).arrayBuffer());
  let at = bytes.indexOf('\n'.charCodeAt(0)) + 1;
  const index: T = JSON.parse(new TextDecoder().decode(bytes.subarray(0, at)));
  return {
    index,
    take(length: number) {
      at += length;
      return bytes.slice(at - length, at);
    },
    left: () => bytes.length - at,
  };
}
