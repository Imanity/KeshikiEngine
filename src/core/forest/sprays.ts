import { randomizer } from '../math/random.ts';

/** 枝叶的贴图：每格四个数，依次为叶（255）或枝（0）、亮度、不用、不透明度 */
export const SPRAYS = ['needles', 'leaves', 'twigs', 'sprig'] as const;
export type Spray = (typeof SPRAYS)[number];

/** 空白处的颜色：缩小后边缘与它混合，因此取叶子的平均，不能是黑的 */
const BLANK = {
  needles: [255, 150, 128, 0],
  leaves: [255, 150, 128, 0],
  twigs: [0, 150, 128, 0],
  sprig: [255, 150, 128, 0],
};

/** 一笔：由一点到另一点，中间最宽 */
interface Stroke {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  /** 两端收尖的程度：0 为一样宽，1 为椭圆 */
  pointed: number;
  leaf: boolean;
  /** 0–1 */
  bright: number;
}

class Painter {
  readonly pixels;

  constructor(
    spray: Spray,
    private readonly size: number,
  ) {
    this.pixels = new Uint8Array(4 * size * size);
    for (let i = 0; i < size * size; i++) this.pixels.set(BLANK[spray], 4 * i);
  }

  /** 位置与尺寸以贴图的边长为 1 */
  draw({ x, y, angle, length, width, pointed, leaf, bright }: Stroke) {
    const { size, pixels } = this;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [tipX, tipY] = [x + length * cos, y + length * sin];
    const span = (a: number, b: number) => [
      Math.max(0, Math.floor((Math.min(a, b) - width) * size)),
      Math.min(size - 1, Math.ceil((Math.max(a, b) + width) * size)),
    ];
    const [[left, right], [top, bottom]] = [span(x, tipX), span(y, tipY)];
    for (let row = top; row <= bottom; row++)
      for (let column = left; column <= right; column++) {
        const [dx, dy] = [(column + 0.5) / size - x, (row + 0.5) / size - y];
        const along = (dx * cos + dy * sin) / length;
        if (along < 0 || along > 1) continue;
        const aside = Math.abs(dy * cos - dx * sin);
        const half = (width / 2) * (1 - pointed * (2 * along - 1) ** 2);
        const cover = Math.min(1, Math.max(0, (half - aside) * size + 0.5));
        if (cover === 0) continue;
        const at = 4 * (row * size + column);
        // 叶脉两侧略有明暗
        const tone = 255 * bright * (leaf && dy * cos > dx * sin ? 0.88 : 1);
        [leaf ? 255 : 0, tone].forEach((value, c) => {
          pixels[at + c] += (value - pixels[at + c]) * cover;
        });
        pixels[at + 3] = Math.max(pixels[at + 3], 255 * cover);
      }
  }
}

/** 一根针叶枝：由左边的中点伸向右边，小枝向两侧斜出，针叶密布其上 */
function drawNeedles(painter: Painter, random: () => number) {
  const needles = (x: number, y: number, angle: number, length: number) => {
    const count = Math.round(length * 260);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const side = i % 2 === 0 ? 1 : -1;
      painter.draw({
        x: x + t * length * Math.cos(angle),
        y: y + t * length * Math.sin(angle),
        angle: angle + side * (0.7 + 0.35 * random()),
        length: 0.032 + 0.016 * random(),
        width: 0.0065,
        pointed: 0.6,
        leaf: true,
        bright: 0.42 + 0.5 * random(),
      });
    }
  };
  painter.draw({
    x: 0,
    y: 0.5,
    angle: 0,
    length: 0.96,
    width: 0.012,
    pointed: 0.3,
    leaf: false,
    bright: 0.6,
  });
  for (let i = 0; i < 26; i++) {
    const t = 0.05 + 0.9 * (i / 26);
    const side = i % 2 === 0 ? 1 : -1;
    const angle = side * (0.75 + 0.3 * random());
    const length =
      (0.46 * (1 - t) ** 0.65 + 0.05) * (0.75 + 0.3 * random()) * Math.min(1, 0.5 + 2 * t);
    painter.draw({
      x: t,
      y: 0.5,
      angle,
      length,
      width: 0.006,
      pointed: 0.3,
      leaf: false,
      bright: 0.6,
    });
    needles(t, 0.5, angle, length);
  }
  needles(0.05, 0.5, 0, 0.9);
}

