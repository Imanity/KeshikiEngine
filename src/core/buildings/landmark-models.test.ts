import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Footprints } from './footprints.ts';
import { footprintOf, LANDMARKS, type Landmark, Trimmings } from './landmark.ts';
import { type LandmarkShape, parseLandmark } from './landmark-file.ts';
import neighbors from './landmark-neighbors.fixture.json' with { type: 'json' };

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url));
const shapes = new Map(
  LANDMARKS.map(({ id }) => {
    const file = gunzipSync(read(`public/data/landmarks/${id}.bin`));
    return [id, parseLandmark(new Uint8Array(file).buffer)];
  }),
);
const shapeOf = (id: string) => shapes.get(id) as LandmarkShape;

interface Recipe {
  foundationM: number;
  yawDegrees: number;
}
const recipeOf = (id: string) =>
  JSON.parse(read(`landmarks/${id}.json`).toString('utf8')) as Recipe;

/** 最高处的中心不在坐标上的：两座塔尖、斜切的屋顶、冠部的开口、桥上的灯、偏在一旁的避雷针，以及礁石与树 */
const OFF_CENTER = new Set([
  'akiya-tateishi',
  'cape-egmont-lighthouse',
  'cape-palliser-bluff',
  'cape-palliser-lighthouse',
  'castlepoint-lighthouse',
  'castlepoint-reef',
  'church-good-shepherd',
  'east-cape-lighthouse',
  'engetsu-island',
  'hashigui-iwa',
  'lotte-world-tower',
  'meoto-iwa',
  'metlife-building',
  'moeraki-boulders',
  'nugget-point-lighthouse',
  'nugget-point-rocks',
  'nusamai-bridge',
  'petronas-towers',
  'rosoku-jima',
  'sakurai-futamigaura',
  'senganmon',
  'shanghai-tower',
  'shanghai-wfc',
  'split-apple-rock',
  'tadami-daiichi-bridge',
  'three-world-trade-center',
  'toyokoro-harunire',
  'ushitsuki-iwa',
  'waipapa-point-lighthouse',
  'wharariki',
]);

describe.each(LANDMARKS)('$name', ({ id, heightM, parts }) => {
  const { positions, normals, indices } = shapeOf(id);
  const count = positions.length / 3;
  /** 名木的叶子两面都看得见，树高量到枝梢 */
  const isLeaf = parts.flatMap(({ vertices, leaves }) => Array<boolean>(vertices).fill(!!leaves));

  it('各构件的顶点首尾相接，三角形不跨构件', () => {
    const owner = parts.flatMap(({ vertices }, i) => Array<number>(vertices).fill(i));
    expect(owner).toHaveLength(count);
    expect(indices.length % 3).toBe(0);
    let crossing = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [...indices.subarray(i, i + 3)].map((corner) => owner[corner]);
      if (a === undefined || a !== b || b !== c) crossing++;
    }
    expect(crossing).toBe(0);
  });

  it('高度与地下的深度符合登记，法线的长度为 1', () => {
    let [lowest, highest, worst] = [Number.POSITIVE_INFINITY, 0, 0];
    for (let i = 0; i < positions.length; i += 3) {
      lowest = Math.min(lowest, positions[i + 2]);
      if (!isLeaf[i / 3]) highest = Math.max(highest, positions[i + 2]);
      worst = Math.max(worst, Math.abs(Math.hypot(...normals.subarray(i, i + 3)) - 1));
    }
    expect(highest).toBeCloseTo(heightM, 3);
    expect(-lowest).toBeCloseTo(recipeOf(id).foundationM, 1);
    expect(worst).toBeLessThan(1e-5);
  });

  // 坐标变换写成了镜像，三角形便里外相反，画面中偏暗，轮廓却看不出
  it('最高处的面朝上', () => {
    const heightOf = (corner: number) => positions[corner * 3 + 2];
    const mean = (corners: Uint32Array) => corners.reduce((sum, c) => sum + heightOf(c), 0) / 3;
    let facing = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const corners = Uint32Array.from(indices.subarray(i, i + 3));
      if (isLeaf[corners[0]] || mean(corners) < heightM - 0.05) continue;
      const up = corners.reduce((sum, corner) => sum + normals[corner * 3 + 2], 0) / 3;
      if (Math.abs(up) > 0.5) facing += Math.sign(up);
    }
    expect(facing).toBeGreaterThanOrEqual(0);
  });

  it.skipIf(OFF_CENTER.has(id))('坐标正对最高处', () => {
    const top = [0, 1].map((axis) => {
      const ends = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
      for (let i = 0; i < positions.length; i += 3) {
        if (positions[i + 2] < heightM - 0.001) continue;
        ends[0] = Math.min(ends[0], positions[i + axis]);
        ends[1] = Math.max(ends[1], positions[i + axis]);
      }
      return (ends[0] + ends[1]) / 2;
    });
    expect(Math.hypot(...top)).toBeLessThan(0.01);
  });
});

