import { toHorizontal } from '../../core/astro/horizontal.ts';
import { applyRefraction } from '../../core/astro/refraction.ts';
import { obstacleAt } from '../../core/buildings/obstacles.ts';
import { rotate } from '../../core/math/mat3.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import { ndcToDirection, project, toViewSpace } from '../../core/optics/projection.ts';
import { illuminanceToMagnitude } from '../../core/photometry/units.ts';
import { thresholdIlluminance } from '../../core/photometry/vision.ts';
import type { FrameState } from '../frame.ts';

export type Point = [x: number, y: number];

export interface SkyPoint {
  /** 地平坐标系中的视方向 */
  apparent: Vec3;
  /** 被地景或建筑遮挡；不显示地景时总为 false */
  hidden: boolean;
}

/** 天空方向 → 画布上的位置，单位为 CSS 像素；并给出判断天体能否看见的条件。 */
export class SkyProjector {
  width = 0;
  height = 0;
  /** 画面中心每 CSS 像素对应的角度 */
  pixelAngle = 1;
  /** 此刻天空的亮度下，肉眼可见的最暗星等 */
  nakedEyeLimit = 6;
  /** 天空未转动时，平移与缩放不必重算视方向 */
  private readonly points = new Map<Vec3, SkyPoint>();
  private frame: FrameState | null = null;

  update(frame: FrameState) {
    const last = this.frame;
    if (
      last?.celestial !== frame.celestial ||
      last.skyline !== frame.skyline ||
      last.buildings !== frame.buildings ||
      last.layers.ground !== frame.layers.ground
    )
      this.points.clear();
    this.frame = frame;
    this.width = frame.width / frame.pixelRatio;
    this.height = frame.height / frame.pixelRatio;
    this.pixelAngle = frame.view.pixelAngle * frame.pixelRatio;
    const skyLuminance = frame.lighting.skylight[1] / Math.PI;
    this.nakedEyeLimit = illuminanceToMagnitude(thresholdIlluminance(skyLuminance));
  }

  /** J2000 方向此刻的位置。以数组本身为键，因此应传入长期存在的向量。 */
  locate(direction: Vec3): SkyPoint {
    let point = this.points.get(direction);
    if (!point) {
      point = this.look(direction);
      this.points.set(direction, point);
    }
    return point;
  }

  /** 同上，但不保存结果，用于每帧变化的方向 */
  look(direction: Vec3): SkyPoint {
    const { celestial, airDensity } = this.current;
    const apparent = applyRefraction(rotate(celestial, direction), airDensity);
    return { apparent, hidden: this.isHidden(apparent) };
  }

  isHidden(apparent: Vec3) {
    return this.obstacle(apparent) !== null;
  }

  /** 挡住这个方向的山或建筑；没有遮挡时为 null */
  obstacle(apparent: Vec3) {
    const { layers, skyline, buildings } = this.current;
    if (!layers.ground) return null;
    const [azimuth, altitude] = toHorizontal(apparent);
    const obstacle = obstacleAt(skyline, buildings, azimuth);
    return altitude < obstacle.altitude ? obstacle : null;
  }

  /** 画面外的点也给出坐标；只有正后方的点无法投影 */
  toScreen(apparent: Vec3): Point | null {
    const { view } = this.current;
    const plane = project(toViewSpace(apparent, view), view.k);
    return (
      plane && [
        ((plane[0] / view.halfExtent[0] + 1) / 2) * this.width,
        ((1 - plane[1] / view.halfExtent[1]) / 2) * this.height,
      ]
    );
  }

  /** 画面上的位置 → 视方向 */
  toDirection([x, y]: Point): Vec3 {
    return ndcToDirection((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, this.current.view);
  }

  /** 视方向在画面上的位置；在画面外时为 null */
  place(apparent: Vec3): Point | null {
    const point = this.toScreen(apparent);
    return point && this.contains(point) ? point : null;
  }

  contains([x, y]: Point, margin = 0) {
    return x >= -margin && y >= -margin && x <= this.width + margin && y <= this.height + margin;
  }

  private get current() {
    if (!this.frame) throw new Error('尚未更新画面');
    return this.frame;
  }
}
