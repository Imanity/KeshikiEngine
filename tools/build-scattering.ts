/**
 * 逐次求解大气多次散射，生成 src/core/photometry/ 中的 multiple-scattering.json（标准大气）
 * 与 dust-scattering.json（另加沙尘时改变多少）。
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { Vec3 } from '../src/core/math/vec3.ts';
import { mixParticles } from '../src/core/photometry/atmosphere.ts';
import {
  EARTH,
  type LightPath,
  scatterAlong,
  TOP,
  uToSource,
} from '../src/core/photometry/light-path.ts';
import { aerosolPhase } from '../src/core/photometry/phase.ts';
import { buildTable, type Table } from '../src/core/photometry/table.ts';

const [SOURCES, ALTITUDES] = [64, 24];
/** 沙尘在海平面以上的光学厚度；其间线性插值，误差约 1%–2% */
const DUST_DEPTHS = [0.5, 1, 2, 4];
/** 各次散射逐次减弱，这么多次之后的贡献可以忽略：标准大气中，沙尘中 */
const ORDERS = { standard: 8, dusty: 12 };
const [UPWARD, DOWNWARD, AZIMUTHS, STEPS] = [12, 6, 10, 40];
/** 对数的下限，避免完全无光处出现负无穷 */
const FLOOR = -60;

/** 沙尘散射后大致向前的光当作没有散射，它的第一次散射也不例外 */
function particlesWith(dustDepth: number) {
  const particles = mixParticles(1, dustDepth);
  return { ...particles, scattering: particles.diffusing };
}

/** 某处来自四面八方的平均散射亮度，即下一次散射的源。方向向地平线加密，那里最亮。 */
function averageLight(
  altitude: number,
  sinSource: number,
  previous: Table | null,
  particles: LightPath['particles'],
) {
  const horizon = -Math.acos(EARTH / (EARTH + altitude));
  const cosSource = Math.sqrt(1 - sinSource * sinSource);
  const total: Vec3 = [0, 0, 0];
  const halves = [
    { count: UPWARD, limit: Math.PI / 2 },
    { count: DOWNWARD, limit: -Math.PI / 2 },
  ];
  for (const { count, limit } of halves)
    for (let i = 0; i < count; i++) {
      const elevation = (t: number) => horizon + (limit - horizon) * t * t;
      const band = Math.abs(Math.sin(elevation((i + 1) / count)) - Math.sin(elevation(i / count)));
      const [sinView, cosView] = [
        Math.sin(elevation((i + 0.5) / count)),
        Math.cos(elevation((i + 0.5) / count)),
      ];
      for (let j = 0; j < AZIMUTHS; j++) {
        const azimuth = ((j + 0.5) / AZIMUTHS) * Math.PI;
        const cosAngle = sinView * sinSource + cosView * cosSource * Math.cos(azimuth);
        const path: LightPath = { altitude, sinView, sinSource, cosAngle, particles };
        const { smooth, aerosol } = scatterAlong(path, previous, STEPS, !previous);
        for (let c = 0; c < 3; c++)
          total[c] += ((smooth[c] + aerosol[c] * aerosolPhase(cosAngle)) * band) / (2 * AZIMUTHS);
      }
    }
  return total;
}

const toLog = (value: number) => Math.max(FLOOR, Math.log(value));

/** 各次散射之和的对数，三个通道依次排列 */
function solve(dustDepth: number) {
  const particles = particlesWith(dustDepth);
  const sum = new Float32Array(SOURCES * ALTITUDES * 4);
  let previous: Table | null = null;
  for (let order = 1; order <= (dustDepth ? ORDERS.dusty : ORDERS.standard); order++) {
    const source = previous;
    const next = buildTable(
      SOURCES,
      ALTITUDES,
      (u, v) => averageLight(TOP * v * v, uToSource(u), source, particles).map(toLog) as Vec3,
    );
    next.data.forEach((value, i) => {
      sum[i] += Math.exp(value);
    });
    previous = next;
  }
  return Array.from(sum, (value) => Number(toLog(value).toFixed(3))).filter((_, i) => i % 4 < 3);
}

/** 各档沙尘互不相干，分在几个线程中计算 */
const solveApart = (dustDepth: number) =>
  new Promise<number[]>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: dustDepth });
    worker.once('message', resolve);
    worker.once('error', reject);
  });

const save = (name: string, content: object) =>
  writeFile(
    join(import.meta.dirname, '../src/core/photometry', name),
    `${JSON.stringify(content)}\n`,
  );

if (isMainThread) {
  const [standard, ...dusty] = await Promise.all([0, ...DUST_DEPTHS].map(solveApart));
  await save('multiple-scattering.json', { width: SOURCES, height: ALTITUDES, rgb: standard });
  const change = dusty.map((rgb) => rgb.map((value, i) => Math.round(100 * (value - standard[i]))));
  await save('dust-scattering.json', { depths: DUST_DEPTHS, change });
  console.log(`多次散射表 ${SOURCES}×${ALTITUDES}，沙尘 ${DUST_DEPTHS.length} 档`);
} else parentPort?.postMessage(solve(workerData as number));