/** 由水平方向看去，某处是否被挡住；横轴在俯视图中由正东逆时针转 degrees */
function outlineOf({ positions, indices }: LandmarkShape, degrees: number) {
  const [cos, sin] = [Math.cos, Math.sin].map((f) => f((degrees * Math.PI) / 180));
  const across = (i: number) => positions[3 * i] * cos + positions[3 * i + 1] * sin;
  return ([x, z]: number[]) => {
    const side = (a: number, b: number) =>
      (across(a) - x) * (positions[3 * b + 2] - z) - (across(b) - x) * (positions[3 * a + 2] - z);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.subarray(i, i + 3);
      const sides = [side(a, b), side(b, c), side(c, a)];
      const isEdgeOn = Math.abs(sides[0] + sides[1] + sides[2]) < 1e-6;
      if (!isEdgeOn && (Math.min(...sides) >= 0 || Math.max(...sides) <= 0)) return true;
    }
    return false;
  };
}

/** 各座的特征：[横轴相对模型转过多少度, 有东西的各点, 透空的各点]，点为 [横, 高]，米 */
type Probe = [degrees: number, solid: number[][], open: number[][]];
const FEATURES: Record<string, [feature: string, ...Probe[]]> = {
  'willis-tower': [
    '九筒分层收进，西侧观景箱突出幕墙，两根天线高低不同',
    [
      -45,
      [
        [64, 199],
        [-28, 199],
      ],
      [
        [64, 205],
        [-28, 205],
      ],
    ],
    [
      45,
      [
        [64, 265],
        [-28, 265],
      ],
      [
        [64, 270],
        [-28, 270],
      ],
    ],
    [
      0,
      [
        [54, 361],
        [32, 436],
        [-11, 413],
      ],
      [
        [54, 363],
        [32, 437],
        [-11, 409],
        [-11, 417],
      ],
    ],
    [
      0,
      [
        [0, 526.9],
        [27, 524.8],
      ],
      [
        [13.5, 510],
        [27, 525],
      ],
    ],
  ],
  'three-world-trade-center': [
    '北高南低两道退台',
    [
      90,
      [
        [-29, 210],
        [29, 275],
        [16, 328.8],
      ],
      [
        [-29, 225],
        [29, 290],
        [17, 328.8],
      ],
    ],
    [
      0,
      [[-55, 50]],
      [
        [-55, 70],
        [55, 50],
      ],
    ],
  ],
  'one-world-trade-center': [
    '屋顶较底面转过 45°，桅杆收成细针',
    [
      0,
      [
        [31, 100],
        [30, 416],
        [21, 425],
        [0.04, 545],
      ],
      [
        [32, 100],
        [23, 425],
        [0.18, 545],
      ],
    ],
    [
      45,
      [
        [40, 100],
        [22, 416],
      ],
      [
        [41, 130],
        [23, 416],
      ],
    ],
  ],
  'metlife-building': [
    '八边形塔楼，北侧有裙房，屋顶下有一圈凹槽',
    [
      0,
      [
        [48, 143],
        [48, 236],
        [48, 245],
      ],
      [
        [50, 143],
        [48, 242],
      ],
    ],
    [
      90,
      [
        [21, 143],
        [63, 18],
        [51, 34],
      ],
      [
        [23, 143],
        [-63, 18],
        [51, 44],
      ],
    ],
  ],
  'empire-state-building': [
    'H 形楼身逐层内收',
    [
      0,
      [
        [60, 10],
        [44, 50],
        [27, 241],
      ],
      [
        [60, 42],
        [44, 98],
        [27, 280],
      ],
    ],
    [90, [[20, 238]], [[20, 280]]],
    [
      0,
      [
        [19, 311],
        [5, 360],
        [0, 442],
      ],
      [
        [19, 328],
        [5, 402],
        [1.5, 442],
      ],
    ],
  ],
  'chrysler-building': [
    '退台、鹰饰与细尖顶',
    [
      0,
      [
        [28, 30],
        [13, 151],
        [8, 240],
        [0, 301],
      ],
      [
        [28, 73],
        [15, 151],
        [8, 266],
        [2, 301],
      ],
    ],
    [90, [[20, 199.8]], [[20, 210]]],
  ],
  'big-ben': [
    '四面钟盘，钟室与尖顶',
    ...[0, 90, 180, 270].map(
      (turn): Probe => [
        turn,
        [
          [5.5, 1],
          [6.14, 55],
          [2.7, 74],
        ],
        [
          [7, 55],
          [4, 74],
          [2, 86],
        ],
      ],
    ),
  ],
  'cn-tower': [
    '三翼、主舱、上观景台与天线',
    ...[0, 120, 240].map(
      (turn): Probe => [
        turn,
        [
          [29, 1],
          [20, 334],
          [22, 351],
          [7, 445],
          [3, 480],
        ],
        [
          [-20, 1],
          [29.5, 1],
          [20, 150],
          [23, 351],
          [9, 445],
          [3, 510],
        ],
      ],
    ),
  ],
  'eiffel-tower': [
    '四脚、拱下与层间的开口、三层平台',
    ...[0, 90].map(
      (turn): Probe => [
        turn,
        [
          [62.4, 0.5],
          [-62.4, 0.5],
          [51, -1],
          [-51, -1],
          [0, 41.5],
          [0, 57.63],
          [0, 115.73],
          [0, 276.13],
          [0, 329.95],
        ],
        [
          [62.5, 0.5],
          [-62.5, 0.5],
          [36, 2],
          [-36, 2],
          [0, 40],
          [0, 84],
        ],
      ],
    ),
  ],
  'burj-al-arab': [
    '桅杆与弧梁之间透空，两侧悬挑餐厅，一侧停机坪',
    [
      0,
      [
        [-1, 230],
        [28, 230],
        [79, 204],
      ],
      [
        [13, 230],
        [81, 204],
        [79, 206],
      ],
    ],
    [
      90,
      [
        [34, 191],
        [-34, 191],
      ],
      [
        [32, 197],
        [-32, 197],
      ],
    ],
  ],
  'burj-khalifa': [
    '三翼依次退台',
    [
      0,
      [
        [50, 100],
        [24, 450],
        [0, 827],
      ],
      [
        [50, 104],
        [24, 454],
        [1, 827],
      ],
    ],
    [
      120,
      [
        [50, 71],
        [24, 396],
      ],
      [
        [50, 75],
        [24, 400],
      ],
    ],
    [
      240,
      [
        [50, 127],
        [24, 512],
      ],
      [
        [50, 131],
        [24, 516],
      ],
    ],
  ],
  'petronas-towers': [
    '双塔分立，中间由空中桥相连',
    [
      0,
      [
        [10, 170.2],
        [-10, 170.2],
        [10, 179.28],
        [-10, 179.28],
        [12.86, 145.7],
        [-12.86, 145.7],
      ],
      [
        [10, 169],
        [-10, 169],
        [10, 180],
        [-10, 180],
        [8, 145.7],
        [0, 145],
        [0, 250],
        [0, 451],
      ],
    ],
    [90, [[44, 184]], [[44, 186]]],
  ],
  'lotte-world-tower': [
    '塔冠开缝，541 米处有空中桥',
    [
      90,
      [
        [-5.1, 518],
        [5.1, 530],
        [5.1, 548],
        [0, 510],
        [0, 540.6],
      ],
      [
        [0, 518],
        [-3, 530],
        [3, 548],
        [0, 548],
      ],
    ],
  ],
  'shanghai-wfc': [
    '塔冠的开口贯通',
    [
      0,
      [
        [0, 439],
        [0, 474],
        [33, 455],
      ],
      [
        [0, 455],
        [20, 455],
      ],
    ],
  ],
  'sydney-opera-house': [
    '各道帆依次降低',
    // 横轴向北；模型本身已转到真北
    [
      Number.NaN,
      [
        [-1, 64],
        [16, 50],
        [40, 40],
        [-79, 37],
        [-110, 24],
      ],
      [
        [-1, 68],
        [16, 54],
        [40, 44],
        [-79, 41],
        [-110, 28],
      ],
    ],
  ],
  'itsukushima-torii': [
    '六柱、两道贯，屋脊两端上翘，匾额两侧透空',
    [
      0,
      [
        [0, 12.5],
        [9, 10.8],
        [5.2, 4],
        [11.9, 16.2],
      ],
      [
        [0, 5],
        [2.5, 12.1],
        [8, 5],
        [0, 16],
      ],
    ],
    [
      90,
      [
        [4.6, 8.1],
        [5.6, 6.2],
        [0, 14],
      ],
      [
        [2.5, 4.5],
        [2.5, 10],
        [5.6, 4.5],
      ],
    ],
  ],
  'shirahige-torii': [
    '方形的袖柱，两道横贯穿出柱外，匾额两侧透空',
    [
      0,
      [
        [0, 8.4],
        [6.2, 7.2],
        [6.9, 9.8],
        [3.9, 4],
      ],
      [
        [0, 4],
        [2, 8.2],
        [6.8, 9],
        [0, 10.1],
      ],
    ],
    [
      90,
      [
        [2.8, 2],
        [3.2, 0.6],
        [3.2, 2.8],
        [0, 6],
      ],
      [
        [1.6, 1.7],
        [3.2, 1.8],
        [2, 5],
      ],
    ],
  ],
  // 横轴沿笠木
  'oarai-torii': [
    '两柱之间透空，贯穿出柱外，笠木两端上翘',
    [
      55,
      [
        [-1.4, 3.5],
        [1.4, 3.5],
        [2.2, 4.35],
        [2.65, 5.15],
      ],
      [
        [0, 3.5],
        [0.8, 4.6],
        [2.6, 4.7],
        [0, 5.5],
      ],
    ],
  ],
  // 由东向西看，北在右
  'engetsu-island': [
    '中央的圆洞贯通，洞上一道低鞍，南北两峰',
    [
      86,
      [
        [-2, 12],
        [-2, 15],
        [-40, 26],
        [30, 26],
      ],
      [
        [-2, 4],
        [-2, 7],
        [0, 20],
        [-10, 26],
      ],
    ],
  ],
  // 由西向东看，北在左
  'meoto-iwa': [
    '两岩之间垂着注连绳，绳下透空，男岩顶上立着小鸟居',
    [
      -90,
      [
        [3, 3],
        [14, 1.6],
        [10, 2.26],
        [4.26, 6.99],
      ],
      [
        [10, 1.2],
        [10, 3.2],
        [8, 5],
        [4.26, 6.6],
      ],
    ],
  ],
  'sakurai-futamigaura': [
    '两岩之间垂着注连绳，绳下透空',
    [
      0,
      [
        [-7.3, 9],
        [10.2, 11],
        [1.2, 6.95],
      ],
      [
        [1.2, 8.5],
        [1.6, 4.5],
      ],
    ],
    // 沿岸看去，鸟居在正面：圆木的笠木两端平切，贯不出头
    [
      26.8,
      [
        [-1.3, 7.3],
        [-5.9, 7.3],
        [-4.1, 4],
        [1.5, 4],
        [-1.3, 5.75],
      ],
      [
        [-1.3, 8.3],
        [-6.5, 7.3],
        [-1.3, 4],
      ],
    ],
  ],
  'ushitsuki-iwa': [
    '大牛与小牛两岩相对，其间垂着注连绳，绳的上下都透空',
    [
      0,
      [
        [11, 17.5],
        [-10, 4],
        [37, 10],
        [23.45, 5.85],
      ],
      [
        [23.45, 9],
        [23.45, 4],
        [37, 13],
        [-10, 9],
      ],
    ],
  ],
  // 由沙滩看去：右边是礁盘与小丘
  'akiya-tateishi': [
    '立石独自在海中，隔一道水面是礁盘，小丘上立着一棵伞形的松树',
    [
      78,
      [
        [1, 11.5],
        [-2.5, 6],
        [44, 16.5],
        [43.1, 11.8],
      ],
      [
        [-5, 9],
        [8, 4],
        [20, 5],
        [35, 12],
      ],
    ],
  ],
  'rosoku-jima': [
    '柱身上宽下窄，顶上一根细尖，南面有低矮的岩脚',
    [
      75.7,
      [
        [0.2, 20.2],
        [2, 15.5],
        [-3.5, 15.5],
        [-1, 3],
        [-7.5, 0.6],
      ],
      [
        [1.4, 20.2],
        [2.2, 2.6],
        [-4.2, 3.4],
        [-7.5, 2.5],
      ],
    ],
    [0, [[-20, 0.5]], [[-20, 3]]],
  ],
  'hashigui-iwa': [
    '最高的岩柱上部细长，各柱之间透空，南面是弁天岛',
    [
      -90,
      [
        [-150, 17],
        [-131, 13],
        [-173, 12],
        [-257, 10],
        [-20, 24],
      ],
      [
        [-145, 16],
        [-141, 9],
        [-162, 8],
        [-240, 9],
        [60, 8],
      ],
    ],
  ],
  senganmon: [
    '南侧窄颈上的洞门贯通，主峰在北，西北有小岛',
    [
      90,
      [
        [-47, 32],
        [-62, 8],
        [-33, 8],
        [0, 80],
      ],
      [
        [-47, 4],
        [-47, 18],
        [-62, 60],
        [40, 80],
      ],
    ],
  ],
  'inubosaki-lighthouse': [
    '圆形的附属房屋绕着塔身，喇叭口托着平台，灯室外有斜格，顶上是圆顶',
    [
      90,
      [
        [-6, 2],
        [6, 2],
        [2.8, 10],
        [2.8, 22.5],
        [1.5, 29],
        [0, 31],
      ],
      [
        [-6, 5],
        [3.6, 10],
        [2.8, 20],
        [2.8, 25],
        [1.5, 30.5],
      ],
    ],
  ],
  'hinomisaki-lighthouse': [
    '附属房屋在塔的一侧，塔身上收，檐托外挑，灯室收窄',
    [
      -10.6,
      [
        [9, 3],
        [0, 20],
        [2.3, 25.5],
        [2.8, 34.5],
        [1.5, 39],
        [0, 44],
      ],
      [
        [9, 6],
        [-6, 6],
        [3.2, 25.5],
        [3.6, 34.5],
        [2.5, 39],
        [1, 44],
      ],
    ],
  ],
  'chureito-pagoda': [
    '五层出檐自下而上收窄，檐间见得到天空，相轮细长，正面有台阶',
    [
      -113.6,
      [
        [2.8, 12.6],
        [3, 10.5],
        [3.3, 8.4],
        [3.7, 6.1],
        [4, 3.8],
        [0, 18],
        [4.6, 0.3],
      ],
      [
        [2.4, 11.7],
        [2.6, 9.6],
        [2.9, 7.4],
        [3.2, 5.2],
        [3, 2.5],
        [0.6, 18],
        [-4.6, 0.3],
      ],
    ],
  ],
  'yasaka-pagoda': [
    '五层出檐大小相近，檐间塔身收进，五层有一圈平座，相轮细长',
    [
      -178.8,
      [
        [6.9, 6],
        [6.9, 10],
        [6.6, 14.5],
        [6.6, 18.5],
        [6, 23],
        [3.6, 20],
        [0, 34],
      ],
      [
        [4.5, 7.5],
        [4.2, 12],
        [4.2, 16.5],
        [4.2, 21],
        [6.9, 26],
        [0.9, 34],
      ],
    ],
  ],
  'seigantoji-pagoda': [
    '立在一层台座楼上的三重塔，一层的回廊比屋檐还宽，正面有台阶',
    [
      -44.3,
      [
        [6, 2.6],
        [5.5, 6.7],
        [4.9, 10.4],
        [4.9, 14.6],
        [3.7, 11.8],
        [0, 20],
        [14, -2],
      ],
      [
        [4.5, 4],
        [6.5, 5],
        [3.5, 8.8],
        [5.5, 12.8],
        [0.9, 20],
        [14, 0],
      ],
    ],
  ],
  'tsunoshima-lighthouse': [
    '附属房屋在塔的一侧，拱龛之上外挑一圈平台，灯室收窄',
    [
      0,
      [
        [-5.5, 2],
        [2, 2],
        [2.5, 10],
        [2.9, 21.8],
        [1.5, 28],
        [0, 30],
      ],
      [
        [-5.5, 4.5],
        [5.5, 2],
        [3, 10],
        [3.4, 21.8],
        [2.8, 26],
        [1, 30],
      ],
    ],
  ],
  'tsumekizaki-lighthouse': [
    '混凝土基座、收分的塔身、外挑的平台与灯室',
    [
      0,
      [
        [2.1, 1],
        [1.5, 8],
        [2, 12.9],
        [0, 17.8],
      ],
      [
        [1.8, 8],
        [2, 11],
        [1.5, 15.2],
        [0.7, 17],
      ],
    ],
  ],
  'cape-reinga-lighthouse': [
    '八道扶壁上下张开，中间收细，外挑的回廊与十六边的灯室，西北面挂着太阳能板',
    [
      45,
      [
        [2.4, 1],
        [1.9, 3],
        [2.6, 5.7],
        [1.5, 9.5],
        [0, 12],
      ],
      [
        [2.4, 3],
        [2.6, 8],
        [2.9, 10],
        [1.5, 11],
      ],
    ],
  ],
  'nugget-point-lighthouse': [
    '矮塔的西北连着一间小屋，下面是台地，塔沿收进一圈是灯室',
    [
      120,
      [
        [2.3, 2],
        [6, 2],
        [-3.5, 0.5],
        [1.5, 7.4],
        [0, 10],
      ],
      [
        [6, 3.8],
        [3.5, 5],
        [-3.5, 2],
        [2.2, 6],
        [1.5, 9],
      ],
    ],
  ],
  'nugget-point-rocks': [
    '灯塔所在的山头最高，礁脊尽头的岩峰、主礁与外侧的几块彼此隔开',
    [
      45,
      [
        [-50, 70],
        [-112, 28],
        [-83, 28],
        [70, 15],
        [125, 12],
      ],
      [
        [-97, 28],
        [-60, 30],
        [-5, 45],
        [40, 14],
        [95, 15],
      ],
    ],
  ],
  'castlepoint-lighthouse': [
    '收分的圆塔脚下连着门廊，外挑的回廊上是灯室与圆顶',
    [
      119,
      [
        [4, 1.5],
        [2.4, 17.5],
        [1.4, 20],
        [0, 22],
      ],
      [
        [4, 3.3],
        [-4, 1.5],
        [2.4, 12],
        [2.4, 20],
        [1.6, 22.5],
      ],
    ],
  ],
  'castlepoint-reef': [
    '塔北的山头最高，礁脊往西南落到缺口，再升起一段',
    [
      218,
      [
        [-90, 38],
        [30, 20],
        [250, 28],
        [350, 12],
      ],
      [
        [-60, 51],
        [130, 28],
        [-200, 20],
        [395, 20],
      ],
    ],
  ],
  'cape-egmont-lighthouse': [
    '细长的铸铁塔，东边连着小屋与水箱，中间空着一段',
    [
      0,
      [
        [2.2, 1.5],
        [1.8, 12],
        [2.5, 15],
        [1.6, 18],
        [10, 2],
        [17.3, 1],
      ],
      [
        [2.8, 5],
        [2.3, 13],
        [2.45, 18],
        [1.7, 20.3],
        [13.5, 1],
        [17.3, 2.6],
      ],
    ],
  ],
  'waipapa-point-lighthouse': [
    '六面的木塔往上收，回廊宽出塔身，灯室透空',
    [
      0,
      [
        [3, 1.2],
        [2.4, 6],
        [3.5, 6.5],
        [2.3, 8.95],
        [1.4, 11.4],
      ],
      [
        [3.4, 3],
        [2.9, 5],
        [2.3, 8.45],
        [1.8, 10.3],
        [1.2, 12.6],
      ],
    ],
  ],
  'east-cape-lighthouse': [
    '粗短的铸铁塔，回廊挑出塔身，灯室有一圈斜撑，托着圆顶',
    [
      0,
      [
        [2, 1.5],
        [1.7, 6],
        [2.7, 7.62],
        [1.6, 9.2],
        [0, 13],
      ],
      [
        [2.6, 4],
        [3.2, 7.6],
        [2.4, 11],
        [1.5, 13.3],
      ],
    ],
  ],
  // 正对裂缝看去，左为北瓣，右为南瓣
  'split-apple-rock': [
    '圆石劈成两瓣，中间透空，右边隔着水面另有一块矮而圆的大石',
    [
      288,
      [
        [-3.4, 6.2],
        [-3.3, 3],
        [1, 3],
        [10.3, 1.5],
      ],
      [
        [-1.3, 5],
        [-1.1, 3.5],
        [5.5, 3],
        [10.3, 3.2],
      ],
    ],
  ],
  // 先从南面正对大门，再从东面看屋脊
  'church-good-shepherd': [
    '陡坡屋面的小石教堂，门的左侧立着透空的钟架，北山墙顶有十字架',
    [
      -17.1,
      [
        [0, 6.6],
        [-2.2, 5.7],
        [-2.6, 5],
        [-1.8, 5],
        [3, 2.6],
      ],
      [
        [-2.2, 5.2],
        [-1.4, 5.4],
        [2.5, 4.6],
        [-3.7, 2],
      ],
    ],
    [
      72.9,
      [
        [-4.9, 6],
        [0, 6],
        [4.9, 6.2],
      ],
      [
        [0, 6.5],
        [5.5, 5],
      ],
    ],
  ],
  // 由南向北看，左为崖脚附近的一颗，右为靠海的一列
  'moeraki-boulders': [
    '沙滩上的圆石一颗颗隆起，之间看得见海',
    [
      0,
      [
        [25.8, 1.4],
        [30.2, 0.7],
        [33, 0.8],
        [34.9, 1],
      ],
      [
        [27.2, 1.4],
        [28.5, 0.8],
        [34, 1.3],
        [38, 0.7],
      ],
    ],
  ],
  'cape-palliser-lighthouse': [
    '粗壮的塔身下是混凝土裙座，回廊外挑，灯室外另有一圈走道',
    [
      88,
      [
        [2.5, 1.5],
        [2.4, 11.28],
        [1.8, 13.17],
        [1.3, 14.3],
        [0, 17],
      ],
      [
        [3.3, 1.5],
        [2.6, 8],
        [2.4, 13.6],
        [1.6, 16.8],
      ],
    ],
  ],
  'cape-palliser-bluff': [
    '北高南低，灯塔的平台夹在两侧的岩壁之间，海边另有一座小岩峰',
    [
      0,
      [
        [32, 100],
        [0, 60],
        [-20, 50],
        [90, 50],
      ],
      [
        [0, 92],
        [-40, 60],
        [70, 85],
      ],
    ],
    [
      90,
      [
        [95, 102],
        [0, 60],
        [-78, 20],
      ],
      [
        [-30, 60],
        [0, 85],
        [-66, 22],
      ],
    ],
  ],
  // 横轴垂直于拱洞的走向
  wharariki: [
    '东岛南面两个拱洞贯通，中间立着石柱',
    [
      31,
      [
        [-13.9, 22],
        [-2, 6],
        [-13.9, 45],
      ],
      [
        [-13.9, 5],
        [-13.9, 9],
      ],
    ],
    [
      32,
      [
        [8.8, 20],
        [0, 6],
      ],
      [
        [8.8, 4],
        [8.8, 8],
      ],
    ],
  ],
  'tokyo-gate-bridge': [
    '两座主墩上各立一片桁架，跨中只剩一道箱梁，桥下可以通船',
    [
      41.4,
      [
        [0, 57],
        [148, 78.4],
        [-148, 78.4],
        [220, 10],
        [-220, 10],
        [300, 26.6],
        [-300, 26.6],
        [-600, 40],
      ],
      [
        [0, 30],
        [0, 70],
        [300, 12],
        [-300, 12],
        [300, 75],
        [-300, 75],
      ],
    ],
  ],
  'tadami-daiichi-bridge': [
    '上弦平直、下弦成拱，两片主桁往下张开，立在河边的墩上',
    [
      50.86,
      [
        [0, 26.8],
        [0, 21.8],
        [32, 16.2],
        [-32, 15.4],
        [56, 2],
        [-56, 2],
      ],
      [
        [0, 10],
        [32, 9],
        [-32, 9],
        [0, 33],
      ],
    ],
    [
      140.86,
      [
        [3.8, 22],
        [-3.8, 22],
        [5.8, 8],
        [-5.8, 8],
        [0, 1],
      ],
      [
        [6.3, 22],
        [-6.3, 22],
        [8.5, 8],
        [-8.5, 8],
      ],
    ],
  ],
  'cosmo-clock-21': [
    '细辐条撑着一圈吊舱，支腿向外张开，正中挂着大钟',
    [
      0,
      [
        [0, 62],
        [0, 111],
        [50, 62],
        [-50, 62],
        [0, 49.4],
        [0, 5],
      ],
      [
        [40, 100],
        [-40, 100],
        [54, 40],
        [36, 6],
        [-30, 6],
      ],
    ],
    [
      90,
      [
        [0, 111],
        [0, 62],
        [9.4, 49.4],
        [-9.4, 49.4],
      ],
      [
        [5, 100],
        [-5, 100],
        [14, 40],
        [-14, 40],
      ],
    ],
  ],
  'nagoya-tv-tower': [
    '四条塔脚之间是拱门，半高处两层玻璃盒，西侧另立电梯楼',
    [
      0,
      [
        [0, 170],
        [0, 60],
        [15.5, 22],
        [-15.5, 22],
        [7.2, 91],
        [-23, 20],
      ],
      [
        [0, 4],
        [6, 4],
        [20, 22],
        [9, 60],
        [9, 104],
        [4, 150],
        [-23, 35],
      ],
    ],
    [
      90,
      [
        [0, 170],
        [0, 60],
        [15.5, 22],
        [-15.5, 22],
        [-22, 20],
      ],
      [
        [22, 20],
        [9, 60],
        [4, 150],
      ],
    ],
  ],
  // 横轴沿桥，南在右
  'nusamai-bridge': [
    '三跨箱梁，两墩之上各立两尊铜像：「春」垂手，「冬」双手举过头顶，「夏」拽着辫梢',
    [
      0,
      [
        [0, 4],
        [-27, 3],
        [27, 3],
        [63.42, 10],
        [-63.42, 10],
        [50.2, 12],
        [-27.5, 9],
        [-26.55, 8.1],
        [27.5, 9],
        [27, 8],
      ],
      [
        [0, 2],
        [44, 1],
        [-44, 1],
        [10, 8],
        [57, 8],
        [-27.28, 9],
        [-26.65, 8.1],
        [27.2, 9],
        [26.97, 7.5],
      ],
    ],
  ],
  'toyokoro-harunire': [
    '西北侧伸出一根低枝，树冠偏向西南；树冠以下只有树干',
    [
      -232,
      [
        [0, 1],
        [0, 15],
        [12, 6],
        [-10, 5],
      ],
      [
        [-3, 1],
        [3, 1],
        [-9, 15],
        [10, 15],
        [13.5, 10],
      ],
    ],
    [
      -121.3,
      [
        [0, 1],
        [13, 10],
        [-9, 10],
      ],
      [
        [-3, 1],
        [3, 1],
        [-11, 13],
        [15.5, 10],
      ],
    ],
  ],
};

