import { fromHorizontal, toHorizontal } from '../astro/horizontal.ts';
import { dot, RAD, type Vec3, wrapAngle } from '../math/vec3.ts';
import {
  fovOfExtent,
  frameView,
  ndcToDirection,
  project,
  toViewSpace,
  type ViewFrame,
} from './projection.ts';

export interface Sensor {
  /** 横放时的宽与高 */
  widthMm: number;
  heightMm: number;
  megapixels: number;
}

/** 照片的宽高比，横放时；由画幅裁切得到 */
export const ASPECT_RATIOS = { '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '1:1': 1 } as const;
export type AspectRatio = keyof typeof ASPECT_RATIOS;

export interface CameraSetup {
  sensor: Sensor;
  /** 省略时用整个画幅。裁切不改变像素的大小 */
  aspect?: AspectRatio;
  focalLengthMm: number;
  /** 竖拍 */
  portrait: boolean;
  /** 鱼眼镜头；省略时为普通镜头，即直线投影 */
  fisheye?: boolean;
}

/** 三脚架上相机的朝向，地平坐标系，弧度 */
export interface Aim {
  azimuth: number;
  altitude: number;
  /** 绕光轴的倾角，从相机后方看顺时针为正 */
  roll: number;
}

const FULL_FRAME_MM = [36, 24] as const;
/** 全画幅的对角线，用来换算等效焦距 */
const FULL_FRAME_DIAGONAL_MM = Math.hypot(...FULL_FRAME_MM);
/**
 * 鱼眼镜头多为等立体角投影 r = 2f·sin(θ/2)，见 https://hugin.sourceforge.io/docs/manual/Fisheye.html。
 * 投影参数取此值时，中心与 90° 处与之相同，其间相差不到 1.6%。
 */
const FISHEYE_K = 1 + Math.SQRT2;
/** 恒星因地球自转移动的速度，角秒每秒；天赤道处最快 */
const SIDEREAL_RATE = 15.041;
const ARCSEC_PER_RADIAN = 206_265;

export const FOCAL_LENGTH_RANGE_MM = [8, 1200] as const;
/** 正对天顶时方位无从定义 */
const HIGHEST = 89.9 * RAD;

export function limitCamera(camera: CameraSetup): CameraSetup {
  const [shortest, longest] = FOCAL_LENGTH_RANGE_MM;
  return {
    ...camera,
    focalLengthMm: Math.min(longest, Math.max(shortest, camera.focalLengthMm)),
  };
}

export const normalizeAim = ({ azimuth, altitude, roll }: Aim): Aim => ({
  azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI),
  altitude: Math.min(HIGHEST, Math.max(-HIGHEST, altitude)),
  roll: wrapAngle(roll),
});

/** 画面的宽与高，mm。宽高比与画幅不同时，裁去左右或上下多出的部分 */
export function imageSize({ sensor: { widthMm, heightMm }, aspect, portrait }: CameraSetup) {
  const ratio = aspect && ASPECT_RATIOS[aspect];
  const long = ratio ? Math.min(widthMm, heightMm * ratio) : widthMm;
  const short = ratio ? Math.min(heightMm, widthMm / ratio) : heightMm;
  return portrait ? ([short, long] as const) : ([long, short] as const);
}

/** 画面半宽、半高在投影平面上的长度；光轴附近像高为 f·θ，即平面坐标的 (1 + k) f 倍 */
const halfExtentOf = (camera: CameraSetup, k: number) =>
  imageSize(camera).map((size) => size / 2 / camera.focalLengthMm / (1 + k)) as [number, number];

/** 全画幅相机拍到同样宽的画面所用的焦距 */
export const equivalentFocalLengthMm = ({ halfExtent, k }: ViewFrame) =>
  FULL_FRAME_MM[0] / 2 / Math.max(...halfExtent) / (1 + k);

/** 鱼眼的像圈到离光轴 90° 为止 */
const isBeyondCircle = (radius: number, k: number) => k > 1 && radius >= 1 / k;