/** 由一点向四周分叉的细枝；返回枝头 */
function drawTwigs(painter: Painter, random: () => number, bright: number) {
  const tips: { x: number; y: number; angle: number }[] = [];
  const branch = (x: number, y: number, angle: number, length: number, width: number) => {
    painter.draw({ x, y, angle, length, width, pointed: 0.15, leaf: false, bright });
    const [tipX, tipY] = [x + length * Math.cos(angle), y + length * Math.sin(angle)];
    tips.push({ x: tipX, y: tipY, angle });
    if (length < 0.05) return;
    for (const turn of [0.45, -0.5, 0.08])
      if (random() < 0.85)
        branch(
          tipX,
          tipY,
          angle + turn + 0.4 * (random() - 0.5),
          length * (0.62 + 0.2 * random()),
          0.7 * width,
        );
  };
  for (let i = 0; i < 7; i++)
    branch(0.5, 0.5, (2 * Math.PI * (i + 0.6 * random())) / 7, 0.13 + 0.03 * random(), 0.011);
  return tips;
}

/** 一簇叶子：长在细枝上，越靠外越疏 */
function drawLeaves(painter: Painter, random: () => number) {
  const tips = drawTwigs(painter, random, 0.5);
  for (let i = 0; i < 620; i++) {
    const { x, y } = tips[Math.floor(random() * tips.length)];
    const around = 2 * Math.PI * random();
    const away = 0.05 * Math.sqrt(random());
    const [atX, atY] = [x + away * Math.cos(around), y + away * Math.sin(around)];
    // 不越出贴图的边缘
    if (Math.hypot(atX - 0.5, atY - 0.5) > 0.43) continue;
    painter.draw({
      x: atX,
      y: atY,
      angle: 2 * Math.PI * random(),
      length: 0.045 + 0.02 * random(),
      width: 0.024 + 0.008 * random(),
      pointed: 1,
      leaf: true,
      bright: 0.38 + 0.55 * random(),
    });
  }
}

/**
 * 榆树的一枝：由左边的中点伸向右边，小枝左右交替，长短不一，叶子在小枝两侧各排成一列。
 * 小枝之间须留出空当：离远后贴图缩小，挤在一起会糊成一片，看着像一张巨大的叶子。
 */
function drawSprig(painter: Painter, random: () => number) {
  const twig = (x: number, y: number, angle: number, length: number, bare: number) => {
    painter.draw({ x, y, angle, length, width: 0.008, pointed: 0.2, leaf: false, bright: 0.5 });
    const count = Math.max(2, Math.round((length * (1 - bare)) / 0.036));
    for (let i = 0; i <= count; i++) {
      if (random() < 0.12) continue;
      const t = bare + (1 - bare) * (i / count);
      const side = i === count ? 0 : i % 2 === 0 ? 1 : -1;
      painter.draw({
        x: x + t * length * Math.cos(angle),
        y: y + t * length * Math.sin(angle),
        angle: angle + side * (0.7 + 0.4 * random()),
        length: 0.066 + 0.036 * random(),
        width: 0.037 + 0.015 * random(),
        pointed: 1,
        leaf: true,
        bright: 0.4 + 0.5 * random(),
      });
    }
  };
  twig(0, 0.5, 0, 0.9, 0.55);
  const TWIGS = 8;
  for (let i = 0; i < TWIGS; i++) {
    const t = 0.1 + 0.75 * ((i + 0.6 * random()) / TWIGS);
    const side = i % 2 === 0 ? 1 : -1;
    const length = (0.24 + 0.32 * random()) * (1 - 0.45 * t);
    twig(t, 0.5, side * (0.6 + 0.5 * random()), length, 0.3);
  }
}

export function drawSpray(spray: Spray, size: number) {
  const painter = new Painter(spray, size);
  const random = randomizer(17);
  if (spray === 'needles') drawNeedles(painter, random);
  else if (spray === 'leaves') drawLeaves(painter, random);
  else if (spray === 'sprig') drawSprig(painter, random);
  else drawTwigs(painter, random, 0.6);
  return painter.pixels;
}
