import { retry } from './retry.ts';

async function request(name: string, signal: AbortSignal | undefined, root: string) {
  const response = await fetch(`${root}data/${name}`, { signal });
  if (!response.ok) throw new Error(`${name} 加载失败：${response.status}`);
  return response.blob();
}

/** 应用所在的网址，由页面交给 worker */
export const assetRoot = () => new URL(import.meta.env.BASE_URL, document.baseURI).href;

/**
 * 载入随应用发布的数据（public/data）。root 为应用所在的网址：
 * 在 worker 中，相对的网址以脚本的位置为准，因此须由页面给出。
 */
export const loadAsset = (
  name: string,
  signal?: AbortSignal,
  root: string = import.meta.env.BASE_URL,
) => retry(() => request(name, signal, root), signal);

export const loadJson = async <T>(name: string, root?: string) =>
  JSON.parse(await (await loadAsset(name, undefined, root)).text()) as T;
