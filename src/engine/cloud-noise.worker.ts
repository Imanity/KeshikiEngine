import { createCloudNoise } from '../core/weather/cloud-noise.ts';

// 约需半秒，因此不在主线程计算
const pixels = createCloudNoise();
self.postMessage(pixels, { transfer: [pixels.buffer] });
