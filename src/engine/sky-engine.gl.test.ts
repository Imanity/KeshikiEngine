import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NOISE_SIZE } from '../core/weather/cloud-noise.ts';
import type { Weather } from '../core/weather/forecast.ts';
import { fakeScene } from '../state/fake-scene.ts';
import { SkyEngine } from './sky-engine.ts';

const TIME_MS = Date.UTC(2026, 11, 24, 5);
const HOUR_MS = 3_600_000;
const OVERCAST: Weather = {
  groundM: 0,
  cover: [1, 1, 0],
  lowCloud: null,
  drift: [
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  wind: [0, 0],
  humidity: null,
  visibilityM: 5000,
  rainMmH: 0,
  snowCmH: 1.5,
  aerosolDepth: null,
  dustShare: 0,
};
const FORECAST = {
  startMs: TIME_MS - HOUR_MS,
  hours: Array.from({ length: 4 }, () => OVERCAST),
  loadedAtMs: TIME_MS,
  thunder: [],
  ground: null,
};

/** 由测试决定何时答复的 Worker */
class HeldWorker {
  static cloudNoise: HeldWorker | null = null;
  onmessage: ((event: { data: Uint8Array }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  constructor(url: URL) {
    if (url.href.includes('cloud-noise')) HeldWorker.cloudNoise = this;
  }
  postMessage() {}
  terminate() {}
}

const container = document.createElement('div');
container.style.cssText = 'position:fixed;inset:0;width:96px;height:64px';
let engine: SkyEngine;
let scene: ReturnType<typeof fakeScene>['scene'];

beforeEach(() => {
  HeldWorker.cloudNoise = null;
  vi.stubGlobal('Worker', HeldWorker);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('测试中没有网络')));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  document.body.append(container);
  const fake = fakeScene();
  scene = fake.scene;
  scene.setState({ timeMs: TIME_MS });
  engine = new SkyEngine(container, scene, fake.host, () => {});
});

afterEach(() => {
  engine.dispose();
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 重画一次，返回画面顶部天空的平均亮度，0–255 */
async function skyLevel() {
  scene.setState({});
  // 引擎的重绘已排在前面，趁画布还没有被清空时读取
  await new Promise(requestAnimationFrame);
  const [width, height] = [24, 4];
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) throw new Error('无法读取画面');
  const [canvas] = container.querySelectorAll('canvas');
  context.drawImage(canvas, 0, 0, canvas.width, canvas.height / 4, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return data.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : value), 0) / (3 * width * height);
}

const showWeather = () =>
  scene.setState(({ layers }) => ({
    layers: { ...layers, weather: true },
    forecast: { status: 'ready', items: FORECAST },
  }));

/** 打开天气，其间云的形状一直没有生成 */
async function openWeather() {
  // 天空的着色器编好之前近乎全黑
  await vi.waitFor(async () => expect(await skyLevel()).toBeGreaterThan(50), { timeout: 20_000 });
  const clear = await skyLevel();
  showWeather();
  for (let i = 0; i < 10; i++) expect(await skyLevel()).toBeCloseTo(clear, 0);
  return clear;
}

const cloudsShown = (clear: number) =>
  vi.waitFor(async () => expect(Math.abs((await skyLevel()) - clear)).toBeGreaterThan(3), {
    timeout: 20_000,
  });

it('云的形状生成之前保持原来的画面，不会先按阴天曝光而发白', async () => {
  const clear = await openWeather();
  const data = new Uint8Array(4 * NOISE_SIZE ** 2).fill(128);
  HeldWorker.cloudNoise?.onmessage?.({ data });
  await cloudsShown(clear);
  expect(await skyLevel()).toBeLessThan(230);
});

it('云的形状不能生成时，画成均匀的一层', async () => {
  const clear = await openWeather();
  HeldWorker.cloudNoise?.onerror?.({ message: '测试' });
  await cloudsShown(clear);
  expect(await skyLevel()).toBeLessThan(230);
});
