import { loadAsset } from './assets.ts';

/** 载入随应用发布的贴图，保留原始数值，不做色彩转换。 */
export const loadImage = async (name: string): Promise<ImageBitmap> =>
  createImageBitmap(await loadAsset(name), { colorSpaceConversion: 'none' });
