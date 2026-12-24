import { WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { curvatureRadii, groundTrack } from '../core/terrain/geodesy.ts';
import { encodeLevel, LEVEL_SIZE, LEVELS, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import { metersPerPixel, toMercator, toPixel, worldSize } from '../core/terrain/mercator.ts';
import { apparentAltitude, computeSkyline, type Outlook } from '../core/terrain/skyline.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import {
  createTerrainUniforms,
  disposeTerrain,
  setLevels,
  setOutlook,
  setSkyline,
  TERRAIN_DEFINES,
} from './layers/terrain-uniforms.ts';
import terrain from './shaders/terrain.glsl?raw';

const SIZE = 16;
const GROUND_M = 1_000;
const RIDGE = { distanceM: 8_000, riseM: 1_500, halfWidthM: 3_000 };

/** 四周 1000 m 的平原，正东 8 km 处有一道南北走向、高 1500 m 的山脊 */
const elevationAt = (eastM: number) =>
  1_000 + Math.max(0, 1 - Math.abs(eastM - RIDGE.distanceM) / RIDGE.halfWidthM) * RIDGE.riseM;

interface Site extends Outlook {
  latitude: number;
  longitude: number;
}

function survey(site: Site) {
  /** 沿纬线向东，每弧度经度的距离 */
  const eastward = curvatureRadii(site.latitude).primeVertical * Math.cos(site.latitude);
  const home = toMercator(site.latitude, site.longitude)[0];
  const sample = (x: number) => elevationAt((x - home) * 2 * Math.PI * eastward);
  const levels = Array.from({ length: LEVELS }, (_, i) => {
    const zoom = NEAREST_ZOOM - i;
    const spacingM = metersPerPixel(site.latitude, zoom);
    const [left, top] = toPixel(site.latitude, site.longitude, zoom).map(
      (p) => Math.round(p) - LEVEL_SIZE / 2,
    );
    const row = Float32Array.from({ length: LEVEL_SIZE }, (_, column) =>
      sample((left + column + 0.5) / worldSize(zoom)),
    );
    const elevations = new Float32Array(LEVEL_SIZE ** 2);
    for (let r = 0; r < LEVEL_SIZE; r++) elevations.set(row, r * LEVEL_SIZE);
    return encodeLevel({ zoom, left, top, size: LEVEL_SIZE, spacingM, elevations }, GROUND_M);
  });
  const range = { fromM: 100, toM: 400_000, spacingM: 40, sample };
  const near = { ...range, toM: 30_000 };
  const far = { ...range, fromM: 30_000, spacingM: 1_000 };
  const skyline = computeSkyline({ ...site, elevationM: GROUND_M }, [near, far], 360);
  return { levels, skyline };
}

const defines = Object.entries(TERRAIN_DEFINES)
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\nprecision highp sampler2DArray;\n${defines}\n${terrain}
  vec2 cell() { return gl_FragCoord.xy / ${SIZE}.0; }`;

function evaluate(site: Site, body: string) {
  const renderer = new WebGLRenderer();
  const uniforms = createTerrainUniforms();
  const { levels, skyline } = survey(site);
  setLevels(uniforms, levels, site);
  setOutlook(uniforms, site, levels);
  setSkyline(uniforms, skyline);
  const values = evaluateGlsl(renderer, SIZE, { declarations, body }, uniforms);
  disposeTerrain(uniforms);
  renderer.dispose();
  return values;
}
const cellOf = (i: number) => [((i % SIZE) + 0.5) / SIZE, (Math.floor(i / SIZE) + 0.5) / SIZE];
const LOGS = `float azimuth = cell().x * 6.28318531, range = 100.0 * pow(3000.0, cell().y);
  vec2 heading = vec2(sin(azimuth), cos(azimuth));`;

describe.each([
  { latitudeDeg: 31, eyeHeightM: 2, refraction: true },
  { latitudeDeg: -43.7, eyeHeightM: 200, refraction: true },
  { latitudeDeg: 31, eyeHeightM: 0.1, refraction: false },
])('纬度 $latitudeDeg°、离地 $eyeHeightM m、计入折射 $refraction 时的地形着色器', (scene) => {
  const { latitudeDeg, ...outlook } = scene;
  const site = { latitude: latitudeDeg * RAD, longitude: 103 * RAD, ...outlook };
  const eyeM = GROUND_M + site.eyeHeightM;
  const altitudeOf = (elevationM: number, distanceM: number) =>
    apparentAltitude(eyeM, elevationM, distanceM, site.refraction);

  it('地面点在地图上的位置与 TypeScript 一致，30 km 内误差不到百分之一格，远处不到十分之一格', () => {
    // 显卡的 sin 与 pow 不够精确，以着色器实际所用的落点为准
    const spots = evaluate(site, `${LOGS} color = vec4(heading * range, levelAt(range), 1.0);`);
    const shifts = evaluate(
      site,
      `${LOGS} color = vec4(mercatorOffset(heading * range), 0.0, 1.0);`,
    );
    const [homeX, homeY] = toMercator(site.latitude, site.longitude);
    spots.forEach(([east, north, level], i) => {
      const distanceM = Math.hypot(east, north);
      const [x, y] = toMercator(...groundTrack(site, Math.atan2(east, north))(distanceM));
      const limit = distanceM < 30_000 ? 0.01 : 0.1;
      const perRadian = worldSize(NEAREST_ZOOM - level) / (2 * Math.PI);
      const [dx, dy] = [(x - homeX) * 2 * Math.PI, (homeY - y) * 2 * Math.PI];
      expect(Math.abs(dx - shifts[i][0]) * perRadian).toBeLessThan(limit);
      expect(Math.abs(dy - shifts[i][1]) * perRadian).toBeLessThan(limit);
    });
  });

  it('视线的高度与 TypeScript 的视高度互逆', () => {
    const body = `${LOGS} float altitude = (cell().x - 0.5) * 0.4;
      color = vec4(sightHeight(altitude, range), altitude, 0.0, 1.0);`;
    evaluate(site, body).forEach(([height, altitude], i) => {
      const distanceM = 100 * 3000 ** cellOf(i)[1];
      const expected = altitudeOf(eyeM + height, distanceM);
      expect(Math.abs(expected - altitude)).toBeLessThan(2e-5);
    });
  });

  it('朝东的视线落在山脊迎面的坡上', () => {
    // 由坡脚到坡顶以下；山脚 5 km，坡度 1:2
    const [low, high] = [0.02, 0.15];
    const body = `float altitude = mix(${low}, ${high}, cell().y);
      vec2 texel = vec2(90.5 / 360.0, 0.0);
      float best = 0.0, gap = 1e9;
      color = vec4(altitude, 0.0, 0.0, 1.0);
      float foot = ${altitudeOf(1_000, 100).toFixed(6)};
      texel.y = (0.5 + 255.0 * (altitude - foot) / (${altitudeOf(2_500, 8_000).toFixed(6)} - foot)) / 256.0;
      color.g = findGround(vec2(1.0, 0.0), altitude, texel, 0.0005).range;`;
    for (const [altitude, range] of evaluate(site, body)) {
      const ground = elevationAt(range);
      expect(range).toBeGreaterThan(RIDGE.distanceM - RIDGE.halfWidthM);
      expect(range).toBeLessThan(RIDGE.distanceM);
      expect(Math.abs(altitudeOf(ground, range) - altitude)).toBeLessThan(3e-4);
    }
  });

  it('俯视平原时，落点与离地的高度相符', () => {
    const { eyeHeightM } = site;
    const horizon = Math.max(
      ...Array.from({ length: 300 }, (_, i) => altitudeOf(GROUND_M, 100 * 1.02 ** i)),
    );
    // 由脚下到 3 km 外；浮雕的首行对应 100 m
    const body = `float range = mix(0.2, 30.0, cell().x) * ${eyeHeightM.toFixed(2)};
      if (range > 3000.0) range = 3000.0;
      float altitude = atan(-${eyeHeightM.toFixed(2)} / range);
      vec2 texel = vec2(270.5 / 360.0, 0.0);
      float foot = ${altitudeOf(1_000, 100).toFixed(6)}, top = ${horizon.toFixed(6)};
      texel.y = (0.5 + 255.0 * clamp((altitude - foot) / (top - foot), 0.0, 1.0)) / 256.0;
      color = vec4(range, findGround(vec2(-1.0, 0.0), altitude, texel, 0.0005).range, 0.0, 1.0);`;
    for (const [expected, range] of evaluate(site, body))
      expect(Math.abs(range / expected - 1)).toBeLessThan(0.02);
  });

  it('山脊向西投下影子，长度由太阳高度决定', () => {
    // 太阳在正东 20°：影子伸到山脊以西 1500 / tan 20° ≈ 4.1 km
    const reachM = RIDGE.riseM / Math.tan(20 * RAD);
    const body = `float east = mix(500.0, 4900.0, cell().x);
      color = vec4(east, sunlit(vec2(east, 0.0), ${(-site.eyeHeightM).toFixed(1)}, vec3(${Math.cos(20 * RAD)}, 0.0, ${Math.sin(20 * RAD)}), 0.00465), 0.0, 1.0);`;
    for (const [east, lit] of evaluate(site, body)) {
      const edge = RIDGE.distanceM - reachM;
      if (east < edge - 250) expect(lit).toBe(1);
      if (east > edge + 250) expect(lit).toBe(0);
    }
  });
});
