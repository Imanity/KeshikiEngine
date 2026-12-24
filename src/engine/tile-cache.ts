import { MissingError } from '../data/mirrors.ts';

const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 60_000;

interface Options<T> {
  load(key: string, signal: AbortSignal): Promise<T>;
  dispose(tile: T): void;
  /** 瓦片到达、失败或到了重试时间时调用 */
  onChange(): void;
  concurrency: number;
  capacity: number;
}

/**
 * 分块资源：按优先级并发载入，不再需要时取消，失败后逐次延长间隔重试，
 * 超出容量时丢弃最久未用的。
 */
export class TileCache<T> {
  /** Map 的插入顺序即最近使用顺序 */
  private readonly loaded = new Map<string, T>();
  private readonly loading = new Map<string, AbortController>();
  private readonly failures = new Map<string, { count: number; retryAt: number }>();
  private readonly events = new AbortController();

  constructor(private readonly options: Options<T>) {
    const retryAll = () => {
      this.failures.clear();
      options.onChange();
    };
    globalThis.addEventListener?.('online', retryAll, { signal: this.events.signal });
  }

  /** 是否有瓦片因故障未能载入、正等待重试 */
  get failing() {
    return [...this.failures.values()].some(({ retryAt }) => Number.isFinite(retryAt));
  }

  has = (key: string) => this.loaded.has(key);

  /** 取用并标记为最近使用。 */
  use(key: string) {
    const tile = this.loaded.get(key);
    if (tile === undefined) return undefined;
    this.loaded.delete(key);
    this.loaded.set(key, tile);
    return tile;
  }

  /** 声明当前需要的全部瓦片，重要的在前；返回尚未载入的数量。 */
  request(wanted: string[]) {
    const keys = new Set(wanted);
    for (const [key, controller] of this.loading) if (!keys.has(key)) controller.abort();
    for (const key of this.failures.keys()) if (!keys.has(key)) this.failures.delete(key);

    const now = Date.now();
    const missing = [...keys].filter((key) => !this.loaded.has(key));
    for (const key of missing) {
      if (this.loading.size >= this.options.concurrency) break;
      const due = (this.failures.get(key)?.retryAt ?? 0) <= now;
      if (due && !this.loading.has(key)) void this.load(key);
    }
    this.evict(keys);
    return missing.length;
  }

  private async load(key: string) {
    const controller = new AbortController();
    this.loading.set(key, controller);
    try {
      this.loaded.set(key, await this.options.load(key, controller.signal));
      this.failures.delete(key);
    } catch (error) {
      if (!controller.signal.aborted) this.postpone(key, error);
    } finally {
      this.loading.delete(key);
      if (!this.events.signal.aborted) this.options.onChange();
    }
  }

  private postpone(key: string, error: unknown) {
    const count = (this.failures.get(key)?.count ?? 0) + 1;
    const permanent = error instanceof MissingError;
    const delay = permanent
      ? Number.POSITIVE_INFINITY
      : Math.min(LAST_RETRY_MS, FIRST_RETRY_MS * 2 ** (count - 1));
    this.failures.set(key, { count, retryAt: Date.now() + delay });
    if (!permanent) setTimeout(() => !this.events.signal.aborted && this.options.onChange(), delay);
  }

  private evict(inUse: Set<string>) {
    for (const [key, tile] of this.loaded) {
      if (this.loaded.size <= this.options.capacity) return;
      if (inUse.has(key)) continue;
      this.options.dispose(tile);
      this.loaded.delete(key);
    }
  }

  dispose() {
    this.events.abort();
    for (const controller of this.loading.values()) controller.abort();
    for (const tile of this.loaded.values()) this.options.dispose(tile);
    this.loaded.clear();
  }
}
