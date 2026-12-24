/** 排队执行，同时进行的不超过 limit 项。返回加入队列的函数。 */
export function createQueue(limit: number) {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(task: () => Promise<T>) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await task();
    } finally {
      // 有人在等时直接让出位置，数目不变
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
