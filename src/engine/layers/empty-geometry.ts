import { BufferGeometry, Float32BufferAttribute } from 'three';

/**
 * 数据到来之前的空形状。three 按形状有无 position、normal 等属性区分着色器程序，
 * 因此须写明日后会有的属性，预先编译好的程序才用得上。
 */
export function emptyGeometry(...attributes: ('position' | 'normal' | 'uv')[]) {
  const geometry = new BufferGeometry();
  for (const name of attributes) geometry.setAttribute(name, new Float32BufferAttribute([], 3));
  return geometry;
}
