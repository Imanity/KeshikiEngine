"""八坂之塔（法观寺五重塔）：本瓦葺的木塔。各层尺寸由六张照片联合求解，高度从塔前的地面算起。"""

from math import cos, pi, sin

from landmark_blender import Part, export_model, material, outward, point
from pagoda import Eave, Timber, around, at, bar, beam, bearing, bell, brackets, covering, orb, panel, petals, quad, rafters, railing, rim, ring, surface

# 正面朝西，对着八坂通
FRONT = 268.8
FACES = around(FRONT)
SUNK = -0.8
TIMBER = Timber(power=2.3, sag=0.29, edge=0.20, drop=0.30, fly=1.15, step=0.205, wide=0.10, tall=0.12)
# 自下而上：屋檐，塔身的半宽，坐斗底面的高度
STOREYS = [
    (Eave(7.466, 5.36, 5.87, 3.20, 6.85, 4.75), 3.30, 3.70),
    (Eave(7.300, 9.62, 10.26, 3.05, 11.05, 4.60), 3.15, 8.10),
    (Eave(7.170, 13.83, 14.56, 2.78, 15.50, 4.45), 3.00, 12.40),
    (Eave(6.885, 18.10, 18.81, 2.50, 19.35, 4.15), 2.72, 16.85),
    (Eave(6.586, 22.49, 23.19, 0.95, 26.75, 3.90), 2.48, 21.25),
]
# 瓦垄的间距；五层平座的半宽与地板的高度
TILE_STEP, DECK, FLOOR = 0.29, 3.72, 19.62

tile = material("本瓦", (0.150, 0.150, 0.142))
ridge = material("瓦垄与屋脊", (0.190, 0.188, 0.176))
wood = material("旧木", (0.078, 0.056, 0.040))
planks = material("望板与壁板", (0.092, 0.067, 0.047))
ends = material("木构件的端头", (0.165, 0.125, 0.085))
plaster = material("白色小壁", (0.42, 0.385, 0.32))
dark = material("连子窗的暗处", (0.022, 0.018, 0.015))
bronze = material("相轮", (0.085, 0.066, 0.052))
patina = material("心柱的铜绿", (0.115, 0.165, 0.125))
stone = material("石基坛", (0.33, 0.32, 0.29))

roofs, ribs, frame, boards, tips, walls, grilles, bells = (Part() for _ in range(8))


def tiles(eave, rows):
    """瓦垄：沿坡一条条凸起的筒瓦，檐口露出圆形的瓦当。"""
    for face in FACES:
        side = outward(face - 90)
        count = int(2 * (eave.half - 0.15) / TILE_STEP) + 1
        for n in range(count):
            right = (n - (count - 1) / 2) * TILE_STEP
            stop = max(eave.inner, abs(right) + 0.12)
            if eave.half - stop < 0.25:
                continue
            k = len(ribs.v)
            for j in range(rows + 1):
                ahead = eave.half + 0.03 + (stop - eave.half - 0.03) * j / rows
                middle = at(face, right, ahead, surface(eave, TIMBER, right, min(eave.half, ahead)))
                for u, w in ((-0.08, -0.01), (-0.048, 0.07), (0.048, 0.07), (0.08, -0.01)):
                    ribs.v.append(middle + side * u + point(0, 0, w))
            for j in range(rows):
                for i in range(3):
                    a = k + 4 * j + i
                    ribs.face(a, a + 1, a + 5, a + 4, smooth=True)
            head = at(face, right, eave.half + 0.035, surface(eave, TIMBER, right, eave.half) + 0.005)
            k = len(ribs.v)
            ribs.v.extend(head + side * (0.08 * cos(pi * i / 4)) + point(0, 0, 0.08 * sin(pi * i / 4)) for i in range(8))
            ribs.face(*range(k, k + 8))


def hips(eave):
    """隅栋与檐角的稚儿栋：两段都以鬼瓦收头，端头的瓦向上翘起。"""
    for face in FACES:
        toward, side = outward(face + 45), outward(face - 45)
        span = eave.half - eave.inner

        def along(q, over):
            ahead = eave.half - span * q
            return toward * (ahead * 2**0.5) + point(0, 0, surface(eave, TIMBER, ahead, ahead) + over)

        split = min(0.42, 1.25 / span)
        for start, stop, tall, wide in ((split, 1.0, 0.36, 0.30), (0.035, split + 0.02, 0.22, 0.26)):
            line = [along(start + (stop - start) * i / 6, tall) for i in range(7)]
            beam(ribs, line, side, wide, tall + 0.10, ends=True)
            head = line[0]
            # 鬼瓦，与上面伸出去的鸟衾
            beam(ribs, [head + toward * 0.06 + point(0, 0, 0.10), head - toward * 0.06 + point(0, 0, 0.10)], side, wide + 0.12, tall + 0.14, ends=True)
            ribs.tube(head + point(0, 0, 0.06), head + toward * 0.15 + point(0, 0, 0.17), 0.065, 6)
            ribs.tube(head + toward * 0.13 + point(0, 0, 0.14), head + toward * 0.20 + point(0, 0, 0.32), 0.055, 6)


