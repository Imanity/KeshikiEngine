/** 断线或服务器出错后，隔这么久再试 */
const RETRY_AFTER_MS = [1_000, 4_000];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 野外网络不稳，失败后重试两次。 */
export async function retry<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (const delay of RETRY_AFTER_MS) {
    try {
      return await task();
    } catch (error) {
      signal?.throwIfAborted();
      console.warn('未能载入，稍后重试', error);
      await sleep(delay);
    }
  }
  return task();
}
