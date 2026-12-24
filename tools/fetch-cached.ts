import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** 下载并缓存到 .cache/，重复运行不再请求网络。404 返回 null。 */
export async function fetchCached(
  url: string,
  name: string,
  init: RequestInit = {},
): Promise<Buffer | null> {
  const file = join(import.meta.dirname, '../.cache', name);
  try {
    return await readFile(file);
  } catch {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    const data = Buffer.from(await response.arrayBuffer());
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, data);
    return data;
  }
}
