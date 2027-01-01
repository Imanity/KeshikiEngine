"""好牧羊人教堂：尺寸由五张照片、点云的屋面与航拍联合求得。

建模用教堂自己的坐标：u 向东侧，v 沿屋脊指向湖（北端），z 为高度；原点在屋脊正中、墙脚的地面。
屋脊偏离正北 17.1°，写出前转到真正的东与北。
"""

from math import cos, hypot, radians, sin

import bpy
import numpy as np
from landmark_blender import Part, export_model, material
from masonry import Wall, arch, box, lay, parts, ring
from mathutils import Matrix

BEARING = 17.1
SUNK = -1.0
# 墙面：侧墙在 u = ±SIDE，山墙在 v = ±GABLE，山墙厚 THICK，檐口处往外挑到 KNEELER
SIDE, GABLE, THICK, KNEELER = 3.158, 5.07, 0.41, 3.28
# 压顶石板的顶面：山尖与两端的高度；厚度
APEX, TIP, TIP_Z, SLAB = 6.389, 3.365, 2.762, 0.085
COPING_OUT, COPING_IN = 5.101, 4.645
# 屋面
RIDGE, EAVE, EAVE_Z = 6.20, 3.327, 2.70
# 钟架在西南角，顺着西侧的墙
BELL, LEFT, RIGHT, LEDGE, LEDGE_Z = -2.20, -2.775, -1.64, -2.83, 3.945
TOP = 6.83

STONES = [
    ("青灰的石块", (0.118, 0.124, 0.108), 0.33),
    ("褐色的石块", (0.152, 0.127, 0.088), 0.29),
    ("深色的石块", (0.066, 0.067, 0.060), 0.18),
    ("浅色的石块", (0.238, 0.212, 0.158), 0.15),
    ("赭红的石块", (0.190, 0.112, 0.070), 0.05),
]
SHARE = [share for *_, share in STONES]
SLATES = [("石板瓦", (0.052, 0.058, 0.066)), ("偏深的石板瓦", (0.043, 0.048, 0.055)), ("偏浅的石板瓦", (0.064, 0.070, 0.079))]

rng = np.random.default_rng(1935)
stones, slates = parts(len(STONES)), parts(len(SLATES))
mortar, reveal, slab, caps, joints, lead = parts(6)
timber, frames, panes, plate, leaf, iron, brass, paving, concrete, dark = parts(10)


