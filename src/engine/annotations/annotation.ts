import type { SkyObject } from '../../core/astro/sky-object.ts';
import { RAD } from '../../core/math/vec3.ts';
import type { FrameState } from '../frame.ts';
import type { Point, SkyProjector } from './sky-projector.ts';

export interface TextStyle {
  size: number;
  color: string;
  weight?: number;
  /** 字距，像素 */
  spacing?: number;
}

/** 一条文字标注 */
export interface Annotation {
  /** 在相邻帧中保持不变 */
  id: string;
  text: string;
  at: Point;
  /** 文字与标注点的距离，像素；null 表示以该点为中心 */
  gap: number | null;
  /** 只放在这一侧，整个让开经过标注点的线；画面上的单位向量 */
  side?: Point;
  /** 越小越优先；恒星以星等为准，其他类别与之比较 */
  priority: number;
  style: TextStyle;
  /** 标注点处的符号，只在文字放得下时绘制 */
  mark?(context: CanvasRenderingContext2D, at: Point): void;
  /** 点击文字时选中的天体 */
  object?: SkyObject;
}

export type AnnotationSource = (sky: SkyProjector, frame: FrameState) => Annotation[];

/** 100° 视场、1600 像素宽的画面 */
const REFERENCE_PIXEL_ANGLE = 0.0668 * RAD;

/** 肉眼极限亮于此值后，天空每亮 1 等，标注也相应减少 1 等；白天因此不会标出看不见的星 */
const DARK_ENOUGH = 5;

/**
 * 放大时标注更暗的天体，使画面上的数量大致不变。
 * 全天亮于 m 等的恒星数约正比于 10^(0.5m)，因此视场边长减半可多标 1.2 等。
 */
export const limitingMagnitude = (
  atReference: number,
  { pixelAngle, nakedEyeLimit }: SkyProjector,
) =>
  atReference +
  4 * Math.log10(REFERENCE_PIXEL_ANGLE / pixelAngle) -
  Math.max(0, DARK_ENOUGH - nakedEyeLimit);
