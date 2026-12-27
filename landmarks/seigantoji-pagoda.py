"""那智山青岸渡寺三重塔：朱漆的三重塔立在一层台座楼上。各层尺寸由五张照片联合求解，高度从塔前的平台算起。"""

from math import cos, pi, sin

from landmark_blender import Part, export_model, material, outward, point
from pagoda import Eave, Timber, around, at, bar, beam, bearing, bell, brackets, covering, orb, panel, petals, quad, rafters, railing, rim, ring, sheet

# 正面朝东南，对着石阶
FRONT = 134.3
FACES = around(FRONT)
SUNK = -6.0
TIMBER = Timber(power=2.4, sag=0.30, edge=0.12, drop=0.34, fly=0.80, step=0.21, wide=0.075, tall=0.085)
# 自下而上：屋檐，塔身的半宽，坐斗底面的高度，楼板的高度
STOREYS = [
    (Eave(5.777, 6.56, 6.995, 2.70, 7.49, 4.25), 2.95, 5.38, 2.77),
    (Eave(5.031, 10.27, 10.610, 2.45, 10.97, 3.60), 2.38, 9.00, 7.91),
    (Eave(5.060, 14.42, 14.910, 0.84, 17.03, 3.40), 2.08, 13.39, 11.42),
]
BASE = 4.69

copper = material("铜板屋面", (0.235, 0.31, 0.285))
patina = material("檐口的铜板", (0.050, 0.072, 0.062))
red = material("朱漆", (0.56, 0.062, 0.020))
orange = material("勾栏的橙漆", (0.66, 0.165, 0.038))
deep = material("望板与椽", (0.42, 0.058, 0.016))
white = material("白墙与椽头", (0.76, 0.74, 0.68))
cream = material("平座底面与斗栱间的白壁", (0.76, 0.66, 0.50))
lattice = material("连子窗", (0.40, 0.42, 0.13))
dark = material("门洞与窗洞", (0.025, 0.020, 0.018))
bronze = material("相轮", (0.070, 0.092, 0.080))
gold = material("鎏金", (0.60, 0.40, 0.085))
stone = material("石阶与平台", (0.20, 0.18, 0.145))
rubble = material("石垣", (0.060, 0.056, 0.040))

roofs, edges, frame, rails, under, whites, creams, grilles, holes, bells, golds = (Part() for _ in range(11))


def box(part, half, low, high):
    part.block(point(0, 0, 0), outward(FRONT), 2 * half, 2 * half, low, high)


def columns(face, places, half, r, low, high):
    for u in places:
        foot = at(face, u, half - r, 0)
        frame.tube(foot + point(0, 0, low), foot + point(0, 0, high), r, 12, cap=False)


def window(face, left, right, low, high, ahead):
    """白边里的连子窗。"""
    panel(whites, face, left - 0.13, right + 0.13, low, high, ahead)
    panel(holes, face, left, right, low + 0.04, high, ahead + 0.004)
    count = max(5, round((right - left) / 0.09))
    for n in range(count):
        u = left + (right - left) * (n + 0.5) / count
        bar(grilles, face, u - 0.026, u + 0.026, low + 0.04, high, ahead + 0.05, 0.045)


def doorway(face, half, leaf, low, high, ahead):
    """敞开的门洞，两旁是打开的朱漆门扇。"""
    panel(holes, face, -half, half, low, high, ahead)
    for sign in (-1, 1):
        left, right = sorted((sign * half, sign * (half + leaf)))
        bar(frame, face, left, right, low, high, ahead + 0.10, 0.06)


def screen(face, half, low, high, ahead):
    """门洞左半的白色格扇。"""
    for n in range(4):
        u = -half + half * n / 3
        bar(whites, face, u - 0.02, u + 0.02, low, high, ahead, 0.03)
    rows = round((high - low) / 0.3)
    for n in range(rows + 1):
        z = low + (high - low) * n / rows
        bar(whites, face, -half, 0, z - 0.018, z + 0.018, ahead, 0.03)


