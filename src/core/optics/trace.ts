/** 眼睛看到的，或曝光期间在画面上留下的一滴雨、一片雪；长度都按它所在的距离折算，mm */
export interface Falling {
  /** 直径；雪片取挡住同样多光的圆 */
  sizeMm: number;
  /** 曝光期间横越视线的路程 */
  pathMm: number;
}

/** 淡到这一程度便看不出来，不画 */
export const FAINTEST_TRACE = 0.004;

/**
 * 失焦的一点散开成多大的圆，mm。拍风景对焦在超焦距处：恰好使无穷远处不超过一个像素，近处也尽量清楚。
 * 对焦在 s、口径为 A 时，距离 d 处的一点散开成 A|1 − d/s|；A/s 即一个像素的角度，
 * 因此比一个像素在该处的大小 pixelMm 多出 A − pixelMm，更远处则不到一个像素。
 */
export const blurOf = (lensMm: number, pixelMm: number) => Math.max(0, lensMm - pixelMm);

/**
 * 痕迹的宽度与浓淡。浓淡指遮住背景的比例，以挡住的光不变求得：运动拖长、失焦散开，
 * 或小于一个像素时，都摊薄到更大的面积上。清晰时即 Garg & Nayar 2005 的式 3 与式 4，失焦时即式 6。
 * 与 shaders/fall.glsl 一致，由 falls.gl.test.ts 校验。
 */
export function traceOf({ sizeMm, pathMm }: Falling, lensMm: number, pixelMm: number) {
  const widthMm = Math.hypot(sizeMm, blurOf(lensMm, pixelMm), pixelMm);
  const disc = (diameterMm: number) => (Math.PI / 4) * diameterMm ** 2;
  return { widthMm, opacity: disc(sizeMm) / (disc(widthMm) + widthMm * pathMm) };
}
