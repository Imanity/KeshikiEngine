import { type CameraSetup, pixelPitchUm } from '../optics/camera.ts';
import type { CameraSettings } from '../photometry/exposure.ts';
import { illuminanceToMagnitude } from '../photometry/units.ts';

/** 1 lm·s 的光在 555 nm 处的光子数 */
const PHOTONS = 4.09e15;
/** 镜头透过率乘以传感器的量子效率，典型值 */
const EFFICIENCY = 0.45;
/** 高感光度下的读出噪声，电子数；近年的相机为 2–4 */
const READ_NOISE = 3;
/** 流星在像面上的宽度，像素 */
const TRAIL_WIDTH = 2.5;
/**
 * 肉眼检视照片时，流星每像素的信噪比须达到此值才认得出来。
 * 由 Alan Dyer 2017 年双子座流星雨的四组实拍张数标定，见 docs/meteors.md。
 */
const VISIBLE_SNR = 4;

/**
 * 照片能记录的最暗流星，星等。流星一闪而过，每个像素受光极短，之后只剩天光继续累积，
 * 因此快门越长越不利；ISO 不改变进光量，不影响结果。
 * sky 为天空亮度（cd/m²），angularSpeed 为角速度（弧度每秒）。
 */
export function cameraLimit(
  { sensor, focalLengthMm }: CameraSetup,
  { aperture, shutterS }: CameraSettings,
  sky: number,
  angularSpeed: number,
) {
  const pixel = pixelPitchUm(sensor) / 1000 / focalLengthMm;
  const electronsPerLux =
    PHOTONS * EFFICIENCY * (Math.PI / 4) * (focalLengthMm / 1000 / aperture) ** 2;
  const skyElectrons = electronsPerLux * sky * pixel ** 2 * shutterS;
  const noise = Math.sqrt(skyElectrons + READ_NOISE ** 2);
  const dwellS = pixel / angularSpeed;
  return illuminanceToMagnitude((VISIBLE_SNR * noise * TRAIL_WIDTH) / (electronsPerLux * dwellS));
}