def wall(level, base):
    """一层塔身：四面都是三间，当中板门，两旁连子窗。"""
    eave, body, low = STOREYS[level]
    high = bearing(eave, TIMBER)
    column = 0.21 if level < 3 else 0.19
    inner = 0.33 * body
    frame.block(point(0, 0, 0), outward(FRONT), 2 * body - 0.24, 2 * body - 0.24, base, high)
    for face in FACES:
        for u in (-body + column, -inner, inner):
            foot = at(face, u, body - column, 0)
            frame.tube(foot + point(0, 0, base), foot + point(0, 0, low - 0.12), column, 10, cap=False)
        # 台轮、头贯、长押与地袱
        bar(frame, face, -body - 0.14, body + 0.14, low - 0.20, low, body + 0.14, 0.42)
        bar(frame, face, -body, body, low - 0.44, low - 0.24, body - 0.06, 0.12)
        span = low - 0.44 - base
        door = base + (0.62 if level == 0 else 0.30) * min(1, span)
        for z in ((door, low - 0.62) if level == 0 else (door,)):
            bar(frame, face, -body - 0.03, body + 0.03, z - 0.18, z, body + 0.03, 0.14)
        top = low - 0.44 if level else low - 0.80
        for left, right in ((-body + 0.42, -inner - column), (inner + column, body - 0.42)):
            panel(boards, face, left, right, base, top, body - 0.115)
        # 当中一间：底层是板门，上面各层是连子窗
        left, right = -inner + column, inner - column
        if level == 0:
            for a, b in ((left, -0.015), (0.015, right)):
                bar(boards, face, a, b, base + 0.10, top, body - 0.09, 0.05)
        else:
            panel(grilles, face, left, right, door, top, body - 0.115)
            count = 9
            for n in range(count):
                u = left + (right - left) * (n + 0.5) / count
                bar(boards, face, u - 0.028, u + 0.028, door, top, body - 0.07, 0.05)
        if level == 0:
            for a, b in ((-body + 0.50, -inner - 0.29), (inner + 0.29, body - 0.50)):
                panel(grilles, face, a, b, door + 0.15, top - 0.12, body - 0.112)
                for n in range(11):
                    u = a + (b - a) * (n + 0.5) / 11
                    bar(boards, face, u - 0.027, u + 0.027, door + 0.15, top - 0.12, body - 0.07, 0.05)
        # 斗栱之间的白色小壁与间斗束
        for u in (-(body + inner) / 2 + 0.05, 0, (body + inner) / 2 - 0.05):
            for sign in (-1, 1):
                near, far = sorted((u + sign * 0.10, u + sign * (0.36 if u else 0.52)))
                panel(walls, face, near, far, low, low + 0.30 * (high - low), body - 0.02)
            bar(frame, face, u - 0.07, u + 0.07, low, low + 0.30 * (high - low), body + 0.02, 0.06)
            bar(frame, face, u - 0.13, u + 0.13, low + 0.30 * (high - low), low + 0.48 * (high - low), body + 0.06, 0.12)
            bar(frame, face, u - 0.12, u + 0.12, low, low + 0.06, body + 0.02, 0.05)
        brackets(frame, tips, face, body, low, eave.purlin, high, (-body + 0.15, -inner, inner, body - 0.15), tails=0.70)
        quad(boards, *(at(face, s * a, a, high - 0.03) for s, a in ((-1, eave.purlin), (-1, body), (1, body), (1, eave.purlin))))


bases = [0.75, 6.70, 10.90, 15.30, FLOOR]
for level, (eave, *_) in enumerate(STOREYS):
    for face in FACES:
        covering(roofs, face, eave, TIMBER, rows=8 if level == 4 else 5)
        rim(ribs, face, eave, TIMBER, (0, 0.02), (0.03, 0.10))
        rim(frame, face, eave, TIMBER, (0.03, 0.10), (0.13, 0.11))
        rim(boards, face, eave, TIMBER, (0.10, 0.10), (0.13, 0.30))
        rim(frame, face, eave, TIMBER, (0.13, 0.30), (0.24, 0.30))
        hang = rafters(frame, boards, tips, face, eave, TIMBER)
        bell(bells, hang, 1.35)
    tiles(eave, 6 if level == 4 else 4)
    hips(eave)
    wall(level, bases[level])

