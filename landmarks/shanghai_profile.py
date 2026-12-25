"""上海中心的米制外幕墙剖面。Tamatamatori，CC BY 4.0。"""

from cmath import exp
from itertools import pairwise
from math import asin, pi, radians, sqrt, tan

# 45 m 基准面，三段大弧分别与三个小圆角内切。
R, D, CORNER = 88.38, 47.565, 19.453
OFFSET = sqrt((R - CORNER) ** 2 - 0.75 * D**2) - D / 2
HALF = asin(sqrt(0.75) * D / (R - CORNER))
TURN = 2 * pi / 3
HEIGHT = 632
# 分区楼面标高。两条横向分隔带之间的中点按低于上一楼面 5.5 m 估计。
FLOORS = (37.95, 103.65, 173.85, 244.05, 318.75, 393.4, 470, 546.6, 599.2)
BELTS = tuple(z - 5.5 for z in FLOORS[1:-1])


def section():
    # 以圆弧端点为公共节点，保持转角两侧相切。
    cut = radians(17)
    for k in range(4):
        angle = TURN * k
        a, b = (cut if k == 0 else -HALF), (-cut if k == 3 else HALF)
        n = 6 if k in (0, 3) else 12
        for j in range(n):
            yield OFFSET * exp(1j * angle) + CORNER * exp(1j * (angle + a + (b - a) * j / n))
        if k == 3:
            tip = OFFSET + CORNER * exp(1j * b)
            yield tip
            yield complex(tip.real - abs(tip.imag) / tan(radians(95 / 2)))
        else:
            for j in range(20):
                a = angle + HALF + (TURN - 2 * HALF) * j / 20
                yield R * exp(1j * a) - D * exp(1j * (angle + TURN / 2))


PLAN = tuple(section())


def transform(z):
    return 0.55 ** ((z - 45) / (HEIGHT - 45)) * exp(-1j * TURN * z / HEIGHT)


def roof(index):
    # 斜切鳍片在西北侧达到最高点。节点沿玻璃弧长近似设置，留出低侧开口。
    knots = [
        (0, 631.7),
        (3, 632),
        (11, 631.35),
        (24, 628),
        (36, 622),
        (47, 614.8),
        (65, 606),
        (82, 601),
        (97, 599.2),
    ]
    for (i, a), (j, b) in pairwise(knots):
        if i <= index <= j:
            return a + (b - a) * (index - i) / (j - i)
    raise IndexError(index)