def storey(level):
    """塔身一层：四根圆柱分作三间，当中开门，两旁连子窗，柱头上是斗栱。"""
    eave, body, low, floor = STOREYS[level]
    high = bearing(eave, TIMBER)
    r = 0.17 - 0.015 * level
    inner = 0.435 * body
    skin = body - 0.16
    box(frame, body - 0.24, floor - 0.2, high)
    for face in FACES:
        columns(face, (-body + r, -inner, inner), body, r, floor, low - 0.14)
        for a, b, proud in ((low - 0.14, low, 0.11), (low - 0.28, low - 0.15, 0.0), (low - 0.46, low - 0.30, 0.05), (floor, floor + 0.16, 0.05)):
            bar(frame, face, -body - proud, body + proud, a, b, body + proud, 0.16 + proud)
        top, sill = low - 0.46, floor + 0.49 * (low - 0.46 - floor)
        for sign in (-1, 1):
            left, right = sorted((sign * (inner + r), sign * (body - 2 * r)))
            bar(frame, face, left, right, sill - 0.16, sill, body, 0.12)
            panel(whites, face, left, right, floor + 0.16, sill - 0.16, skin + 0.02)
            window(face, left + 0.13, right - 0.13, sill, top, skin + 0.02)
        doorway(face, 0.275 * body, inner - r - 0.275 * body, floor + 0.16, top - 0.08, skin + 0.02)
        screen(face, 0.275 * body, floor + 0.16, top - 0.08, skin + 0.05)
        # 斗栱之间的白壁与间斗束
        panel(creams, face, -body + 0.1, body - 0.1, low, low + 0.60 * (high - low), body - 0.03)
        for u in (-(body + inner) / 2 + 0.05, 0, (body + inner) / 2 - 0.05):
            bar(frame, face, u - 0.05, u + 0.05, low, low + 0.34 * (high - low), body + 0.01, 0.06)
            bar(frame, face, u - 0.12, u + 0.12, low + 0.34 * (high - low), low + 0.50 * (high - low), body + 0.05, 0.12)
        brackets(frame, whites, face, body, low, eave.purlin, high, (-body + r, -inner, inner, body - r))
        quad(under, *(at(face, s * a, a, high - 0.03) for s, a in ((-1, eave.purlin), (-1, body), (1, body), (1, eave.purlin))))


def deck(half, bottom, floor, reach):
    """平座：楼板的边梁与白色的底面，由墙上斜出的托梁承着；reach 为墙面离塔轴的距离。"""
    for face in FACES:
        bar(rails, face, -half, half, floor - 0.17, floor, half, 0.30)
        bar(rails, face, -half + 0.08, half - 0.08, floor - 0.32, floor - 0.17, half - 0.08, 0.20)
        sheet(creams, face, 1, 1, lambda s, t: (half - 0.1 + (reach - 0.05 - half + 0.1) * t, floor - 0.26), under=True)
        quad(under, *(at(face, s * a, a, floor - 0.02) for s, a in ((-1, half - 0.2), (1, half - 0.2), (1, reach - 0.3), (-1, reach - 0.3))))


def struts(face, places, half, floor, reach, tall):
    for u in places:
        line = [at(face, u, half - 0.35, floor - 0.26), at(face, u, reach - 0.1, floor - 0.26)]
        beam(frame, line, outward(face - 90), 0.18, tall, ends=True)
    toward = outward(face + 45)
    line = [toward * ((half - 0.35) * 2**0.5) + point(0, 0, floor - 0.26), toward * ((reach - 0.1) * 2**0.5) + point(0, 0, floor - 0.26)]
    beam(frame, line, outward(face - 45), 0.18, tall, ends=True)


def finial(place, low, high, r):
    """角柱与宝珠柱头。"""
    rails.tube(place + point(0, 0, low), place + point(0, 0, high), r, 10)
    holes.tube(place + point(0, 0, high), place + point(0, 0, high + 0.10), r * 0.95, 10)
    holes.tube(place + point(0, 0, high + 0.10), place + point(0, 0, high + 0.19), r * 0.55, 8)


