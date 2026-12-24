/** 最小的用法：一处机位、一台相机。例：?lat=35.65443&lon=139.74939&t=2026-12-24T04:00Z&az=317&alt=16&f=24&h=2&refraction=0&show=sunPath,moonPath&lang=ja */
import { createStore } from 'zustand/vanilla';
import type { Language } from '../src/core/astro/language.ts';
import { RAD } from '../src/core/math/vec3.ts';
import { STANDING } from '../src/core/terrain/skyline.ts';
import { SkyEngine } from '../src/engine/sky-engine.ts';
import { runScene } from '../src/state/run-scene.ts';
import { initialScene } from '../src/state/scene.ts';
import { singleCamera } from '../src/state/single-camera.ts';

const parameters = new URLSearchParams(location.search);
const number = (key: string, fallback: number) => Number(parameters.get(key) ?? fallback);

const initial = initialScene({
  name: '演示',
  latitude: number('lat', 30.9879) * RAD,
  longitude: number('lon', 102.8512) * RAD,
});
/** 默认关闭而要打开的图层 */
const shown = (parameters.get('show') ?? '').split(',').map((id) => [id, true]);

const scene = createStore(() => ({
  ...initial,
  layers: { ...initial.layers, ...Object.fromEntries(shown) },
  language: (parameters.get('lang') ?? 'zh') as Language,
  outlook: {
    eyeHeightM: number('h', STANDING.eyeHeightM),
    refraction: parameters.get('refraction') !== '0',
  },
  timeMs: Date.parse(parameters.get('t') ?? '') || Date.now(),
  framing: true,
  viewfinder: true,
}));
const camera = {
  sensor: { widthMm: 36, heightMm: 24, megapixels: 24 },
  focalLengthMm: number('f', 24),
  portrait: false,
};
const aim = { azimuth: number('az', 180) * RAD, altitude: number('alt', 14) * RAD, roll: 0 };

const container = document.querySelector<HTMLElement>('#view');
if (!container) throw new Error('缺少 #view');
runScene(scene);
new SkyEngine(container, scene, singleCamera(scene, camera, aim), () => location.reload());
