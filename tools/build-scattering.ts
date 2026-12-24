/** 逐次求解大气多次散射，生成 src/core/photometry/multiple-scattering.json。 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Vec3 } from '../src/core/math/vec3.ts';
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
/** 各次散射逐次减弱，8 次之后的贡献可以忽略 */
const ORDERS = 8;
const [UPWARD, DOWNWARD, AZIMUTHS, STEPS] = [12, 6, 10, 40];
/** 对数的下限，避免完全无光处出现负无穷 */
const FLOOR = -60;

/** 某处来自四面八方的平均散射亮度，即下一次散射的源。方向向地平线加密，那里最亮。 */
function averageLight(altitude: number, sinSource: number, previous: Table | null) {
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
        const path: LightPath = { altitude, sinView, sinSource, cosAngle };
        const { smooth, aerosol } = scatterAlong(path, previous, STEPS, !previous);
        for (let c = 0; c < 3; c++)
          total[c] += ((smooth[c] + aerosol[c] * aerosolPhase(cosAngle)) * band) / (2 * AZIMUTHS);
      }
    }
  return total;
}

const toLog = (value: number) => Math.max(FLOOR, Math.log(value));

const sum = new Float32Array(SOURCES * ALTITUDES * 4);
let previous: Table | null = null;
for (let order = 1; order <= ORDERS; order++) {
  const source = previous;
  const next = buildTable(
    SOURCES,
    ALTITUDES,
    (u, v) => averageLight(TOP * v * v, uToSource(u), source).map(toLog) as Vec3,
  );
  next.data.forEach((value, i) => {
    sum[i] += Math.exp(value);
  });
  previous = next;
}
const rgb = Array.from(sum, (value) => Number(toLog(value).toFixed(3))).filter((_, i) => i % 4 < 3);
const target = '../src/core/photometry/multiple-scattering.json';
await writeFile(
  join(import.meta.dirname, target),
  `${JSON.stringify({ width: SOURCES, height: ALTITUDES, rgb })}\n`,
);
console.log(`多次散射表 ${SOURCES}×${ALTITUDES}`);