for level, (eave, body, low, floor) in enumerate(STOREYS):
    for face in FACES:
        covering(roofs, face, eave, TIMBER, rows=8 if level == 2 else 5)
        # 檐口的铜板分作两层，中间留一道暗缝
        rim(edges, face, eave, TIMBER, (0, 0), (0.02, 0.11))
        rim(edges, face, eave, TIMBER, (0.02, 0.11), (0.06, 0.11))
        rim(edges, face, eave, TIMBER, (0.06, 0.11), (0.07, 0.22))
        rim(edges, face, eave, TIMBER, (0.07, 0.22), (0.10, 0.22))
        rim(edges, face, eave, TIMBER, (0.10, 0.22), (0.11, 0.34))
        rim(edges, face, eave, TIMBER, (0.11, 0.34), (0.15, 0.34))
        bell(bells, rafters(frame, under, whites, face, eave, TIMBER), 1.25)
        # 屋面的四条隅栋：铜板包的矮脊
        toward = outward(face + 45)
        line = []
        for i in range(9):
            t = i / 8
            ahead = eave.half + (eave.inner - eave.half) * t
            z = eave.middle + (eave.corner - eave.middle) * (1 - t) ** 2 + (eave.top - eave.middle) * (t - TIMBER.sag * t * (1 - t))
            line.append(toward * (ahead * 2**0.5) + point(0, 0, z + 0.035))
        beam(roofs, line, outward(face - 45), 0.13, 0.08, ends=True)
    storey(level)

# 底层的楼：每面五间，白墙上开花头窗，正面当中敞门
box(frame, BASE - 0.24, SUNK, 2.5)
places = (-4.5, -2.67, -1.30, 1.30, 2.67)


def cusped(face, middle, half, low, tall, ahead):
    """花头窗：黑框，里面是浅色的窗格。"""
    outline = [(-1, 0), (1, 0), (0.93, 0.42), (0.80, 0.66), (0.46, 0.84), (0.16, 0.90), (0, 1), (-0.16, 0.90), (-0.46, 0.84), (-0.80, 0.66), (-0.93, 0.42)]
    for part, size, lift, out in ((holes, 1.0, 0, 0), (whites, 0.80, 0.06, 0.006)):
        k = len(part.v)
        part.v.extend(at(face, middle + u * half * size, ahead + out, low + (z + lift) * tall * size) for u, z in outline)
        part.face(*range(k, k + len(outline)))
    for n in (-1, 0, 1):
        bar(holes, face, middle + n * half * 0.36 - 0.02, middle + n * half * 0.36 + 0.02, low + 0.05 * tall, low + (0.80 if n == 0 else 0.70) * tall, ahead + 0.02, 0.02)
    for z in (0.28, 0.52):
        bar(holes, face, middle - half * 0.72, middle + half * 0.72, low + z * tall - 0.015, low + z * tall + 0.015, ahead + 0.02, 0.02)


for face in FACES:
    columns(face, places, BASE, 0.18, -0.05, 2.45)
    for a, b in ((1.95, 2.45), (1.38, 1.61), (0.38, 0.57)):
        for left, right in ((-BASE, -1.30), (1.30, BASE)) if face == FRONT and b < 1.9 else ((-BASE, BASE),):
            bar(frame, face, left, right, a, b, BASE - 0.02, 0.16)
    for n, (left, right) in enumerate(((-4.32, -2.85), (-2.49, -1.48), (-1.12, 1.12), (1.48, 2.49), (2.85, 4.32))):
        if n == 2 and face == FRONT:
            continue
        panel(whites, face, left, right, 1.61, 1.95, BASE - 0.16)
        panel(whites, face, left, right, 0.57, 1.38, BASE - 0.16)
        panel(whites, face, left, right, 0.0, 0.38, BASE - 0.16)
        cusped(face, (left + right) / 2, 0.48 if right - left > 1.2 else 0.37, 0.58, 0.79, BASE - 0.155)
    struts(face, (-4.5, -2.67, -1.30, 1.30, 2.67, 4.5), 6.31, 2.77, BASE, 0.30)
doorway(FRONT, 0.80, 0.34, 0.0, 1.88, BASE - 0.12)
deck(6.31, 2.32, 2.77, BASE)

