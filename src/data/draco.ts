import binary from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import wrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?raw';
import type { ModelMesh } from '../core/buildings/model-mesh.ts';
import type { PackedMesh } from './model-tile.ts';

/** 解码器的接口中用到的部分，见 https://github.com/google/draco/blob/main/src/draco/javascript/emscripten/draco_web_decoder.idl */
interface Draco {
  Decoder: new () => Decoder;
  Mesh: new () => Mesh;
  DT_FLOAT32: number;
  DT_UINT32: number;
  HEAPF32: Float32Array;
  HEAPU32: Uint32Array;
  _malloc(bytes: number): number;
  _free(pointer: number): void;
  destroy(object: object): void;
}

interface Mesh {
  num_faces(): number;
  num_points(): number;
}

interface Decoder {
  DecodeArrayToMesh(data: Uint8Array, bytes: number, mesh: Mesh): Status;
  GetTrianglesUInt32Array(mesh: Mesh, bytes: number, pointer: number): boolean;
  GetAttributeByUniqueId(mesh: Mesh, id: number): object;
  GetAttributeDataArrayForAllPoints(
    mesh: Mesh,
    attribute: object,
    type: number,
    bytes: number,
    pointer: number,
  ): boolean;
}

interface Status {
  ok(): boolean;
  error_msg(): string;
}

/** three 附带的解码器是普通脚本，补上导出语句后才能在模块 Worker 中载入 */
async function load() {
  const source = new Blob([wrapper, '\nexport default DracoDecoderModule;'], {
    type: 'text/javascript',
  });
  const url = URL.createObjectURL(source);
  try {
    const { default: create } = (await import(/* @vite-ignore */ url)) as {
      default: (options: { wasmBinary: ArrayBuffer }) => Promise<Draco>;
    };
    const response = await fetch(binary);
    if (!response.ok) throw new Error(`${response.status} ${binary}`);
    return await create({ wasmBinary: await response.arrayBuffer() });
  } finally {
    URL.revokeObjectURL(url);
  }
}

let loading: Promise<Draco> | undefined;

/** 解开一组三角形；属性的名称见 PackedMesh */
export async function unpack({ packed, attributes }: PackedMesh): Promise<ModelMesh> {
  loading ??= load();
  const draco = await loading;
  const decoder = new draco.Decoder();
  const mesh = new draco.Mesh();
  /** 由解码器的内存中取出一段四字节的数值 */
  const read = <T extends Float32Array | Uint32Array>(
    length: number,
    heap: () => T,
    write: (bytes: number, pointer: number) => boolean,
  ) => {
    const pointer = draco._malloc(4 * length);
    try {
      if (!write(4 * length, pointer)) throw new Error('城市模型缺少所需的属性');
      // 分配内存后，原来的视图可能已经失效，因此这时才取
      return heap().slice(pointer / 4, pointer / 4 + length) as T;
    } finally {
      draco._free(pointer);
    }
  };
  try {
    const status = decoder.DecodeArrayToMesh(packed, packed.byteLength, mesh);
    if (!status.ok()) throw new Error(`城市模型无法解码：${status.error_msg()}`);
    const points = mesh.num_points();
    const attribute = (id: number, size: number) =>
      read(
        size * points,
        () => draco.HEAPF32,
        (bytes, pointer) =>
          decoder.GetAttributeDataArrayForAllPoints(
            mesh,
            decoder.GetAttributeByUniqueId(mesh, id),
            draco.DT_FLOAT32,
            bytes,
            pointer,
          ),
      );
    const { POSITION, TEXCOORD_0, _BATCHID, _FEATURE_ID_0 } = attributes;
    return {
      positions: attribute(POSITION, 3),
      // 名古屋的数据中，有几个顶点的贴图坐标不是数值
      uvs:
        TEXCOORD_0 === undefined
          ? null
          : attribute(TEXCOORD_0, 2).map((value) => (Number.isFinite(value) ? value : 0)),
      features: attribute(_BATCHID ?? _FEATURE_ID_0, 1),
      indices: read(
        3 * mesh.num_faces(),
        () => draco.HEAPU32,
        (bytes, pointer) => decoder.GetTrianglesUInt32Array(mesh, bytes, pointer),
      ),
    };
  } finally {
    draco.destroy(mesh);
    draco.destroy(decoder);
  }
}