def cuboid(part, u0, u1, v0, v1, z0, z1):
    k = len(part.v)
    part.v.extend((u, v, z) for z in (z0, z1) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    part.face(k + 3, k + 2, k + 1, k)
    part.face(k + 4, k + 5, k + 6, k + 7)
    for i in range(4):
        j = (i + 1) % 4
        part.face(k + i, k + j, k + j + 4, k + i + 4)


def bar(part, profile, v0, v1):
    """沿 v 伸展的棱柱；profile 为 (u, z)，从南面看逆时针。"""
    k, n = len(part.v), len(profile)
    part.v.extend((u, v, z) for v in (v0, v1) for u, z in profile)
    part.face(*range(k, k + n))
    part.face(*reversed(range(k + n, k + 2 * n)))
    for i in range(n):
        j = (i + 1) % n
        part.face(k + j, k + i, k + n + i, k + n + j)


def under(u):
    """压顶石板的底面，即山墙的上沿。"""
    fall = (APEX - TIP_Z) / TIP
    return APEX - SLAB * hypot(1, fall) - fall * abs(u)


def window(wall, hole, depth, columns, rows, rim=0.035):
    """洞口深处的玻璃、窗框与窗梃；侧壁与窗框一样刷白。"""
    wall.reveal(frames, hole, depth)
    wall.patch(panes, hole, -depth)
    xs, ys = [x for x, _ in hole], [y for _, y in hole]
    left, right, low, high = min(xs), max(xs), min(ys), max(ys)
    round_top = len(hole) > 4
    spring = high - (right - left) / 2 if round_top else high
    out = 0.012 - depth
    for a, b in ((left, left + rim), (right - rim, right)):
        wall.patch(frames, box(a, b, low, spring), out)
    wall.patch(frames, box(left + rim, right - rim, low, low + rim), out)
    if not round_top:
        wall.patch(frames, box(left + rim, right - rim, high - rim, high), out)
    for i in range(1, columns):
        x = left + (right - left) * i / columns
        wall.patch(frames, box(x - 0.008, x + 0.008, low + rim, spring), out)
    for i in range(1, rows):
        y = low + (spring - low) * i / (rows - 1 if round_top else rows)
        wall.patch(frames, box(left + rim, right - rim, y - 0.008, y + 0.008), out)


south, north = Wall((0, -GABLE, 0), (1, 0, 0)), Wall((0, GABLE, 0), (-1, 0, 0))
east, west = Wall((SIDE, 0, 0), (0, 1, 0)), Wall((-SIDE, 0, 0), (0, -1, 0))
FOOT = -0.45

# 南面的山墙：钟架立在左肩上，与墙面齐平
gable = [(SIDE, 2.30), (KNEELER, under(KNEELER))]
outline = [(-SIDE, FOOT), (SIDE, FOOT), *gable, (0, under(0)), (RIGHT, under(RIGHT)), (RIGHT, 5.39), (BELL, 5.75), (LEFT, 5.39), (LEFT, LEDGE_Z), (LEDGE, LEDGE_Z), (LEDGE, under(LEDGE)), (-KNEELER, under(KNEELER)), (-SIDE, 2.30)]
DOOR, INNER, SPRING, SILL = 0.74, 0.58, 2.07, 0.33
door, pane = arch(0, DOOR, SILL, SPRING, 16), box(-2.04, -1.71, 1.534, 2.355)
bell = arch(BELL + 0.006, 0.24, 4.484, 4.985)
slit, plaque = box(-0.095, 0.005, 4.40, 5.05), box(1.57, 2.33, 0.591, 1.082)
south.sheet(mortar, outline, (door, pane, bell, slit))
collars = (arch(0, DOOR + 0.27, SILL, SPRING, 16), arch(BELL + 0.006, 0.40, 4.484, 4.985), pane, slit, plaque)
lay(south, stones, SHARE, outline, collars, seed=1)
ring(south, stones, SHARE, 0, DOOR, SPRING, 0.27, 17, seed=2)
ring(south, stones, SHARE, BELL + 0.006, 0.24, 4.985, 0.16, 9, seed=3)
for side in (-1, 1):
    # 拱脚以下两侧的边石
    edge, high = sorted((side * (DOOR + 0.01), side * (DOOR + 0.26))), SILL
    while high < SPRING - 0.1:
        step = min(rng.uniform(0.16, 0.3), SPRING - high)
        south.stone(stones[rng.choice(len(stones), p=SHARE)], box(*edge, high + 0.01, high + step - 0.01), 0.02)
        high += step
south.patch(brass, plaque, 0.02)
window(south, pane, 0.18, 2, 5)
south.reveal(reveal, slit, 0.3)
south.patch(dark, slit, -0.3)
south.patch(dark, box(-0.15, 0.05, 4.76, 4.93), 0.03)
south.reveal(reveal, door, 0.12)
# 门洞分两层退进去，门扇上有铁箍与钉
recess = Wall((0, -GABLE + 0.12, 0), (1, 0, 0))
inner = arch(0, INNER, SILL, SPRING, 16)
recess.sheet(mortar, door, (inner,))
ring(recess, stones, SHARE, 0, INNER, SPRING, 0.14, 15, seed=4)
recess.reveal(reveal, inner, 0.29)
recess.patch(leaf, inner, -0.29)
for z in (0.72, 1.72):
    recess.patch(iron, box(-INNER + 0.02, INNER - 0.02, z - 0.03, z + 0.03), -0.275)
cuboid(paving, -DOOR, DOOR, -GABLE - 0.03, -GABLE + 0.42, 0.0, SILL)

# 北面的山墙：祭坛后的大窗，两旁各一道窄窗
outline = [(-SIDE, FOOT), (SIDE, FOOT), *gable, (0, under(0)), (-KNEELER, under(KNEELER)), (-SIDE, 2.30)]
altar = box(-0.92, 1.01, 1.348, 2.507)
sides = [box(1.38, 1.82, 1.33, 2.50), box(-1.72, -1.34, 1.33, 2.50)]
slit = box(-0.03, 0.05, 4.37, 5.01)
north.sheet(mortar, outline, (altar, *sides, slit))
lay(north, stones, SHARE, outline, (altar, *sides, slit), seed=5)
window(north, altar, 0.20, 1, 1, 0.07)
for hole in sides:
    window(north, hole, 0.22, 1, 1, 0.05)
north.reveal(reveal, slit, 0.3)
north.patch(dark, slit, -0.3)

# 两侧的墙：三对拱窗，窗下四座扶壁
PAIRS = (2.597, 1.918, 0.400, -0.283, -1.820, -2.510)
BUTTRESSES = (3.346, 1.128, -1.073, -3.265)
VENTS = (2.52, 0.36, -0.26, -1.83, -2.49)
outline = box(-GABLE, GABLE, FOOT, 2.80)
for wall, way in ((east, 1), (west, -1)):
    holes = [arch(way * v, 0.235, 1.46, 2.205, 8) for v in PAIRS]
    wall.sheet(mortar, outline, holes)
    lay(wall, stones, SHARE, outline, [arch(way * v, 0.37, 1.46, 2.205, 8) for v in PAIRS], seed=6 + way)
    for hole, v in zip(holes, PAIRS):
        window(wall, hole, 0.10, 3, 6)
        ring(wall, stones, SHARE, way * v, 0.235, 2.205, 0.13, 7, seed=int(100 * v) + 900 + way)
        for side in (-1, 1):
            edge, high = sorted((way * v + side * 0.245, way * v + side * 0.36)), 1.46
            while high < 2.15:
                step = min(rng.uniform(0.12, 0.26), 2.205 - high)
                wall.stone(stones[rng.choice(len(stones), p=SHARE)], box(*edge, high + 0.008, high + step - 0.008), 0.015)
                high += step
    for v in VENTS:
        wall.patch(dark, box(way * v - 0.13, way * v + 0.13, 0.11, 0.27), 0.03)
    for v in BUTTRESSES:
        HALF, UPPER, LOWER, TALL = 0.27, 0.42, 0.50, 1.30
        lean = (LOWER - UPPER) / TALL
        # 外侧的一面略为后仰
        front = Wall((way * (SIDE + LOWER), v, 0), (0, way, 0), (-way * lean, 0, 1))
        face = box(-HALF, HALF, FOOT, TALL * hypot(1, lean))
        front.sheet(mortar, face)
        lay(front, stones, SHARE, face, size=0.2, seed=int(100 * v) + 2000 + way)
        for end in (-1, 1):
            cheek = Wall((way * SIDE, v + end * HALF, 0), (-end, 0, 0))
            reach = [(0, FOOT), (LOWER - lean * FOOT, FOOT), (UPPER, TALL), (0, 1.60)]
            face = [(-end * way * x, z) for x, z in reach]
            face = face if end * way < 0 else face[::-1]
            cheek.sheet(mortar, face)
            lay(cheek, stones, SHARE, face, size=0.2, seed=int(100 * v) + 3000 + end)
        profile = [(way * (SIDE - 0.02), 1.60), (way * (SIDE + 0.457), 1.283), (way * (SIDE + 0.457), 1.353), (way * (SIDE - 0.02), 1.670)]
        bar(caps, profile if way > 0 else profile[::-1], v - 0.30, v + 0.30)

# 墙脚以下的基础，以及檐口处山墙往外挑的一段
cuboid(mortar, -SIDE, SIDE, -GABLE, GABLE, SUNK, FOOT)
for way in (-1, 1):
    for v0, v1 in ((-GABLE, THICK - GABLE), (GABLE - THICK, GABLE)):
        profile = [(way * (SIDE - 0.3), 2.30), (way * SIDE, 2.30), (way * KNEELER, under(KNEELER)), (way * (SIDE - 0.3), under(SIDE - 0.3))]
        bar(mortar, profile if way > 0 else profile[::-1], v0 + 0.004, v1)
        corbel = Wall((way * SIDE, (v0 + v1) / 2, 2.30), (0, way, 0), (way * (KNEELER - SIDE), 0, under(KNEELER) - 2.30))
        lay(corbel, stones, SHARE, box((v0 - v1) / 2, (v1 - v0) / 2, 0, hypot(KNEELER - SIDE, under(KNEELER) - 2.30)), size=0.2, seed=int(100 * v0) + 5000 + way)
# 山墙高出屋面的一段，朝屋面的一侧
for v, way in ((THICK - GABLE, 1), (GABLE - THICK, -1)):
    back = Wall((0, v, 0), (-way, 0, 0))
    for side in (-1, 1):
        face = [(0, RIDGE - 0.1), (0, under(0)), (side * KNEELER, under(KNEELER)), (side * KNEELER, under(KNEELER) - 0.3)]
        back.patch(stones[2], face if side < 0 else face[::-1])

# 钟架：东西两侧与朝北的一面；拱洞前后贯通
DEEP = 0.62
back = Wall((0, DEEP - GABLE, 0), (-1, 0, 0))
outline = [(-RIGHT, 4.2), (-LEDGE, 3.0), (-LEDGE, LEDGE_Z), (-LEFT, LEDGE_Z), (-LEFT, 5.39), (-BELL, 5.75), (-RIGHT, 5.39)]
hole = [(-x, z) for x, z in reversed(bell)]
back.sheet(mortar, outline, (hole,))
lay(back, stones, SHARE, outline, (arch(-BELL - 0.006, 0.38, 4.484, 4.985),), seed=11)
ring(back, stones, SHARE, -BELL - 0.006, 0.24, 4.985, 0.14, 9, seed=12)
south.reveal(reveal, bell, DEEP)
for u, way, low, high in ((RIGHT, 1, 4.2, 5.39), (LEFT, -1, LEDGE_Z, 5.39), (LEDGE, -1, 2.95, LEDGE_Z)):
    flank = Wall((u, DEEP / 2 - GABLE, 0), (0, way, 0))
    face = box(-DEEP / 2, DEEP / 2, low, high)
    flank.sheet(mortar, face)
    lay(flank, stones, SHARE, face, seed=int(10 * high) + way)
cuboid(mortar, LEDGE, LEFT, -GABLE, DEEP - GABLE, LEDGE_Z - 0.05, LEDGE_Z)
for way in (-1, 1):
    profile = [(BELL, 5.752), (BELL + way * 0.59, 5.371), (BELL + way * 0.59, 5.429), (BELL, 5.81)]
    bar(slab, profile if way > 0 else profile[::-1], -COPING_OUT, 0.02 + DEEP - GABLE)
# 铜钟挂在横梁上
middle = (BELL + 0.006, DEEP / 2 - GABLE)
shape = Part()
shape.shell([(0.195, 4.53), (0.175, 4.56), (0.125, 4.66), (0.105, 4.78), (0.085, 4.84), (0.03, 4.86)], 16)
shape.v = [(x + middle[0], y + middle[1], z) for x, y, z in shape.v]
iron.tube((middle[0] - 0.25, middle[1], 4.90), (middle[0] + 0.25, middle[1], 4.90), 0.022)

# 压顶的石板
fall = (APEX - TIP_Z) / TIP
length = hypot(1, fall)
for v0, v1, spans in ((-COPING_OUT, -COPING_IN, ((1, 0, TIP), (-1, 0, -RIGHT), (-1, -LEDGE, TIP))), (COPING_IN, COPING_OUT, ((1, 0, TIP), (-1, 0, TIP)))):
    for way, start, end in spans:
        # 两端与坡面垂直；山尖处两片相接
        cut = SLAB * fall / length if end == TIP else 0
        low = [(way * start, under(start)), (way * (end - cut), under(end - cut)), (way * end, APEX - fall * end), (way * start, APEX - fall * start)]
        bar(slab, low if way > 0 else low[::-1], v0, v1)

# 屋面：一行行的石板瓦，上下行错缝，檐下露出椽头
COURSES, WIDE, GAP = 24, 0.40, 0.006
pitch = (RIDGE - EAVE_Z) / EAVE
slope = EAVE * hypot(1, pitch)
long = GABLE - THICK
for way in (-1, 1):
    plane = Wall((way * EAVE, 0, EAVE_Z), (0, way, 0), (-way, 0, pitch))
    for row in range(COURSES):
        low, high = slope * row / COURSES, slope * (row + 1) / COURSES
        plane.patch(joints, box(-long, long, low, low + GAP))
        x = -long - rng.uniform(0, WIDE)
        while x < long:
            after = x + WIDE * rng.uniform(0.85, 1.15)
            left, right = max(x, -long), min(after, long)
            if right - left > GAP * 2:
                plane.patch(slates[rng.choice(3, p=(0.5, 0.28, 0.22))], box(left, right - GAP, low + GAP, high))
                plane.patch(joints, box(right - GAP, right, low + GAP, high))
            x = after
    # 瓦下的望板
    plane.patch(timber, box(-long, long, 0, slope)[::-1], -0.045)
    edge = Wall((way * EAVE, 0, EAVE_Z), (0, way, 0))
    edge.patch(joints, box(-long, long, -0.045, 0))
    for index in range(21):
        v = 4.14 - 0.43 * index
        profile = [(way * (SIDE - 0.15), EAVE_Z + pitch * 0.319 - 0.15), (way * 3.29, EAVE_Z + pitch * 0.037 - 0.15), (way * 3.29, EAVE_Z + pitch * 0.037 - 0.045), (way * (SIDE - 0.15), EAVE_Z + pitch * 0.319 - 0.045)]
        bar(timber, profile if way > 0 else profile[::-1], v - 0.028, v + 0.028)
    profile = [(0, RIDGE - 0.02), (way * 0.11, RIDGE - 0.11 * pitch - 0.01), (way * 0.11, RIDGE - 0.11 * pitch + 0.012), (0, RIDGE + 0.03)]
    bar(lead, profile if way > 0 else profile[::-1], -long, long)

# 北山墙顶上的混凝土十字架
cuboid(concrete, -0.055, 0.095, 4.82, 4.94, APEX - 0.12, TOP)
cuboid(concrete, -0.21, -0.055, 4.82, 4.94, 6.535, 6.705)
cuboid(concrete, 0.095, 0.25, 4.82, 4.94, 6.535, 6.705)

# 门前两级半圆的石阶
for r, high in ((0.95, 0.17), (1.40, 0.05)):
    k, n = len(paving.v), 15
    rim = [(-r * cos(np.pi * i / (n - 1)), -GABLE - r * sin(np.pi * i / (n - 1))) for i in range(n)]
    for z in (SUNK, high):
        paving.v.extend((u, v, z) for u, v in rim)
    paving.face(*range(k + n, k + 2 * n))
    for i in range(n - 1):
        paving.face(k + i, k + i + 1, k + n + i + 1, k + n + i)

NAMES = [
    (mortar, "灰缝与基础", (0.235, 0.210, 0.170)),
    (reveal, "洞口的侧壁", (0.150, 0.132, 0.102)),
    (slab, "压顶的石板", (0.165, 0.175, 0.182)),
    (caps, "扶壁的压顶石", (0.170, 0.155, 0.110)),
    (joints, "瓦缝与瓦檐", (0.020, 0.022, 0.025)),
    (lead, "屋脊的铅皮", (0.075, 0.082, 0.088)),
    (timber, "椽头与望板", (0.105, 0.048, 0.026)),
    (frames, "窗框", (0.62, 0.61, 0.57)),
    (panes, "窗玻璃", (0.030, 0.036, 0.044)),
    (leaf, "木门", (0.078, 0.042, 0.022)),
    (iron, "门上的铁箍与钟梁", (0.030, 0.028, 0.026)),
    (brass, "铜牌", (0.095, 0.075, 0.055)),
    (shape, "铜钟", (0.085, 0.070, 0.045)),
    (paving, "石阶", (0.190, 0.185, 0.165)),
    (concrete, "混凝土十字架", (0.220, 0.205, 0.170)),
    (dark, "细缝与通风口", (0.012, 0.012, 0.012)),
]
NAMES += [(part, name, color) for part, (name, color, _) in zip(stones, STONES)]
NAMES += [(part, name, color) for part, (name, color) in zip(slates, SLATES)]
turn = Matrix.Rotation(-radians(BEARING), 4, "Z")
for part, name, color in NAMES:
    part.build(name, material(name, color)).data.transform(turn)

if __name__ == "__main__":
    print("三角形", sum(len(p.vertices) - 2 for o in bpy.data.objects for p in o.data.polygons))
    export_model("church-good-shepherd", "好牧羊人教堂", TOP)
