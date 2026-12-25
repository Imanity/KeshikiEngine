/** glb 文件中用到的部分，格式见 https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html */
interface Gltf {
  bufferViews: { byteOffset?: number; byteLength: number }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  nodes: { name: string; mesh: number; extras: Pick<GlbNode, 'material' | 'color'> }[];
}

/** 一个构件；材质与底色见 landmarks/landmark_blender.py */
export interface GlbNode {
  name: string;
  material: string;
  /** 线性 RGB */
  color: number[];
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
}

const ARRAYS = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

/** 读出 Blender 导出的各个构件；坐标已在世界坐标中，节点不得另有变换 */
export function readNodes(file: Buffer): GlbNode[] {
  if (file.toString('latin1', 0, 4) !== 'glTF') throw new Error('不是 glb 文件');
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength)) as Gltf;
  const body = file.subarray(28 + jsonLength);
  const read = (index: number, width: number) => {
    const { bufferView, byteOffset = 0, componentType, count } = gltf.accessors[index];
    const Values = ARRAYS[componentType as keyof typeof ARRAYS];
    if (!Values) throw new Error(`没有料到的数值类型：${componentType}`);
    const start = (gltf.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
    const bytes = body.subarray(start, start + count * width * Values.BYTES_PER_ELEMENT);
    return new Values(new Uint8Array(bytes).buffer);
  };
  return gltf.nodes.map(({ name, mesh, extras, ...rest }) => {
    const { primitives } = gltf.meshes[mesh];
    if (Object.keys(rest).length > 0 || primitives.length !== 1)
      throw new Error(`${name} 的结构与导出脚本不符`);
    const [{ attributes, indices }] = primitives;
    return {
      name,
      ...extras,
      positions: read(attributes.POSITION, 3) as Float32Array,
      normals: read(attributes.NORMAL, 3) as Float32Array,
      indices: read(indices, 1) as GlbNode['indices'],
    };
  });
}
