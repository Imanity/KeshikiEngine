import { expect, it } from 'vitest';
import { parseModelTile } from './model-tile.ts';

const encode = (text: string) => new TextEncoder().encode(text);

function join(...parts: Uint8Array[]) {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  parts.reduce((at, part) => {
    whole.set(part, at);
    return at + part.length;
  }, 0);
  return whole;
}

/** 每段补足到四字节 */
const pad = (bytes: Uint8Array) => join(bytes, new Uint8Array(-bytes.length & 3).fill(32));
const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);

const DRACO = { bufferView: 0, attributes: { POSITION: 3, TEXCOORD_0: 5 } };
const PHOTO = Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8);

/** 一个三角形网格与一张贴图；extra 补充 glTF 的内容 */
function glb(extra: object, ...views: Uint8Array[]) {
  const parts = [Uint8Array.of(9, 9, 9, 9), PHOTO, ...views.map(pad)];
  let byteOffset = 0;
  const bufferViews = parts.map(({ length: byteLength }) => {
    const view = { byteOffset, byteLength };
    byteOffset += byteLength;
    return view;
  });
  const gltf = {
    bufferViews,
    images: [{ bufferView: 1, mimeType: 'image/webp' }],
    textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }, {}],
    meshes: [
      {
        primitives: [0, 1].map((material) => ({
          material,
          extensions: { KHR_draco_mesh_compression: DRACO },
        })),
      },
    ],
    ...extra,
  };
  const json = pad(encode(JSON.stringify(gltf)));
  const body = join(...parts);
  const length = 28 + json.length + body.length;
  const JSON_CHUNK = 0x4e4f534a;
  const BINARY_CHUNK = 0x004e4942;
  return join(
    encode('glTF'),
    words(2, length, json.length, JSON_CHUNK),
    json,
    words(body.length, BINARY_CHUNK),
    body,
  );
}

const bufferOf = (bytes: Uint8Array) => bytes.slice().buffer as ArrayBuffer;

it('读出 1.0 版的瓦片：b3dm 中的属性表与 glb', async () => {
  const feature = pad(encode('{"BATCH_LENGTH":2}'));
  const table = pad(encode('{"gml_id":["a","b"],"bldg:usage":["業務施設",null]}'));
  const content = glb({
    nodes: [{ mesh: 0 }],
    extensions: { CESIUM_RTC: { center: [10, 20, 30] } },
  });
  const header = words(1, 0, feature.length, 0, table.length, 0);
  const tile = parseModelTile(bufferOf(join(encode('b3dm'), header, feature, table, content)));
  expect(tile).toMatchObject({ center: [10, 20, 30], ids: ['a', 'b'], usages: ['業務施設', null] });
  expect(tile.meshes.map(({ image }) => image)).toEqual([0, null]);
  expect([...tile.meshes[0].packed]).toEqual([9, 9, 9, 9]);
  expect(tile.meshes[0].attributes).toEqual(DRACO.attributes);
  expect(tile.images[0].type).toBe('image/webp');
  expect([...new Uint8Array(await tile.images[0].arrayBuffer())]).toEqual([...PHOTO]);
});

it('读出 1.1 版的瓦片：属性按列存放，平移以 y 轴朝上', () => {
  const column = (values: number) => ({ values, stringOffsets: values + 1 });
  const properties = { gml_id: column(2), 'bldg:usage': column(4) };
  const content = glb(
    {
      nodes: [{ mesh: 0, translation: [1, 2, 3] }],
      extensions: { EXT_structural_metadata: { propertyTables: [{ count: 2, properties }] } },
    },
    encode('塔楼b'),
    words(0, 6, 7),
    encode('住宅'),
    words(0, 6, 6),
  );
  const tile = parseModelTile(bufferOf(content));
  expect(tile.center).toEqual([1, -3, 2]);
  expect(tile.ids).toEqual(['塔楼', 'b']);
  expect(tile.usages[0]).toBe('住宅');
});

it('认不出的内容报错，不当作空的', () => {
  expect(() => parseModelTile(bufferOf(encode('<html>not found</html>')))).toThrow('无法识别');
  expect(() => parseModelTile(bufferOf(glb({ nodes: [{ mesh: 0 }] })))).toThrow('编号');
});
