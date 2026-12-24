/** 首选镜像迟迟没有答复时，同时向下一个镜像请求，谁先到用谁 */
const HEDGE_MS = 3_000;
const TIMEOUT_MS = 20_000;
/** 出错或落后的镜像在此期间排到最后 */
const DEMOTION_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 镜像明确答复资源不存在，换别的镜像或重试都没有意义 */
export class MissingError extends Error {}

/** 一组内容相同的镜像：优先使用健康的，失败或太慢时自动切换。 */
export class Mirrors {
  private readonly demotedUntil = new Map<string, number>();

  constructor(private readonly urls: string[]) {}

  async fetch(path: string, signal: AbortSignal): Promise<Blob> {
    const settled = new AbortController();
    const urls = this.byHealth();
    let previous: Promise<unknown> = Promise.resolve();
    const attempts = urls.map((url, i) => {
      const turn = i === 0 ? previous : Promise.race([previous, sleep(HEDGE_MS)]);
      const attempt = turn.then(() => {
        settled.signal.throwIfAborted();
        return this.request(url, path, AbortSignal.any([signal, settled.signal]));
      });
      // 失败时立即轮到下一个；成功则永远不必轮到
      previous = attempt.then(() => new Promise(() => {})).catch(() => {});
      return attempt.then((blob) => ({ url, blob }));
    });
    try {
      const { url, blob } = await Promise.any(attempts);
      for (const slower of urls.slice(0, urls.indexOf(url))) this.demote(slower);
      return blob;
    } catch (error) {
      signal.throwIfAborted();
      const failures = error instanceof AggregateError ? error.errors : [error];
      throw failures.find((failure) => failure instanceof MissingError) ?? failures[0];
    } finally {
      settled.abort();
    }
  }

  private async request(url: string, path: string, signal: AbortSignal) {
    const response = await fetch(`${url}/${path}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (response.status === 404) throw new MissingError(response.url);
    if (!response.ok) throw new Error(`${response.status} ${response.url}`);
    return response.blob();
  }

  private demote(url: string) {
    this.demotedUntil.set(url, Date.now() + DEMOTION_MS);
  }

  private byHealth() {
    const now = Date.now();
    const demoted = (url: string) => Number((this.demotedUntil.get(url) ?? 0) > now);
    return this.urls.toSorted((a, b) => demoted(a) - demoted(b));
  }
}
