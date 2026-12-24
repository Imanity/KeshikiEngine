import type { Vec3 } from '../math/vec3.ts';

/**
 * 普通相机的红外截止滤镜会挡掉大部分 Hα；改机换掉了它；
 * 窄带合成则另用 7 nm 的 Hα 滤镜拍摄，代替改机照片的红通道，并使天空背景与原来同亮。
 */
export type CameraBody = 'stock' | 'modified' | 'narrowband';

/**
 * 1 瑞利的 Hα 等效的亮度，线性 RGB，cd/m²。
 * 由 tools/calibrate-h-alpha.ts 按 28 台相机的实测响应计算，机型间的差别可达一倍，见 docs/rendering.md。
 */
export const H_ALPHA_RESPONSE: Record<CameraBody | 'eye', Vec3> = {
  stock: [7.3e-8, 2e-9, 1e-9],
  modified: [1.78e-7, 7e-9, 1e-9],
  narrowband: [3.04e-6, 7e-9, 1e-9],
  eye: [5.9e-8, 0, 0],
};
