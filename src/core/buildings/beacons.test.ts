import { expect, it } from 'vitest';
import { beaconsOn, LEAST_BEACON_M } from './beacons.ts';
import { MassBuilder } from './massing.ts';

/** 边长 sizeM 的方形塔楼，中心在正北 */
function towers(...blocks: { heightM: number; northM: number; sizeM?: number; owner: number }[]) {
  const builder = new MassBuilder();
  for (const { heightM, northM, sizeM = 40, owner } of blocks) {
    const half = sizeM / 2;
    builder.add({
      rings: [
        [
          { x: -half, y: northM - half },
          { x: half, y: northM - half },
          { x: half, y: northM + half },
          { x: -half, y: northM + half },
        ],
      ],
      ground: 0,
      bottomM: 0,
      topM: heightM,
      roof: { shape: 'flat' },
      facade: 'curtain',
      wallColor: [0.5, 0.5, 0.5],
      roofColor: [0.3, 0.3, 0.3],
      seed: 0.5,
      owner,
    });
  }
  return builder.finish();
}
const named = (heightM: number) => ({ name: null, heightM, guessed: false });

it('够高的楼四角各一盏，150 m 以上的对角两盏更亮', () => {
  const massing = towers(
    { heightM: 50, northM: 500, owner: 0 },
    { heightM: 100, northM: 700, owner: 1 },
    { heightM: 200, northM: 900, owner: 2 },
  );
  const lights = beaconsOn(massing, [], [50, 100, 200].map(named), LEAST_BEACON_M.japan);
  expect(lights).toHaveLength(8);
  const [lower, higher] = [lights.slice(0, 4), lights.slice(4)];
  for (const { x, y, z, candela } of lower) {
    expect(Math.abs(x)).toBeCloseTo(20);
    expect(Math.abs(y - 700)).toBeCloseTo(20);
    expect(z).toBeCloseTo(101.5);
    expect(candela).toBe(100);
  }
  const bright = higher.filter(({ candela }) => candela > 100);
  expect(bright).toHaveLength(2);
  expect(bright[0].x).toBeCloseTo(-bright[1].x);
  const elsewhere = beaconsOn(massing, [], [50, 100, 200].map(named), LEAST_BEACON_M.elsewhere);
  expect(elsewhere).toHaveLength(4);
});

it('裙楼上没有；塔尖很细时只有一盏', () => {
  const massing = towers(
    { heightM: 30, northM: 500, sizeM: 120, owner: 0 },
    { heightM: 120, northM: 500, sizeM: 4, owner: 0 },
  );
  const lights = beaconsOn(massing, [], [named(120)], LEAST_BEACON_M.japan);
  expect(lights).toHaveLength(1);
  expect(Math.hypot(lights[0].x, lights[0].y - 500)).toBeLessThan(4);
});

it('城市模型中的楼取其顶点', () => {
  const positions = new Float32Array([0, 100, 0, 30, 100, 80, -30, 100, 80, 0, 160, 79]);
  const shape = { positions, owners: new Uint32Array(4) };
  const none = towers();
  const lights = beaconsOn(none, [shape], [named(80)], LEAST_BEACON_M.japan);
  expect(lights.map(({ x }) => x).toSorted((a, b) => a - b)).toEqual([-30, 0, 30]);
});
