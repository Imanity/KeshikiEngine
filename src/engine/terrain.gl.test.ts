import { WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import type { NearbyPatch } from '../core/terrain/foreground.ts';
import { curvatureRadii, groundTrack } from '../core/terrain/geodesy.ts';
import { encodeLevel, LEVEL_SIZE, LEVELS, NEAREST_ZOOM } from '../core/terrain/ground-levels.ts';
import { metersPerPixel, toMercator, toPixel, worldSize } from '../core/terrain/mercator.ts';
import { apparentAltitude, computeSkyline, type Outlook } from '../core/terrain/skyline.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import {
  createTerrainUniforms,
  disposeTerrain,
  setLevels,
  setSkyline,
  setVantage,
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

/** 载入地形之后又往东走开了几步；高度的零点是载入之处的地面，不一定与现在的脚下等高 */
interface Stroll {
  eastM: number;
  zeroM: number;
}
const AT_HOME: Stroll = { eastM: 0, zeroM: GROUND_M };

/** 地面的高低，以及其中以实测高程铺过的一块；只随东西变化 */
interface Land {
  elevationAt: (eastM: number) => number;
  surveyedM?: NearbyPatch;
}
const PLAIN: Land = { elevationAt };

function survey(site: Site, { eastM, zeroM }: Stroll, { elevationAt, surveyedM }: Land) {
  /** 沿纬线向东，每弧度经度的距离 */
  const eastward = curvatureRadii(site.latitude).primeVertical * Math.cos(site.latitude);
  const [home, homeY] = toMercator(site.latitude, site.longitude);
  const perM = 1 / (2 * Math.PI * eastward);
  const patches = surveyedM && [
    {
      left: home + surveyedM[0] * perM,
      right: home + surveyedM[2] * perM,
      top: homeY - surveyedM[3] * perM,
      bottom: homeY - surveyedM[1] * perM,
    },
  ];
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
    return encodeLevel({ zoom, left, top, size: LEVEL_SIZE, spacingM, elevations, patches }, zeroM);
  });
  const range = { fromM: 100, toM: 400_000, spacingM: 40, sample };
  const near = { ...range, toM: 30_000 };
  const far = { ...range, fromM: 30_000, spacingM: 1_000 };
  const eye = { ...site, longitude: site.longitude + eastM / eastward };
  const skyline = computeSkyline({ ...eye, elevationM: GROUND_M }, [near, far], 360);
  return { levels, skyline, vantage: { ...eye, eyeLevelM: GROUND_M - zeroM + site.eyeHeightM } };
}

