/**
 * 城市模型的瓦片：3D Tiles 1.0 的 b3dm，或 1.1 直接使用的 glb。
 * 格式见 https://docs.ogc.org/cs/22-025r4/22-025r4.html 与
 * https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
 */

/** glTF 中用到的部分 */
interface Gltf {
  bufferViews: { byteOffset?: number; byteLength: number }[];
  images?: { bufferView: number; mimeType: string }[];
  textures?: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
  nodes: { mesh?: number; translation?: number[]; children?: number[] }[];
  meshes: { primitives: Primitive[] }[];
  extensions?: {
    CESIUM_RTC?: { center: number[] };
    EXT_structural_metadata?: {
      propertyTables: { count: number; properties: Record<string, PropertyColumn> }[];
    };
  };
}

interface Primitive {
  material?: number;
  extensions?: {
    KHR_draco_mesh_compression?: { bufferView: number; attributes: Record<string, number> };
  };
}

interface PropertyColumn {
  values: number;
  stringOffsets?: number;
}

export interface PackedMesh {
  /** Draco 压缩的三角形，以及各属性的编号 */
  packed: Uint8Array;
  attributes: Record<string, number>;
  /** 贴图的序号；没有贴图时为 null */
  image: number | null;
}

export interface PackedTile {
  /** 坐标的原点，地心坐标，米 */
  center: number[];
  meshes: PackedMesh[];
  images: Blob[];
  /** 各栋楼的编号 */
  ids: string[];
  /** 各栋楼的用途；没有注明的为 null */
  usages: (string | null)[];
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const magicOf = (bytes: Uint8Array) => text(bytes.subarray(0, 4));

/** glb：12 字节的文件头，此后各段为长度、类型与内容，依次是 JSON 与二进制 */
function readGlb(bytes: Uint8Array) {
  if (magicOf(bytes) !== 'glTF') throw new Error('城市模型的格式无法识别');
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  const jsonLength = header.getUint32(12, true);
  const gltf = JSON.parse(text(bytes.subarray(20, 20 + jsonLength))) as Gltf;
  const body = bytes.subarray(28 + jsonLength);
  const view = (index: number) => {
    const { byteOffset = 0, byteLength } = gltf.bufferViews[index];
    return body.subarray(byteOffset, byteOffset + byteLength);
  };
  return { gltf, view };
}

/** b3dm：28 字节的文件头，此后是两张属性表与 glb */
function unwrap(bytes: Uint8Array) {
  if (magicOf(bytes) !== 'b3dm') return { glb: bytes, table: null };
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  const [featureJson, featureBody, batchJson, batchBody] = [12, 16, 20, 24].map((at) =>
    header.getUint32(at, true),
  );
  const start = 28 + featureJson + featureBody;
  const table = JSON.parse(text(bytes.subarray(start, start + batchJson))) as Record<
    string,
    (string | null)[] | undefined
  >;
  return { glb: bytes.subarray(start + batchJson + batchBody), table };
}

/** 1.1 版的属性表按列存放，文字首尾相接，另有各段的起点 */
function readColumn(
  { gltf, view }: ReturnType<typeof readGlb>,
  name: string,
): (string | null)[] | undefined {
  const [table] = gltf.extensions?.EXT_structural_metadata?.propertyTables ?? [];
  const column = table?.properties[name];
  if (column?.stringOffsets === undefined) return undefined;
  const values = view(column.values);
  const offsets = view(column.stringOffsets);
  const starts = new DataView(offsets.buffer, offsets.byteOffset);
  return Array.from({ length: table.count }, (_, i) =>
    text(values.subarray(starts.getUint32(4 * i, true), starts.getUint32(4 * i + 4, true))),
  );
}

export function parseModelTile(data: ArrayBuffer): PackedTile {
  const { glb, table } = unwrap(new Uint8Array(data));
  const file = readGlb(glb);
  const { gltf, view } = file;
  const { nodes, meshes, materials, textures, images = [] } = gltf;
  const [node] = nodes;
  if (nodes.length !== 1 || node.mesh === undefined) throw new Error('城市模型的层次无法识别');
  // 平移按 glTF 的坐标轴给出，y 轴朝上
  const [x, y, z] = node.translation ?? [0, 0, 0];
  const [rx, ry, rz] = gltf.extensions?.CESIUM_RTC?.center ?? [0, 0, 0];
  const ids = table?.gml_id ?? readColumn(file, 'gml_id');
  if (!ids) throw new Error('城市模型没有给出各栋楼的编号');
  const usages = table?.['bldg:usage'] ?? readColumn(file, 'bldg:usage') ?? [];
  return {
    center: [x + rx, -z + ry, y + rz],
    meshes: meshes[node.mesh].primitives.map(({ material = -1, extensions }) => {
      const draco = extensions?.KHR_draco_mesh_compression;
      if (!draco) throw new Error('城市模型没有用 Draco 压缩');
      const texture = materials?.[material]?.pbrMetallicRoughness?.baseColorTexture;
      const { source, extensions: webp } = textures?.[texture?.index ?? -1] ?? {};
      return {
        packed: view(draco.bufferView),
        attributes: draco.attributes,
        image: webp?.EXT_texture_webp?.source ?? source ?? null,
      };
    }),
    images: images.map(
      ({ bufferView, mimeType }) =>
        new Blob([view(bufferView) as Uint8Array<ArrayBuffer>], { type: mimeType }),
    ),
    ids: ids.map((id) => id ?? ''),
    usages: ids.map((_, i) => usages[i] ?? null),
  };
}
