"""方形木塔共用的构件：按朝向定位的板与梁、层层出挑的屋檐、斗栱、勾栏与相轮。尺寸由各塔的脚本给出。"""

from math import cos, pi, sin
from typing import NamedTuple

from landmark_blender import outward, point

# ---- 按朝向定位：face 为一面墙向外的方位角 ----


def around(front):
    """自正面起逆时针数的四面。"""
    return [front, front - 90, front - 180, front - 270]


def at(face, right, ahead, z):
    """正对着 face 一面看：向右 right、离塔轴 ahead、高 z。"""
    return outward(face - 90) * right + outward(face) * ahead + point(0, 0, z)


def quad(part, *corners, smooth=False):
    k = len(part.v)
    part.v.extend(corners)
    part.face(*range(k, k + 4), smooth=smooth)


def panel(part, face, left, right, low, high, ahead):
    """贴在墙面上的一块板，只有正面。"""
    quad(part, at(face, left, ahead, low), at(face, right, ahead, low), at(face, right, ahead, high), at(face, left, ahead, high))


def bar(part, face, left, right, low, high, ahead, depth):
    """突出墙面的横梁或立柱，外表面离塔轴 ahead。"""
    middle = at(face, (left + right) / 2, ahead - depth / 2, 0)
    part.block(middle, outward(face), right - left, depth, low, high)


def sheet(part, face, across, rows, place, under=False):
    """一面坡：place(s, t) 给出 (离塔轴, 高度)，s 从左 -1 到右 1，t 从檐口 0 到里 1；两侧以 45° 与邻面相接。"""
    k = len(part.v)
    for j in range(rows + 1):
        for i in range(across + 1):
            s = -1 + 2 * i / across
            ahead, z = place(s, j / rows)
            part.v.append(at(face, s * ahead, ahead, z))
    for j in range(rows):
        for i in range(across):
            a = k + j * (across + 1) + i
            loop = (a, a + 1, a + across + 2, a + across + 1)
            part.face(*(reversed(loop) if under else loop), smooth=True)


def beam(part, points, side, thick, tall, ends=False):
    """沿折线的方木，points 为顶面的中线；ends 决定是否封住两端。"""
    k = len(part.v)
    for p in points:
        for across, drop in ((-1, 0), (-1, tall), (1, tall), (1, 0)):
            part.v.append(p + side * (across * thick / 2) - point(0, 0, drop))
    for n in range(len(points) - 1):
        a, b = k + 4 * n, k + 4 * n + 4
        for i, j in ((0, 1), (1, 2), (2, 3), (3, 0)) if ends else ((0, 1), (1, 2), (2, 3)):
            part.face(a + i, b + i, b + j, a + j)
    if ends:
        last = k + 4 * (len(points) - 1)
        part.face(k, k + 1, k + 2, k + 3)
        part.face(last + 3, last + 2, last + 1, last)


def bell(part, hang, size=1):
    """檐角的风铎，挂在 hang 处。"""
    ring = [(0.085, -0.20), (0.075, -0.17), (0.055, -0.05), (0.02, 0), (0.0, 0.06)]
    k = len(part.v)
    for r, z in ring:
        part.v.extend(hang + point(r * size, pi * i / 4, z * size) for i in range(8))
    for j in range(len(ring) - 1):
        for i in range(8):
            a, b = k + 8 * j + i, k + 8 * j + (i + 1) % 8
            part.face(a, b, b + 8, a + 8, smooth=True)


def railing(part, face, half, levels, over, posts, low, high):
    """勾栏的一面：levels 为各道横木的（高度，粗细），两端伸出转角 over；posts 为小柱的位置。"""
    for z, thick in levels:
        part.tube(at(face, -half - over, half, z), at(face, half + over, half, z), thick / 2, 6)
    for u in posts:
        bar(part, face, u - 0.03, u + 0.03, low, high, half + 0.02, 0.05)


# ---- 双层椽的屋檐 ----


class Eave(NamedTuple):
    """一层屋檐。高度都从地面算起。"""

    half: float  # 檐口的半宽
    middle: float  # 檐口正中的高度
    corner: float  # 檐角的高度
    inner: float  # 屋面上端的半宽
    top: float  # 屋面上端的高度
    purlin: float  # 挑檐桁离塔轴的距离


class Timber(NamedTuple):
    """屋檐的做法，一座塔各层相同。"""

    power: float  # 檐口曲线的指数，越大越集中在檐角
    sag: float  # 屋面下凹的程度
    edge: float  # 檐口到飞椽头的退进
    drop: float  # 檐口到飞椽顶面的高差
    fly: float  # 飞椽伸出的长度
    step: float  # 椽距
    wide: float  # 椽宽
    tall: float  # 椽高


