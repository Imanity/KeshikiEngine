/** 一座精细模型的形体；各构件的顶点依次排列，彼此不共用 */
export interface LandmarkShape {
  /** 每个顶点的东、北、上，以地标的坐标处的地面为原点，米 */
  positions: Float32Array;
  /** 朝外的单位法线；弯曲的面上逐渐变化 */
  normals: Float32Array;
  /** 每三个为一个三角形 */
  indices: Uint32Array;
}

/**
 * 文件为 gzip 压缩的小端数据：32 字节的文件头，各顶点的位置与法线（6 个 float32），
 * 各三角形的顶点序号（uint32）。文件头依次为标记、版本、顶点数、序号数、每个顶点的数值个数，其余为 0。
 * 沿用 Tamatamatori 的 TTLM 1：那里的实拍复核与画面验收以文件的哈希登记，不改格式便仍然有效。
 */
const MAGIC = 'TTLM';
const VERSION = 1;
const HEADER_BYTES = 32;
const STRIDE = 6;

/** vertices 为各顶点的位置与法线 */
export function packLandmark(vertices: Float32Array, indices: Uint32Array) {
  const file = new Uint8Array(HEADER_BYTES + vertices.byteLength + indices.byteLength);
  new TextEncoder().encodeInto(MAGIC, file);
  const header = [VERSION, vertices.length / STRIDE, indices.length, STRIDE];
  new Uint32Array(file.buffer, MAGIC.length, header.length).set(header);
  new Float32Array(file.buffer, HEADER_BYTES, vertices.length).set(vertices);
  new Uint32Array(file.buffer, HEADER_BYTES + vertices.byteLength).set(indices);
  return file;
}

export function parseLandmark(file: ArrayBuffer): LandmarkShape {
  const magic = new TextDecoder().decode(file.slice(0, MAGIC.length));
  if (magic !== MAGIC) throw new Error('地标模型的格式无法识别');
  const [version, count, length, stride] = new Uint32Array(file, MAGIC.length, 4);
  if (version !== VERSION || stride !== STRIDE) throw new Error('地标模型的版本不符');
  const vertices = new Float32Array(file, HEADER_BYTES, count * STRIDE);
  const indices = new Uint32Array(file, HEADER_BYTES + vertices.byteLength, length);
  const [positions, normals] = [new Float32Array(count * 3), new Float32Array(count * 3)];
  for (let i = 0; i < count; i++) {
    positions.set(vertices.subarray(i * STRIDE, i * STRIDE + 3), i * 3);
    normals.set(vertices.subarray(i * STRIDE + 3, (i + 1) * STRIDE), i * 3);
  }
  return { positions, normals, indices };
}
