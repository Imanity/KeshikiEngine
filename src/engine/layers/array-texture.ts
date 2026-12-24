import {
  DataArrayTexture,
  LinearFilter,
  type PixelFormat,
  type Texture,
  type TextureDataType,
} from 'three';

type Pixels = Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>;

/** 由若干层正方形图组成的纹理，data 逐层排列 */
export function createArrayTexture(
  data: Pixels,
  size: number,
  depth: number,
  format: PixelFormat,
  type: TextureDataType,
) {
  const texture = new DataArrayTexture(data, size, size, depth);
  texture.format = format;
  texture.type = type;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** 把多张同样大小的正方形图合为一个纹理 */
export function stackTexture(
  layers: (Uint8Array | Uint16Array)[],
  size: number,
  format: PixelFormat,
  type: TextureDataType,
) {
  const { length } = layers[0];
  const Data = layers[0] instanceof Uint16Array ? Uint16Array : Uint8Array;
  const data = new Data(length * layers.length);
  layers.forEach((layer, i) => {
    data.set(layer, i * length);
  });
  return createArrayTexture(data, size, layers.length, format, type);
}

/** 换上新的纹理并释放原来的 */
export function replaceTexture<T extends Texture>(uniform: { value: T | null }, texture: T | null) {
  uniform.value?.dispose();
  uniform.value = texture;
}