def lift(eave, timber, s):
    return (eave.corner - eave.middle) * min(1, abs(s)) ** timber.power


def surface(eave, timber, right, ahead):
    """屋面上一点的高度。"""
    t = (eave.half - ahead) / (eave.half - eave.inner)
    rise = eave.top - eave.middle
    return eave.middle + lift(eave, timber, right / ahead) * (1 - t) ** 2 + rise * (t - timber.sag * t * (1 - t))


def covering(part, face, eave, timber, across=28, rows=6):
    def place(s, t):
        ahead = eave.half + (eave.inner - eave.half) * t
        return ahead, surface(eave, timber, s * ahead, ahead)

    sheet(part, face, across, rows, place)


def rim(part, face, eave, timber, upper, lower, across=28):
    """檐口的一道侧缘：upper、lower 为（退进，低于檐口）。"""

    def place(s, t):
        inset, drop = upper if t else lower
        return eave.half - inset, eave.middle + lift(eave, timber, s) - drop

    sheet(part, face, across, 1, place)


def runs(eave, timber):
    """飞椽与檐椽的两端：离塔轴、顶面高度、随檐角翘起的比例。"""
    outer, joint = eave.half - timber.edge, eave.half - timber.edge - timber.fly
    high = eave.middle - timber.drop
    step = high + 0.13 * timber.fly
    base = step - timber.tall * 0.8
    return ((outer, high, 1.0), (joint, step, 0.45)), ((joint, base, 0.45), (eave.purlin, base + 0.18 * (joint - eave.purlin), 0.0))


def bearing(eave, timber):
    """挑檐桁顶面的高度，正好托住檐椽。"""
    return runs(eave, timber)[1][1][1] - timber.tall


def rafters(wood, boards, tips, face, eave, timber):
    """飞椽、檐椽、它们之上的望板与椽头。椽都与墙面垂直，靠近檐角的止于角梁。"""
    flying, base = runs(eave, timber)
    outer, joint = flying[0][0], base[0][0]

    def height(run, right, ahead):
        (a, za, ka), (b, zb, kb) = run
        q = (a - ahead) / (a - b)
        return za + (zb - za) * q + (ka + (kb - ka) * q) * lift(eave, timber, right / ahead)

    for run in (flying, base):
        far, near = run[0][0], run[1][0]
        sheet(boards, face, 24, 1, lambda s, t, run=run, far=far, near=near: (far + (near - far) * t, height(run, s * (far + (near - far) * t), far + (near - far) * t)), under=True)
    sheet(wood, face, 24, 1, lambda s, t: (joint, height(flying if t else base, s * joint, joint)))
    count = int(2 * outer / timber.step)
    for n in range(count):
        right = (n - (count - 1) / 2) * timber.step
        for run in (flying, base):
            far = run[0][0] + 0.03
            near = max(run[1][0], abs(right) + 0.05)
            if far - near < 0.12:
                continue
            line = [at(face, right, ahead, height(run, right, ahead) + 0.01) for ahead in (far, near)]
            beam(wood, line, outward(face - 90), timber.wide, timber.tall)
            z = line[0].z
            panel(tips, face, right - timber.wide / 2, right + timber.wide / 2, z - timber.tall, z, far + 0.004)
    # 角梁：沿对角线分上下两层
    toward, side = outward(face + 45), outward(face - 45)
    for run, wide, tall in ((flying, 0.20, 0.24), (base, 0.24, 0.30)):
        far, near = run[0][0] + 0.10, run[1][0]
        line = [toward * (ahead * 2**0.5) + point(0, 0, height(run, ahead, ahead)) for ahead in (far, near)]
        beam(wood, line, side, wide, tall, ends=True)
        head = line[0]
        quad(tips, *(head + toward * 0.004 + side * (u * wide / 2) - point(0, 0, d) for u, d in ((-1, tall), (1, tall), (1, 0), (-1, 0))))
    return toward * ((outer - 0.45) * 2**0.5) + point(0, 0, height(flying, outer - 0.45, outer - 0.45) - 0.24)


# ---- 斗栱 ----


