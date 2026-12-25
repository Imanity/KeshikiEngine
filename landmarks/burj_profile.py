"""哈利法塔米制简化截面。+X 指东北翼，逆时针每 60° 一条控制轴。"""

from cmath import rect
from math import pi

HEIGHT = 828
# (控制轴, 该段外端半径, 退台顶高)。从裙房开始，每条轴独立退台。
WINGS = {
    2: (73, 156, 268, 398),
    0: (102, 192, 307, 452),
    4: (129, 228, 351, 514),
}
STEPS = [
    (axis, r, z)
    for axis, levels in WINGS.items()
    for r, z in zip((62, 52.5, 43.5, 34.5, 25.5), (35, *levels), strict=True)
]
# 上段的两组三角形交替退台。
STEPS += [
    (axis, r, z)
    for axes, r, levels in (
        ((1, 5, 3), 18.3, (535, 554, 572)),
        ((0, 4, 2), 15.5, (592, 612, 632)),
        ((1, 5, 3), 10.9, (632, 632, 632)),
    )
    for axis, z in zip(axes, levels, strict=True)
]
# 最后几段短翼在两个方向的照片中并不等宽。按 +X 起每隔 60° 记录一次径向支撑。
for top, section in (
    (651, (9.3, 10.9, 8, 9.9, 6.3, 9.5)),
    (670, (7.6, 7.2, 6, 9.9, 6.3, 8)),
    (690, (5.6, 7.2, 6, 9.9, 6.3, 5)),
    (710, (5.6, 7.2, 4, 6.1, 3.1, 4)),
    (730, (3.6, 2.4, 2, 6.1, 3.1, 2.6)),
    (749, (2.25, 2.4, 2, 6.1, 2.1, 1.9)),
    (768, (2.25, 2.4, 1.7, 1.8, 1.5, 1.9)),
):
    STEPS.extend((axis, radius, top) for axis, radius in enumerate(section))
LEVELS = sorted({z for _, _, z in STEPS})
# 翼尖到下一翼根的弧线。半宽朝核心加大，端部弧线留尖角。
SHOULDERS = {
    62: (47, 8.6),
    52.5: (37.5, 10.1),
    43.5: (28.5, 11.3),
    34.5: (19.3, 12.6),
    25.5: (9.15, 18.3 * 3**0.5 / 2),
}


def radii(z):
    return [max([1.05] + [r for a, r, h in STEPS if a == j and h > z]) for j in range(6)]


def bezier(a, b, c, n):
    return [(1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c for t in (k / n for k in range(n))]


def flank(r):
    """从翼尖沿逆时针方向，到相邻的核心轴，包含起点，省略终点。"""
    line = []
    start = r
    for radius, (x, y) in SHOULDERS.items():
        if radius > r:
            continue
        # 内侧各瓣只露出圆弧末段，其余被外侧的翼遮住。
        control = radius - 5.4 + 1j * (y + 1.4) if radius == r else radius - 10 + 1j * (start.imag + 2.0)
        line.extend(bezier(start, control, x + 1j * y, 8 if radius == r else 4))
        start = x + 1j * y
    return line


def outline(z):
    """每段按正序输出。边界不重复顶点，在尖角处保留硬法线。"""
    rr = radii(z)
    line = []
    for k, r in enumerate(rr):
        s = rr[(k + 1) % 6]
        b = rect(s, pi / 3)
        if r in SHOULDERS:
            arc = flank(r)
        elif s in SHOULDERS:
            arc = [r] + [rect(1, pi / 3) * p.conjugate() for p in flank(s)[:0:-1]]
        else:
            mid = (r + b) * 0.5
            arc = bezier(r, mid * 1.16, b, 6)
        line.extend(p * rect(1, k * pi / 3) for p in arc)
    return line
