type Numbers = Float32Array | Uint32Array | Uint16Array | Int8Array | Uint8Array;

/** 边写边加倍的数组，几百万个数值时比普通数组省一半以上内存 */
export class GrowingArray<T extends Numbers> {
  length = 0;
  constructor(private data: T) {}

  push(...values: number[]) {
    if (this.length + values.length > this.data.length) {
      const Data = this.data.constructor as new (length: number) => T;
      const larger = new Data(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    this.data.set(values, this.length);
    this.length += values.length;
  }

  finish() {
    return this.data.slice(0, this.length) as T;
  }
}