/** 水平与竖直视场，弧度。普通镜头为 2·atan(d / 2f)，鱼眼最多 180° */
export const fieldOfView = (camera: CameraSetup) =>
  (camera.fisheye
    ? halfExtentOf(camera, FISHEYE_K).map((extent) =>
        isBeyondCircle(extent, FISHEYE_K) ? Math.PI : fovOfExtent(extent, FISHEYE_K),
      )
    : imageSize(camera).map((size) => 2 * Math.atan(size / 2 / camera.focalLengthMm))) as [
    horizontal: number,
    vertical: number,
  ];

/** 相机拍到的画面。归一化坐标 ±1 即画面边缘；鱼眼的像圈可能小于画面。 */
export function cameraView(camera: CameraSetup, { azimuth, altitude, roll }: Aim): ViewFrame {
  const k = camera.fisheye ? FISHEYE_K : 0;
  const forward = fromHorizontal(azimuth, altitude);
  const fov = Math.max(...fieldOfView(camera));
  const view = frameView({ forward, fov, k, roll }, ...imageSize(camera));
  return { ...view, halfExtent: halfExtentOf(camera, k) };
}

/** 由光轴与画面右方的方向求相机的朝向 */
export function aimAlong(forward: Vec3, right: Vec3): Aim {
  const level = frameView({ forward, fov: 1, k: 0 }, 1, 1);
  const [azimuth, altitude] = toHorizontal(forward);
  return { azimuth, altitude, roll: Math.atan2(-dot(right, level.up), dot(right, level.right)) };
}

/** 画面边缘上的一点；落在鱼眼的像圈以外时，取像圈上同方向的一点 */
export function edgeDirection(x: number, y: number, view: ViewFrame): Vec3 {
  const radius = Math.hypot(x * view.halfExtent[0], y * view.halfExtent[1]);
  const scale = isBeyondCircle(radius, view.k) ? 1 / view.k / radius : 1;
  return ndcToDirection(x * scale, y * scale, view);
}

const CORNERS = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
] as const;

/** 画框在天球上的闭合轮廓，每条边取若干点，首尾不重复；鱼眼的像圈是圆，取得更密 */
export const outline = (view: ViewFrame, pointsPerEdge = view.k > 1 ? 48 : 16): Vec3[] =>
  CORNERS.flatMap(([x, y], corner) => {
    const [nextX, nextY] = CORNERS[(corner + 1) % 4];
    return Array.from({ length: pointsPerEdge }, (_, i) => {
      const t = i / pointsPerEdge;
      return edgeDirection(x + (nextX - x) * t, y + (nextY - y) * t, view);
    });
  });

/** 方向是否落在画面内 */
export function contains(view: ViewFrame, direction: Vec3) {
  const local = toViewSpace(direction, view);
  const point = project(local, view.k);
  return (
    point !== null &&
    (view.k <= 1 || local[2] >= 0) &&
    Math.abs(point[0]) <= view.halfExtent[0] &&
    Math.abs(point[1]) <= view.halfExtent[1]
  );
}

export const pixelPitchUm = ({ widthMm, heightMm, megapixels }: Sensor) =>
  Math.sqrt((widthMm * heightMm) / megapixels);

/**
 * 星点不拖线的最长快门，秒。NPF 公式的简化式 (35N + 30p) / f，由 Frédéric Michaud 为
 * 勒阿弗尔天文学会提出，见 https://petapixel.com/2017/04/07/npf-rule-formula-sharp-star-photos-every-time/。
 * 按天赤道计算；完整式还要除以 cos(赤纬)，因此天极附近可以更长。
 */
export const npfShutterS = ({ sensor, focalLengthMm }: CameraSetup, aperture: number) =>
  (35 * aperture + 30 * pixelPitchUm(sensor)) / focalLengthMm;

/** 500 法则：500 除以等效焦距，秒。不考虑像素大小，用高像素相机时偏长。 */
export const rule500ShutterS = ({ sensor, focalLengthMm }: CameraSetup) =>
  (500 * Math.hypot(sensor.widthMm, sensor.heightMm)) / FULL_FRAME_DIAGONAL_MM / focalLengthMm;

/** 曝光期间天赤道处的恒星在画面中央移动的像素数 */
export const trailPixels = ({ sensor, focalLengthMm }: CameraSetup, shutterS: number) =>
  ((SIDEREAL_RATE * shutterS) / ARCSEC_PER_RADIAN) *
  ((focalLengthMm * 1000) / pixelPitchUm(sensor));