# 五层的平座与勾栏：上面是架在小斗上的圆木，下面两道扁木，转角交叉伸出
for face in FACES:
    bar(frame, face, -DECK, DECK, FLOOR - 0.16, FLOOR, DECK, 1.45)
    railing(frame, face, DECK - 0.08, [(FLOOR + 0.13, 0.10), (FLOOR + 0.42, 0.07), (FLOOR + 0.72, 0.10)], 0.28, [(DECK - 0.08) * u for u in (-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75)], FLOOR, FLOOR + 0.68)
    frame.block(at(face, DECK - 0.08, DECK - 0.08, 0), outward(face), 0.11, 0.11, FLOOR, FLOOR + 0.70)
    for u in (-2.6, -0.9, 0.9, 2.6):
        bar(frame, face, u - 0.10, u + 0.10, FLOOR - 0.36, FLOOR - 0.16, DECK - 0.14, 1.2)

# 基坛：东西两面各有一道石阶
base = Part()
base.block(point(0, 0, 0), outward(FRONT), 9.6, 9.6, SUNK, 0.52)
base.block(point(0, 0, 0), outward(FRONT), 9.9, 9.9, 0.52, 0.66)
base.block(point(0, 0, 0), outward(FRONT), 7.0, 7.0, 0.66, 0.75)
for face in FACES[::2]:
    for n in range(3):
        bar(base, face, -1.3, 1.3, SUNK, 0.50 - 0.165 * n, 4.95 + 0.32 * (n + 1), 0.34)

# 相轮：露盘、伏钵、请花、九轮、水烟、龙车与宝珠
spire, shaft = Part(), Part()
spire.block(point(0, 0, 0), outward(FRONT), 1.66, 1.66, 26.90, 27.63)
spire.block(point(0, 0, 0), outward(FRONT), 1.82, 1.82, 27.63, 27.74)
ribs.block(point(0, 0, 0), outward(FRONT), 2.10, 2.10, 26.45, 26.92)
spire.shell([(0.46, 27.74), (0.46, 28.15), *((0.46 * cos(q * pi / 12), 28.15 + 0.32 * sin(q * pi / 12)) for q in range(1, 5)), (0, 28.47)], 24)
spire.shell([(0.30, 28.43), (0.42, 28.50), (0.44, 28.62), (0.36, 28.72), (0.0, 28.74)], 20)
petals(spire, 8, ((0.34, 28.66, 0.11), (0.50, 28.80, 0.14), (0.60, 29.02, 0.11), (0.66, 28.98, 0.02)))
shaft.tube((0, 0, 28.4), (0, 0, 36.8), 0.135, 12, cap=False)
for n in range(9):
    z, r = 29.52 + 0.637 * n, 0.665 - 0.008 * n
    ring(spire, r, z - 0.13, z + 0.10, 0.035, 0.13)
for i in range(4):
    # 水烟：四片竖长的框，两侧生出一排短刺
    a = pi * i / 2 + pi / 4
    for r in (0.20, 0.36):
        spire.tube(point(r, a, 35.05), point(r, a, 36.50), 0.018, 5, cap=False)
    for n in range(12):
        z = 35.08 + 0.12 * n
        spire.tube(point(0.12, a, z), point(0.47, a, z + 0.09), 0.012, 4, cap=False)
orb(spire, 36.95, 37.57, 0.28)
orb(spire, 38.14, 38.78, 0.27)
spire.tube((0, 0, 36.7), (0, 0, 38.2), 0.075, 10)
spire.tube((0, 0, 38.74), (0, 0, 38.80), 0.02, 5)

for part, name, tone in (
    (roofs, "屋面", tile), (ribs, "瓦垄与屋脊", ridge), (frame, "梁柱与斗栱", wood), (boards, "望板与壁板", planks), (tips, "椽头与栱头", ends),
    (walls, "小壁", plaster), (grilles, "连子窗", dark), (bells, "风铎", bronze), (base, "基坛", stone), (spire, "相轮", bronze), (shaft, "心柱", patina),
):
    part.build(name, tone)

export_model("yasaka-pagoda", "八坂之塔", 38.80)