const defines = Object.entries({ ...TERRAIN_DEFINES, PI: Math.PI })
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\nprecision highp sampler2DArray;\n${defines}\n${terrain}
  vec2 cell() { return gl_FragCoord.xy / ${SIZE}.0; }`;

function evaluate(site: Site, body: string, stroll = AT_HOME, land = PLAIN) {
  const renderer = new WebGLRenderer();
  const uniforms = createTerrainUniforms();
  const { levels, skyline, vantage } = survey(site, stroll, land);
  setLevels(uniforms, levels);
  setVantage(uniforms, vantage, site, levels);
  setSkyline(uniforms, skyline);
  const values = evaluateGlsl(renderer, SIZE, { declarations, body }, uniforms);
  disposeTerrain(uniforms);
  renderer.dispose();
  return values;
}

/** 台地向东走 45–75 m 之间落下 12 m；四周 200 m 有实测高程 */
const TERRACE: Land = {
  elevationAt: (eastM) => GROUND_M - 12 * Math.min(1, Math.max(0, (eastM - 45) / 30)),
  surveyedM: [-200, -200, 200, 200],
};

describe('眼前有实测高程的台地', () => {
  const site = { latitude: 35 * RAD, longitude: 140 * RAD, eyeHeightM: 2, refraction: true };
  const fall = (metres: number) => `atan(-2.0 / ${metres.toFixed(1)})`;

  it('台地以内照实是平的，不向坡下倾斜', () => {
    const body = `float range = mix(3.0, 30.0, cell().x);
      color = vec4(range, findGround(vec2(1.0, 0.0), atan(-2.0 / range), 0.0005).range,
        groundHeight(vec2(range, 0.0), range, plainSlope(vec2(1.0, 0.0))), 1.0);`;
    for (const [expected, range, height] of evaluate(site, body, AT_HOME, TERRACE)) {
      expect(Math.abs(range / expected - 1)).toBeLessThan(0.02);
      expect(height).toBeCloseTo(-2, 1);
    }
    // 没有实测高程时，同一处画成向坡下倾斜的平坡
    const plain = evaluate(site, body, AT_HOME, { elevationAt: TERRACE.elevationAt });
    expect(Math.min(...plain.map(([, , height]) => height))).toBeLessThan(-5);
  });

  it('越过台地边缘的视线落在坡下，或被边缘挡住', () => {
    const body = `float altitude = mix(${fall(100)}, ${fall(30)}, cell().y);
      color = vec4(altitude, findGround(vec2(1.0, 0.0), altitude, 0.0005).range, 0.0, 1.0);`;
    for (const [altitude, range] of evaluate(site, body, AT_HOME, TERRACE)) {
      const sight = (away: number) => 2 + Math.tan(altitude) * away;
      // 视线在此以前都高于地面，到此恰好触地。高程一格约 13 m，插值后边缘是圆的
      expect(Math.abs(sight(range) - (TERRACE.elevationAt(range) - GROUND_M))).toBeLessThan(1.2);
      for (let away = 5; away < 0.9 * range; away += 5)
        expect(sight(away)).toBeGreaterThan(TERRACE.elevationAt(away) - GROUND_M - 1.2);
    }
  });
});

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

  it('由纹理取回的天际线与最近地面的视高度足够精确', () => {
    const body = 'color = vec4(edgeAltitude(90, 0), edgeAltitude(90, 1), 0.0, 1.0);';
    const [[foot, top]] = evaluate(site, body);
    const { skyline } = survey(site, AT_HOME, PLAIN);
    expect(Math.abs(foot - skyline.foot[90])).toBeLessThan(1e-6);
    expect(Math.abs(top - skyline.top[90])).toBeLessThan(1e-6);
  });

  it.each([
    ['站在载入之处', AT_HOME],
    ['向东走开 900 m，脚下比载入之处高 250 m', { eastM: 900, zeroM: GROUND_M - 250 }],
  ])('朝东的视线落在山脊迎面的坡上：%s', (_, stroll) => {
    // 由坡脚到坡顶以下；山脚 5 km，坡度 1:2
    const [low, high] = [0.02, 0.15];
    const body = `float altitude = mix(${low}, ${high}, cell().y);
      color = vec4(altitude, findGround(vec2(1.0, 0.0), altitude, 0.0005).range, 0.0, 1.0);`;
    for (const [altitude, range] of evaluate(site, body, stroll)) {
      const ground = elevationAt(range + stroll.eastM);
      expect(range + stroll.eastM).toBeGreaterThan(RIDGE.distanceM - RIDGE.halfWidthM);
      expect(range + stroll.eastM).toBeLessThan(RIDGE.distanceM);
      expect(Math.abs(altitudeOf(ground, range) - altitude)).toBeLessThan(3e-4);
    }
  });

  it('俯视平原时，落点与离地的高度相符', () => {
    const { eyeHeightM } = site;
    // 由脚下到 3 km 外；浮雕的首行对应 100 m
    const body = `float range = mix(0.2, 30.0, cell().x) * ${eyeHeightM.toFixed(2)};
      if (range > 3000.0) range = 3000.0;
      float altitude = atan(-${eyeHeightM.toFixed(2)} / range);
      color = vec4(range, findGround(vec2(-1.0, 0.0), altitude, 0.0005).range, 0.0, 1.0);`;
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
