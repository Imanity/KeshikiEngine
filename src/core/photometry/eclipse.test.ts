import { expect, it } from 'vitest';
import { overlap } from '../astro/eclipse.ts';
import { computeBody } from '../astro/ephemeris.ts';
import { fromHorizontal } from '../astro/horizontal.ts';
import { BODIES } from '../astro/sky-object.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { coronaWithin } from './discs.ts';
import { remnantOfMoon } from './remnant.ts';
import { skyLuminance } from './sky-brightness.ts';
import { skyStateAt } from './sky-state.ts';
import { luminanceToSurfaceBrightness } from './units.ts';

const site = (latitudeDeg: number, longitudeDeg: number) => ({
  latitude: latitudeDeg * RAD,
  longitude: longitudeDeg * RAD,
  elevationM: 0,
});

/** 半球上的漫射照度 */
function skylight(sky: Parameters<typeof skyLuminance>[1]) {
  let sum = 0;
  const [rows, columns] = [24, 24];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < columns; j++) {
      const altitude = ((i + 0.5) / rows) * (Math.PI / 2);
      const direction = fromHorizontal(((j + 0.5) / columns) * 2 * Math.PI, altitude);
      const solid = Math.cos(altitude) * (Math.PI / 2 / rows) * ((2 * Math.PI) / columns);
      sum += skyLuminance(direction, sky)[1] * Math.sin(altitude) * solid;
    }
  return sum;
}
const uneclipsed = (state: ReturnType<typeof skyStateAt>) => ({
  ...state.sky,
  sun: { ...state.sky.sun, magnitude: state.bodies.Sun.magnitude },
  moonShadow: null,
});
const ZENITH: Vec3 = [0, 0, 1];

it('日全食时，天顶的亮度与四次实测一致，四周的天光与辐射传输计算同一量级', () => {
  // 2006-03-29 卡斯特洛里佐岛，Emde & Mayer 2007 所算的一次
  const eclipse = skyStateAt(Date.parse('2006-03-29T10:55:00Z'), site(36.15, 29.6), null, null);
  expect(eclipse.lighting.sunlight).toEqual([0, 0, 0]);
  const zenith = skyLuminance(ZENITH, eclipse.sky)[1];
  // 2016 年与 2024 年的日全食：12.47、12.88、12.99、13.27 等每平方角秒（JAAVSO 2026）
  expect(luminanceToSurfaceBrightness(zenith)).toBeGreaterThan(12.2);
  expect(luminanceToSurfaceBrightness(zenith)).toBeLessThan(13.5);
  // 同文图 11：500 nm 处天顶降到 1/3700，漫射照度降到 1/2100
  const usual = uneclipsed(eclipse);
  const zenithDrop = skyLuminance(ZENITH, usual)[1] / zenith;
  const diffuseDrop = skylight(usual) / skylight(eclipse.sky);
  expect(zenithDrop).toBeGreaterThan(3000);
  expect(diffuseDrop).toBeLessThan(zenithDrop);
  expect(diffuseDrop).toBeGreaterThan(1000);
});

it('日偏食时天空按剩余的日光变暗，临边昏暗使它暗得比露出的面积略快', () => {
  const time = Date.parse('2006-03-29T10:10:00Z');
  const place = site(36.15, 29.6);
  const state = skyStateAt(time, place, null, null);
  const [sun, moon] = (['Sun', 'Moon'] as const).map((id) => computeBody(id, time, place));
  const separation = Math.hypot(...(state.sky.moonShadow?.offset ?? [0, 0, 0]));
  const shown = 1 - overlap(sun.angularRadius, moon.angularRadius, separation);
  const light = state.bodies.Sun.remnant?.light ?? 1;
  expect(shown).toBeGreaterThan(0.1);
  expect(shown).toBeLessThan(0.9);
  expect(light).toBeLessThan(shown);
  expect(light).toBeGreaterThan(0.8 * shown);
  const ratio = skyLuminance(ZENITH, state.sky)[1] / skyLuminance(ZENITH, uneclipsed(state))[1];
  expect(ratio / light).toBeGreaterThan(0.95);
  expect(ratio / light).toBeLessThan(1.05);
});

it('月面在地影各处的总亮度与 Mallama 2022 表 B.2 相差不到 0.3 等', () => {
  // 表中半影环的宽度恰为月球直径；0 为与半影初切，1 为位于影心
  const [umbra, penumbra] = [4649.5 / 1737.4 + 0.12, 8124 / 1737.4];
  const moon = computeBody('Moon', 0, site(0, 0));
  const lost = (position: number) => {
    const offset: Vec3 = [(1 - position) * (penumbra + 1), 0, 0];
    const { light } = remnantOfMoon({ axis: [0, 0, 1], offset, umbra, penumbra }, moon);
    return -2.5 * Math.log10(light);
  };
  for (const [position, magnitude] of [
    [0, -12.73],
    [0.2, -12.59],
    [0.366, -11.89],
    [0.5, -10.53],
    [0.6, -8.48],
    [1, 1.44],
  ]) {
    expect(Math.abs(-12.73 + lost(position) - magnitude), `${position}`).toBeLessThan(0.3);
  }
});

it('日冕的总亮度约为满月的一半', () => {
  const [sun, fullMoon] = [-26.74, -12.74];
  const total = coronaWithin(100) * (100 ** 2 - 1);
  const ratio = total * 10 ** (0.4 * (fullMoon - sun));
  expect(ratio).toBeGreaterThan(0.4);
  expect(ratio).toBeLessThan(0.7);
});

it('没有食的时候，天空与日月不受影响', () => {
  const { sky, earthShadow, bodies } = skyStateAt(
    Date.parse('2026-12-24T03:00:00Z'),
    site(35, 135),
    null,
    null,
  );
  expect([sky.moonShadow, earthShadow, bodies.Sun.remnant, bodies.Moon.remnant]).toEqual([
    null,
    null,
    null,
    null,
  ]);
  expect(sky.sun.magnitude).toBe(bodies.Sun.magnitude);
});

it('日月的星等随食变化：月全食约暗十等，日全食时没有星等，平时不变', () => {
  const magnitude = (id: 'Sun' | 'Moon', time: string, latitude: number, longitude: number) =>
    BODIES[id].sight(Date.parse(time), site(latitude, longitude))?.magnitude;
  expect(magnitude('Moon', '2025-09-07T18:11:47Z', 31, 103)).toBeGreaterThan(-5);
  expect(magnitude('Moon', '2025-09-07T18:11:47Z', 31, 103)).toBeLessThan(0);
  expect(magnitude('Moon', '2025-09-07T12:00:00Z', 31, 103)).toBeLessThan(-12.5);
  expect(magnitude('Sun', '2024-04-08T18:17:20Z', 25.29, -104.14)).toBeNull();
  expect(magnitude('Sun', '2024-04-08T12:00:00Z', 25.29, -104.14)).toBeCloseTo(-26.7, 1);
});