# 一层的回廊：四道横木与方柱；细柱从廊下、廊上撑住楼板与檐口
for face in FACES:
    rail = 6.08
    railing(rails, face, rail, [(2.90, 0.09), (3.06, 0.05), (3.22, 0.05), (3.40, 0.09)], 0.0, [rail * n / 10 for n in range(-9, 10) if n % 2], 2.77, 3.24)
    for n in range(-4, 5):
        bar(rails, face, rail * n / 5 - 0.055, rail * n / 5 + 0.055, 2.77, 3.40, rail + 0.055, 0.11)
    finial(at(face, rail, rail, 0), 2.77, 3.60, 0.10)
    # 东北、西南两面各一根，正立在当中；背面没有照片，照正面画
    for u in (-1.49, 1.49) if face in FACES[::2] else (0.0,):
        rails.tube(at(face, u, 5.49, 2.77), at(face, u, 5.49, 6.40), 0.062, 8, cap=False)
        frame.tube(at(face, u, 6.02, -0.05), at(face, u, 6.02, 2.36), 0.085, 8, cap=False)
        whites.tube(at(face, u, 6.02, 2.36), at(face, u, 6.02, 2.46), 0.09, 8, cap=False)

# 二层的平座窄，三层的宽，可以登临，外面撑着一圈防护网的立杆
deck(3.44, 7.6, 7.91, 2.45)
deck(3.96, 11.1, 11.42, 2.45)
for face in FACES:
    struts(face, (-2.2, -0.75, 0.75, 2.2), 3.44, 7.91, 2.45, 0.20)
    struts(face, (-2.4, -0.80, 0.80, 2.4), 3.96, 11.42, 2.45, 0.22)
    bar(frame, face, -2.55, 2.55, 7.44, 7.64, 2.58, 0.2)
    bar(frame, face, -2.55, 2.55, 10.90, 11.16, 2.58, 0.2)
    rail = 3.33
    railing(rails, face, rail, [(8.00, 0.07), (8.20, 0.05), (8.38, 0.075)], 0.0, [rail * n / 5 for n in range(-4, 5)], 7.91, 8.38)
    finial(at(face, rail, rail, 0), 7.91, 8.50, 0.085)
    rail = 3.78
    railing(rails, face, rail, [(11.50, 0.08), (11.98, 0.06), (12.18, 0.09)], 0.12, [rail * n / 24 for n in range(-23, 24) if n % 4], 11.42, 11.98)
    for n in range(-5, 6):
        bar(rails, face, rail * n / 6 - 0.055, rail * n / 6 + 0.055, 11.42, 12.18, rail + 0.055, 0.11)
    finial(at(face, rail, rail, 0), 11.42, 12.34, 0.085)
    for z, half in ((12.26, 4.06), (13.30, 4.34)):
        frame.tube(at(face, -half, half, z), at(face, half, half, z), 0.022, 5, cap=False)
    for u in (-3.29, -1.97, -0.66, 0.66, 1.97, 3.29):
        frame.tube(at(face, u, 3.98, 11.35), at(face, u, 4.34, 13.30), 0.020, 5, cap=False)
        frame.tube(at(face, u, 4.34, 13.30), at(face, u, 4.40, 14.02), 0.020, 5, cap=False)
    toward = outward(face + 45) * 2**0.5
    frame.tube(toward * 3.98 + point(0, 0, 11.35), toward * 4.34 + point(0, 0, 13.30), 0.022, 5, cap=False)

# 相轮：鎏金的露盘与伏钵，九轮之上是水烟、龙车与宝珠
spire = Part()
golds.block(point(0, 0, 0), outward(FRONT), 1.48, 1.48, 16.98, 17.10)
golds.block(point(0, 0, 0), outward(FRONT), 1.30, 1.30, 17.10, 17.42)
golds.block(point(0, 0, 0), outward(FRONT), 1.44, 1.44, 17.42, 17.52)
golds.shell([(0.42, 17.52), (0.43, 17.66), *((0.43 * cos(q * pi / 12), 17.66 + 0.30 * sin(q * pi / 12)) for q in range(1, 5)), (0, 17.96)], 24)
golds.shell([(0.24, 17.92), (0.30, 18.00), (0.27, 18.10), (0.0, 18.12)], 20)
petals(golds, 8, ((0.24, 18.05, 0.08), (0.33, 18.15, 0.10), (0.42, 18.32, 0.07), (0.46, 18.29, 0.015)))
spire.tube((0, 0, 18.05), (0, 0, 24.0), 0.085, 10, cap=False)
for n in range(9):
    z, r = 18.72 + 0.425 * n, 0.475 - 0.008 * n
    ring(spire, r, z - 0.085, z + 0.075, 0.035, 0.08)
