/** 从 JPL Horizons 获取站心视地平坐标，作为星历测试的基准。 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchCached } from './fetch-cached.ts';

const TARGETS = {
  Sun: '10',
  Moon: '301',
  Mercury: '199',
  Venus: '299',
  Mars: '499',
  Jupiter: '599',
  Saturn: '699',
  Uranus: '799',
  Neptune: '899',
};
/** 北纬中纬度高原、南半球、北极圈内、赤道附近 */
const SITES = [
  { name: '理塘', longitudeDeg: 100.27, latitudeDeg: 29.99, elevationM: 3950 },
  { name: '悉尼', longitudeDeg: 151.21, latitudeDeg: -33.87, elevationM: 20 },
  { name: '朗伊尔城', longitudeDeg: 15.63, latitudeDeg: 78.22, elevationM: 10 },
  { name: '基多', longitudeDeg: -78.5, latitudeDeg: -0.2, elevationM: 2850 },
];
const TIMES = [
  '2026-12-23T13:00:00Z',
  '2027-06-21T04:30:00Z',
  '2028-03-01T20:15:00Z',
  '2030-09-10T09:45:00Z',
];

const julianDate = (iso: string) => Date.parse(iso) / 86_400_000 + 2_440_587.5;

async function query(command: string, site: (typeof SITES)[number]) {
  const parameters = {
    format: 'text',
    COMMAND: `'${command}'`,
    OBJ_DATA: "'NO'",
    EPHEM_TYPE: "'OBSERVER'",
    CENTER: "'coord@399'",
    COORD_TYPE: "'GEODETIC'",
    SITE_COORD: `'${site.longitudeDeg},${site.latitudeDeg},${site.elevationM / 1000}'`,
    TLIST: TIMES.map((time) => `'${julianDate(time)}'`).join(' '),
    QUANTITIES: "'4'",
    APPARENT: "'AIRLESS'",
    ANG_FORMAT: "'DEG'",
    EXTRA_PREC: "'YES'",
    CSV_FORMAT: "'YES'",
  };
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${new URLSearchParams(parameters)}`;
  const response = await fetchCached(url, `horizons/${command}_${site.latitudeDeg}.txt`);
  const table = response?.toString('utf8').match(/\$\$SOE\s([\s\S]*?)\$\$EOE/)?.[1];
  if (!table) throw new Error(`Horizons 未返回星历：${response}`);
  return table
    .trim()
    .split('\n')
    .map((line) => {
      const [azimuthDeg, altitudeDeg] = line.split(',').slice(3, 5).map(Number);
      return { azimuthDeg, altitudeDeg };
    });
}

const cases: object[] = [];
// Horizons 要求逐个请求
for (const site of SITES)
  for (const [body, command] of Object.entries(TARGETS)) {
    const rows = await query(command, site);
    rows.forEach((row, i) => {
      cases.push({ body, site: site.name, time: TIMES[i], ...row });
    });
  }

const fixture = { source: 'JPL Horizons，站心视位置，无大气', sites: SITES, cases };
await writeFile(
  join(import.meta.dirname, '../src/core/astro/horizons.fixture.json'),
  `${JSON.stringify(fixture, null, 1)}\n`,
);
console.log(`${cases.length} 组对照数据`);
