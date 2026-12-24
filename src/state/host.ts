import type { Meteor } from '../core/meteors/simulate.ts';
import type { Aim, CameraSetup } from '../core/optics/camera.ts';
import type { MeteorAlignment } from './scene.ts';

/** 界面与画框共用的暖色，RGB 分量 */
export const ACCENT = '255 217 160';

/** 同一台相机的若干张照片，按拍摄顺序。天空中画成画框，取景器中显示选中的一张 */
export interface ShotList {
  /** 换成另一组时，取景器中的画面平滑过渡 */
  group: string;
  camera: CameraSetup;
  aims: Aim[];
  /** 正在查看的一张 */
  selected: number;
  /** 各张的颜色，RGB 分量 */
  colors: string[];
  /** 画框中央的编号 */
  labels: string[];
  /** 各张接连拍完，值得画出云台的路线 */
  route: boolean;
  /** 可以拖动；由求解得出的指向不能单独调整 */
  movable: boolean;
}

/** 叠在一起的多颗流星 */
export interface MeteorStack {
  /** 按时间排列 */
  meteors: Meteor[];
  /** 只显示这段时间内的，UTC 毫秒 */
  since: number;
  until: number;
  alignment: MeteorAlignment;
  /** 在天空中勾出的几颗及其颜色；没有在规划流星雨时为 null */
  traced: { meteor: Meteor; color: string }[] | null;
}

/** 拍什么由应用决定：引擎从这里得知，并交回用户在天空中的操作。内容变化时须一并更新场景 */
export interface Host {
  /** 只在显示画框时取用 */
  shots(): ShotList;
  selectShot(index: number): void;
  changeAim(change: Partial<Aim>): void;
  changeCamera(change: Partial<CameraSetup>): void;
  /** 只在打开流星图层时取用 */
  meteors(): MeteorStack | null;
}