ring(spire, 0.43, 22.62, 22.70, 0.03, 0.08)
for i in range(4):
    # 水烟：四片透空的薄板
    a = pi * i / 2 + pi / 4
    out = [(0.10, 22.78), (0.36, 22.80), (0.42, 23.10), (0.40, 23.45), (0.27, 23.72), (0.10, 23.70)]
    for (r0, z0), (r1, z1) in zip(out, out[1:]):
        spire.tube(point(r0, a, z0), point(r1, a, z1), 0.014, 4, cap=False)
    for n in range(8):
        z = 22.86 + 0.10 * n
        spire.tube(point(0.09, a, z), point(0.39 if n < 6 else 0.31, a, z + 0.06), 0.010, 4, cap=False)
    for r in (0.19, 0.29):
        spire.tube(point(r, a, 22.80), point(r, a, 23.66), 0.010, 4, cap=False)
orb(golds, 24.06, 24.40, 0.16)
orb(golds, 24.64, 24.98, 0.165)
golds.tube((0, 0, 23.7), (0, 0, 24.68), 0.045, 8)
golds.tube((0, 0, 24.96), (0, 0, 25.00), 0.015, 5)

# 塔下的平台、石垣与正面的石阶
STAIR, FOOT, DROP = 11.0, 18.3, 4.3
ground, walling = Part(), Part()
toward, side = outward(FRONT), outward(FRONT - 90)
middle = toward * ((STAIR - 7.6) / 2)
ground.block(middle, toward, 16.0, STAIR + 7.6, -0.18, 0.0)
walling.block(middle, toward, 15.8, STAIR + 7.4, SUNK, -0.18)
count = 20
for n in range(count):
    a, b = STAIR + (FOOT - STAIR) * n / count, STAIR + (FOOT - STAIR) * (n + 1) / count
    low = -DROP * (n + 1) / (count + 1)
    ground.block(toward * ((a + b) / 2), toward, 4.8, b - a, SUNK + 1, low)
    panel(walling, FRONT, -2.4, 2.4, low, low + 0.15, a + 0.01)
for sign in (-1, 1):
    # 两侧斜的垂带
    k = len(ground.v)
    profile = [(STAIR - 0.1, SUNK + 1), (FOOT + 0.2, SUNK + 1), (FOOT + 0.2, -DROP + 0.12), (STAIR, 0.10), (STAIR - 0.1, 0.10)]
    for x in (sign * 2.55 - 0.15, sign * 2.55 + 0.15):
        ground.v.extend(side * x + toward * a + point(0, 0, z) for a, z in profile)
    m = len(profile)
    ground.face(*(k + i for i in range(m)))
    ground.face(*(k + m + i for i in reversed(range(m))))
    for i in range(m):
        j = (i + 1) % m
        ground.face(k + j, k + i, k + m + i, k + m + j)

for part, name, tone in (
    (roofs, "屋面", copper), (edges, "檐口的铜板", patina), (frame, "梁柱与斗栱", red), (rails, "勾栏与平座", orange), (under, "望板", deep),
    (whites, "白墙与椽头", white), (creams, "平座底面与斗栱间的白壁", cream), (grilles, "连子窗", lattice), (holes, "门洞与窗洞", dark), (bells, "风铎", bronze),
    (golds, "鎏金的露盘与宝珠", gold), (spire, "相轮", bronze), (ground, "石阶与平台", stone), (walling, "石垣与踏步的立面", rubble),
):
    part.build(name, tone)

export_model("seigantoji-pagoda", "青岸渡寺三重塔", 25.0)
