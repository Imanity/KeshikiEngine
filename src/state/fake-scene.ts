import { createStore } from 'zustand/vanilla';
import { RAD } from '../core/math/vec3.ts';
import { initialScene } from './scene.ts';
import { singleCamera } from './single-camera.ts';

const PLACE = { name: '测试', latitude: 30.9879 * RAD, longitude: 102.8512 * RAD };

/** 测试所用的场景与相机，默认朝南 */
export function fakeScene() {
  const scene = createStore(() => initialScene(PLACE));
  const sensor = { widthMm: 36, heightMm: 24, megapixels: 24 };
  const aim = { azimuth: 180 * RAD, altitude: 14 * RAD, roll: 0 };
  return { scene, host: singleCamera(scene, { sensor, focalLengthMm: 24, portrait: false }, aim) };
}
