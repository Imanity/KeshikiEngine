/** 眼睛看到的，或曝光期间在画面上留下的一滴雨、一片雪；长度都按它所在的距离折算，mm */
export interface Falling {
  sizeMm: number;
  /** 挡住背景的比例：雨滴完全挡住，雪片有空隙 */
  solidity: number;
  /** 曝光期间横越视线的路程 */
  pathMm: number;
}

/** 淡到这一程度便看不出来，不画 */
export const FAINTEST_TRACE = 0.004;

/**
 * 痕迹的宽度与浓淡。浓淡指遮住背景的比例，以挡住的光不变求得：运动拖长、失焦散开，
 * 或小于一个像素时，都摊薄到更大的面积上。清晰时即 Garg & Nayar 2005 的式 3 与式 4，失焦时即式 6。
 * 对焦在无穷远时，近处的一点散开成与镜头口径一样大的圆，与远近无关。
 * 与 shaders/fall.glsl 一致，由 falls.gl.test.ts 校验。
 */
export function traceOf({ sizeMm, solidity, pathMm }: Falling, lensMm: number, pixelMm: number) {
  const widthMm = Math.hypot(sizeMm, lensMm, pixelMm);
  const disc = (diameterMm: number) => (Math.PI / 4) * diameterMm ** 2;
  return { widthMm, opacity: (solidity * disc(sizeMm)) / (disc(widthMm) + widthMm * pathMm) };
}