def brackets(wood, tips, face, body, low, purlin, high, columns, tails=0.0, steps=3):
    """一面的斗栱：从坐斗 low 起逐跳伸出，托住离塔轴 purlin、顶面高 high 的挑檐桁。tails 为尾垂木伸出的长度，0 表示没有。"""
    size = (high - low) / 1.35
    rise = (high - 0.20 * size - low - 0.20 * size) / steps
    reach = purlin - body

    def arms(place, u):
        """place(right, ahead) 把一组斗栱的坐标换到塔上；u 为该组的中线。"""
        for k in range(1, steps + 1):
            z = low + 0.20 * size + rise * (k - 1)
            out = body + reach * k / steps
            place(u, out + 0.14, z, z + 0.46 * rise, 0.19 * size, reach * k / steps + 0.29)
            # 横栱与上面的三个小斗
            bar(wood, face, u - 0.46 * size, u + 0.46 * size, z + 0.46 * rise, z + 0.78 * rise, out + 0.09, 0.18)
            for o in (-0.38, 0, 0.38):
                bar(wood, face, u + (o - 0.12) * size, u + (o + 0.12) * size, z + 0.76 * rise, z + rise, out + 0.13, 0.26)

    def straight(u, ahead, z0, z1, wide, depth):
        bar(wood, face, u - wide / 2, u + wide / 2, z0, z1, ahead, depth)
        panel(tips, face, u - wide / 2, u + wide / 2, z0, z1, ahead + 0.004)

    for u in columns:
        bar(wood, face, u - 0.23 * size, u + 0.23 * size, low, low + 0.20 * size, body + 0.20, 0.44)
        arms(straight, u)
        if tails:
            tail(wood, tips, at(face, u, 0, 0), outward(face), outward(face - 90), body, purlin + tails, high - 0.42 * size, size)
    # 转角：沿对角线再出两根尾垂木与一列华栱
    toward, side = outward(face + 45), outward(face - 45)
    for k in range(1, steps + 1):
        z = low + 0.20 * size + rise * (k - 1)
        out = (body + reach * k / steps) * 2**0.5
        beam(wood, [toward * (out + 0.16) + point(0, 0, z + 0.45 * rise), toward * (body * 2**0.5 - 0.3) + point(0, 0, z + 0.45 * rise)], side, 0.22 * size, 0.46 * rise, ends=True)
    if tails:
        for n, extra in enumerate((0.55 * tails, 1.25 * tails)):
            tail(wood, tips, point(0, 0, 0), toward, side, body * 2**0.5, purlin * 2**0.5 + extra, high - (0.62 - 0.36 * n) * size, size * 1.15)
    # 挑檐桁在转角交叉伸出；墙上与外跳上各有一道通长的枋
    bar(wood, face, -purlin - 0.35, purlin + 0.35, high - 0.20 * size, high, purlin + 0.09, 0.18)
    bar(wood, face, -body - 0.1, body + 0.1, low + 0.66 * (high - low), high, body + 0.06, 0.14)


def tail(wood, tips, origin, toward, side, near, far, z, size):
    """尾垂木：向外下斜，z 为外端顶面的高度。"""
    wide, tall = 0.20 * size, 0.27 * size
    head = origin + toward * far + point(0, 0, z)
    beam(wood, [head, origin + toward * near + point(0, 0, z + 0.36 * (far - near))], side, wide, tall, ends=True)
    quad(tips, *(head + toward * 0.004 + side * (u * wide / 2) - point(0, 0, d) for u, d in ((-1, tall), (1, tall), (1, 0), (-1, 0))))


# ---- 相轮 ----


def petals(part, count, shape):
    """请花：一圈向外翻卷的花瓣，shape 为各处的（半径，高度，半宽）。正反两面各用一套顶点，免得法线互相抵消。"""
    for i in range(count):
        a = 2 * pi * i / count
        petal = []
        for r, z, w in shape:
            middle, across = point(r, a, z), point(w, a + pi / 2, 0)
            petal.append((middle - across, middle + across))
        for (a0, a1), (b0, b1) in zip(petal, petal[1:]):
            quad(part, a0, a1, b1, b0)
            quad(part, b0, b1, a1, a0)


def orb(part, low, high, r):
    """龙车与宝珠：上端略尖的圆球。"""
    part.shell([(0.05, low - 0.04), (0.08, low), *((r * sin(pi * (0.22 + 0.68 * q / 6)), low + (high - low) * (1 - cos(pi * (0.22 + 0.68 * q / 6))) / 2) for q in range(7)), (0.03, high)], 16)


def ring(part, r, low, high, thick, hub, spokes=4):
    """相轮的一环：略向上收的圆箍与辐条。"""
    part.shell([(r - thick, low), (r, low), (r - 0.02, high), (r - 0.02 - thick, high)], 20, close=True)
    for i in range(spokes):
        a = 2 * pi * i / spokes
        part.tube(point(hub, a, (low + high) / 2), point(r - thick, a, (low + high) / 2), 0.025, 5, cap=False)