it.each(Object.entries(FEATURES))('%s 的外形特征', (id, [, ...probes]) => {
  const { yawDegrees } = recipeOf(id);
  for (const [turn, solid, open] of probes) {
    const isSolid = outlineOf(shapeOf(id), Number.isNaN(turn) ? 90 : yawDegrees + turn);
    expect(solid.filter((point) => !isSolid(point))).toEqual([]);
    expect(open.filter(isSolid)).toEqual([]);
  }
});

/** 地图上四周的建筑，坐标以地标为原点，出自 © OpenStreetMap 贡献者（ODbL）。replaced 为应当去掉的 */
it.each(Object.entries(neighbors))('%s 代替地图上的同一座，留下邻楼', (id, buildings) => {
  const [footprints, trimmings] = [new Footprints(), new Trimmings()];
  const landmark = LANDMARKS.find((one) => one.id === id) as Landmark;
  for (const plot of footprintOf(landmark, shapeOf(id).positions)) {
    footprints.fill(plot, 0);
    trimmings.add(plot, 0);
  }
  for (const { heightM, replaced, outline } of buildings) {
    const ring = Array.from({ length: outline.length / 2 }, (_, i) => ({
      x: outline[2 * i],
      y: outline[2 * i + 1],
    }));
    const covered = footprints.replacing(ring) !== null || trimmings.has(ring);
    expect(covered, `${heightM} m 高的一栋`).toBe(replaced);
  }
});
