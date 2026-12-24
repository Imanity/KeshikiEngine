/** 最近一次参数未变时直接返回上次的结果。 */
export function memoizeLast<A extends unknown[], R>(compute: (...args: A) => R) {
  let last: { args: A; result: R } | null = null;
  return (...args: A) => {
    if (!last || args.some((arg, i) => arg !== last?.args[i]))
      last = { args, result: compute(...args) };
    return last.result;
  };
}
