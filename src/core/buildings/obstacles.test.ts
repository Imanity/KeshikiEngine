import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { flatSkyline, STANDING } from '../terrain/skyline.ts';
import { WALL_STRIDE } from './massing.ts';
import { contactAt, nameOf, obstacleAt, type Tower, townscapeOf } from './obstacles.ts';
import { silhouetteOf } from './silhouette.ts';

const PLAIN = flatSkyline(STANDING);
const tower = (name: string | null, heightM: number): Tower => ({ name, heightM, guessed: false });
const TOWERS = [tower('矮楼', 20), tower('背后的楼', 30), tower('高塔', 100)];

/** 北面 100 m 处宽 60 m 的矮楼，它背后有一栋看不见的楼与一座高塔 */
const walls: [ax: number, ay: number, bx: number, by: number, top: number][] = [
  [-30, 100, 30, 100, 20],
  [-5, 200, 5, 200, 30],
  [10, 200, 30, 200, 100],
];
const town = townscapeOf(
  silhouetteOf(0, {
    walls: Float32Array.from(
      walls.flatMap(([ax, ay, bx, by, top]) =>
        Object.assign(new Array(WALL_STRIDE).fill(0), [ax, ay, bx, by, -5, top, top]),
      ),
    ),
    wallTints: new Uint8Array(walls.length * 4),
    wallOwners: Uint32Array.from(walls, (_, i) => i),
  }),
  TOWERS,
);

describe('挡住天空的东西', () => {
  it('认得出轮廓上的每栋楼，没有露面的不必保留', () => {
    expect(town.towers.map(({ name }) => name).sort()).toEqual(['矮楼', '高塔'].sort());
    expect(obstacleAt(PLAIN, town, 0.001).building?.name).toBe('矮楼');
    const high = obstacleAt(PLAIN, town, Math.atan2(20, 200));
    expect(high.building?.name).toBe('高塔');
    expect(high.altitude).toBeCloseTo(Math.atan2(100, 200), 2);
  });

  it('楼外是山脊；没有地形与建筑时按平直的地平线', () => {
    expect(obstacleAt(PLAIN, town, Math.PI).building).toBeNull();
    expect(obstacleAt(PLAIN, town, Math.PI).altitude).toBeCloseTo(0, 1);
    expect(obstacleAt(null, null, 1)).toEqual({
      altitude: 0,
      building: null,
      trees: false,
    });
  });

  it('分得出山脊与立在它前面的树', () => {
    const treetops = new Float32Array(PLAIN.top.length).fill(-1);
    treetops.fill(10 * RAD, 0, treetops.length / 2);
    const wooded = { ...PLAIN, treetops };
    expect(obstacleAt(wooded, null, 1)).toMatchObject({ trees: true });
    expect(obstacleAt(wooded, null, 1).altitude).toBeCloseTo(10 * RAD, 3);
    expect(obstacleAt(wooded, null, 4)).toMatchObject({ trees: false });
    // 楼更高时仍是楼
    const tower = obstacleAt(wooded, town, Math.atan2(20, 200));
    expect([tower.building?.name, tower.trees]).toEqual(['高塔', false]);
  });

  it('分得出越过顶端还是侧边', () => {
    const obstacle = (azimuth: number) => obstacleAt(PLAIN, town, azimuth);
    // 每秒向东 0.01°；第 0 秒正对矮楼中央，或刚刚越过高塔的东缘（方位 8.5°）
    const moving = (start: number) => (timeMs: number) => start + (timeMs / 1000) * 0.01 * RAD;
    const over = contactAt(0, -1, moving(0.02), obstacle);
    expect([over.building?.name, over.overTop]).toEqual(['矮楼', true]);
    const past = contactAt(0, -1, moving(8.5 * RAD), obstacle);
    expect([past.building?.name, past.overTop]).toEqual(['高塔', false]);
  });
});

it('名称优先取简体中文，其次是当地的写法', () => {
  const names = (common: object) => JSON.stringify({ common, primary: '國際金融中心' });
  expect(nameOf({ '@name': 'A', names: names({ zh: '繁體', 'zh-Hans': '简体' }) })).toBe('简体');
  expect(nameOf({ '@name': 'A', names: names({ en: 'B' }) })).toBe('A');
  expect(nameOf({})).toBeNull();
});
