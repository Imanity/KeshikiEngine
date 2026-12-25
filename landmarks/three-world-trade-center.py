"""纽约世贸中心三号楼 · Tamatamatori · CC BY 4.0。+Y 指向 Oculus，−X 朝纪念广场。"""

from itertools import pairwise

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

glass, wall, shadow, metal, rim = [Part() for _ in range(5)]
Z = Vector((0, 0, 1))
DECK = 62.5
TOP = 328.9
HIGH = 284.9
BAY = 16.42
LOW = HIGH - BAY * 4
INNER = 17.45
OUTER = 25.8
WIDTH = 30.7
END = 31.05
PANEL = 16.25
DEPTH = 26.75
LOUVRE = 305.4


def face(part, *p):
    k = len(part.v)
    part.v.extend(p)
    part.face(*range(k, k + len(p)))


def prism(part, path, z, h):
    p = [Vector((x, y, z)) for x, y in path]
    face(part, *reversed(p))
    face(part, *(v + h * Z for v in p))
    for a, b in zip(p, p[1:] + p[:1]):
        face(part, a, b, b + h * Z, a + h * Z)


def box(part, x, y, z, w, d, h):
    prism(
        part,
        [
            (x + i * w / 2, y + j * d / 2)
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))
        ],
        z,
        h,
    )


def wall_grid(a, b, levels, part, bays, band=0.21):
    # 立面横向分格与竖框分开生成。竖框垂直伸出，避免给每个玻璃单元叠面。
    start = Vector((*a, 0))
    u = Vector((*b, 0)) - start
    n = u.cross(Z).normalized()
    for lo, hi in pairwise(levels):
        x, y = start + lo * Z, start + hi * Z
        t = y - band * Z
        face(part, x, x + u, t + u, t)
        face(shadow, t, t + u, y + u, y)
    for i in range(1, bays):
        p = start + u * (i / bays)
        q = p + 0.093 * n
        r = q + 0.072 * u.normalized()
        for x, y in [(p, q), (q, r), (r, r - 0.093 * n)]:
            face(
                shadow,
                x + levels[0] * Z,
                y + levels[0] * Z,
                y + levels[-1] * Z,
                x + levels[-1] * Z,
            )


def floors(top):
    return [0, 6.5, 12.8, 18.3, 24, 31.5, 37.5, 43.5, 49.5, 55.5, DECK] + [
        HIGH - i * BAY / 4
        for i in range(53, -5, -1)
        if HIGH - i * BAY / 4 <= top + 0.001
    ]


def podium():
    # Greenwich Street 与塔身斜交。共享平台的外边线，保留斜切角。
    path = [(-56, -28.5), (-31.15, -28.5), (-31.15, 28.5), (-68.2, 28.5)]
    prism(shadow, path, 0, 0.6)
    prism(rim, path, DECK - 0.45, 0.45)
    for i, (a, b) in enumerate(zip(path, path[1:] + path[:1])):
        if i == 1:
            continue
        levels = [0.6, 6.5, 12.4, 18.3, 24, 31.5, 37.5, 43.5, 49.5, 55.5, DECK - 0.45]
        count = [4, 0, 5, 7][i]
        wall_grid(a, b, levels, wall, count * 3, 0.37)
        d = Vector((*b, 0)) - Vector((*a, 0))
        n = d.cross(Z).normalized()
        for j in range(count + 1):
            p = Vector((*a, 0)) + d * (j / count) + 0.33 * n
            box(metal, p.x, p.y, 0, 1.07, 1.07, DECK)
        for z in [18.3, 31.5]:
            p, q = [Vector((*v, z)) + 0.14 * n for v in (a, b)]
            face(rim, p, q, q + 1.4 * Z, p + 1.4 * Z)
        p, q = [Vector((*v, DECK)) for v in (a, b)]
        face(wall, p, q, q + 1.36 * Z, p + 1.36 * Z)
        rim.tube(p + 1.36 * Z, q + 1.36 * Z, 0.072, 5)
    # 门廊、玻璃门与露台坐凳。
    for y in (-13, 0, 13):
        x = -62.1 - y * 12.2 / 57
        box(shadow, x - 1.18, y, 0, 0.35, 9, 4.12)
        box(rim, x - 2.06, y, 4.12, 3.7, 9.4, 0.24)
        for j in range(-3, 4):
            box(metal, x - 1.42, y + j * 1.4, 0, 0.12, 0.09, 4.12)
        for sign in (-1, 1):
            rim.tube(
                (x - 3.84, y + sign * 3.7, 4.29),
                (x - sign * 0.8, y + sign * 3.7, 8.1),
                0.076,
                6,
            )
    for y in range(-21, 26, 9):
        box(shadow, -44, y, DECK, 6, 2.7, 0.58)
        box(rim, -44, y, DECK + 0.58, 6.2, 2.9, 0.12)


def truss(x, s):
    # 两排箱形弦杆之间逐跨交替的斜撑。深色侧板与浅色前缘分离。
    side = 1 if x > 0 else -1
    top = HIGH if s == 1 else LOW
    for y in [INNER, OUTER]:
        box(metal, x, y * s, 0, 1.12, 1.16, top)
        box(rim, x + side * 0.61, y * s, 0, 0.13, 0.85, top)
    for j in range(0 if s == 1 else 4, 14):
        z = HIGH - 1.78 - j * BAY
        y1, y2 = (INNER, OUTER) if j % 2 == 0 else (OUTER, INNER)
        a, b = Vector((x, y1 * s, z - 0.68)), Vector((x, y2 * s, z - BAY - 0.68))
        cross = Vector((side, 0, 0))
        normal = cross.cross(b - a).normalized() * 0.55
        left, right = a + 0.52 * cross, b + 0.52 * cross
        for sign in (-1, 1):
            p, q = left + sign * normal, right + sign * normal
            if sign == -1:
                p, q = q, p
            face(metal, p, q, q - 1.04 * cross, p - 1.04 * cross)
        face(
            shadow,
            a - 0.52 * cross + normal,
            b - 0.52 * cross + normal,
            b - 0.52 * cross - normal,
            a - 0.52 * cross - normal,
        )
        face(rim, left - normal, right - normal, right + normal, left + normal)
        box(
            metal,
            x - 0.19 * side,
            s * (INNER + OUTER) / 2,
            z - 1.19,
            0.85,
            OUTER - INNER,
            1.19,
        )
        box(
            shadow,
            x - 0.89 * side,
            s * (INNER + OUTER) / 2,
            z - 3.12,
            0.17,
            OUTER - INNER,
            2.2,
        )
        for y in (INNER, OUTER):
            box(rim, x + side * 0.71, s * y, z - 1.29, 0.15, 1.23, 1.25)


def tower():
    # 从南侧开始逆时针走一圈，东西两端玻璃带突出，支撑落在两侧凹槽里。
    for s, top in [(1, HIGH), (-1, LOW)]:
        levels = floors(top)
        wall_grid((DEPTH * s, WIDTH * s), (-DEPTH * s, WIDTH * s), levels, wall, 35)
        for x in [-15.65, -5.22, 5.22, 15.65]:
            box(metal, x, WIDTH * s, 0, 0.94, 1.08, top)
            box(rim, x, (WIDTH + 0.56) * s, 0, 0.62, 0.1, top)
        for z in (63.0, 69.5, 76.0):
            box(shadow, 0, (WIDTH + 0.13) * s, z, 53.4, 0.16, 4.15)
        box(metal, 0, 23.46 * s, top - 0.69, 53.52, 14.6, 0.69)
        box(rim, 0, WIDTH * s, top, 53.54, 0.23, 1.32)
        for t in (-1, 1):
            a, b = (DEPTH * t, PANEL * s), (DEPTH * t, WIDTH * s)
            wall_grid(*((a, b) if t * s > 0 else (b, a)), levels, glass, 9)
            box(rim, DEPTH * t, 23.5 * s, top, 0.24, 14.39, 1.32)
            truss(t * 27.85, s)
            a, b = (END * t, PANEL * s), (DEPTH * t, PANEL * s)
            wall_grid(*((a, b) if t * s > 0 else (b, a)), levels, shadow, 3)
        # 凹进的北、南立面与玻璃端墙之间留出折角，屋顶不沿两翼外侧继续向上。
        upper = [z for z in floors(HIGH + BAY) if z >= top - 0.001] + [
            LOUVRE,
            310,
            315,
            320,
            323,
        ]
        wall_grid((DEPTH * s, 20.1 * s), (-DEPTH * s, 20.1 * s), upper, wall, 35)
        for t in (-1, 1):
            a, b, c = (
                (END * t, PANEL * s),
                (DEPTH * t, PANEL * s),
                (DEPTH * t, 20.1 * s),
            )
            for start, stop, part in [(a, b, shadow), (b, c, wall)]:
                wall_grid(
                    *((start, stop) if t * s > 0 else (stop, start)), upper, part, 3
                )
            box(metal, t * 27.85, s * INNER, top, 1.04, 0.85, 323 - top)
        for x in [-25.8, -15.65, -5.22, 5.22, 15.65, 25.8]:
            box(metal, x, 20.32 * s, top, 0.73, 0.66, 323 - top)
        box(shadow, 0, 18.2 * s, 322.8, 53.45, 3.83, 0.22)
    for s in (-1, 1):
        wall_grid(
            (END * s, -PANEL * s),
            (END * s, PANEL * s),
            floors(HIGH + BAY) + [LOUVRE],
            glass,
            22,
            0.17,
        )
        for z in (63, 69.5, 76):
            box(shadow, (END + 0.15) * s, 0, z, 0.14, 32.48, 4.46)


def crown():
    # 顶层设备百叶和高于设备房的四面透空屏。
    box(shadow, 0, 0, LOUVRE, 2 * END - 0.1, 32.46, 321.1 - LOUVRE)
    box(metal, 0, 0, 321.1, 2 * END - 0.2, 32.55, 0.47)
    for s in (-1, 1):
        for j in range(8):
            z = 305.91 + j * 1.976
            box(wall, (END + 0.07) * s, 0, z, 0.22, 32.48, 0.89)
            box(metal, (END + 0.26) * s, 0, z + 0.86, 0.6, 32.52, 0.14)
        for j in range(-11, 12):
            box(metal, END * s, j * 1.47, 321.1, 0.24, 0.19, TOP - 321.1)
        for z in [321.7, 324.06, TOP - 0.31]:
            box(metal, END * s, 0, z, 0.29, 32.55, 0.31)
        for j in range(-17, 18):
            box(metal, j * 1.53, 20.05 * s, 323, 0.18, 0.24, 4.88)
        for z in [323.02, 324.31, 327.74]:
            box(metal, 0, 20.05 * s, z, 52.6, 0.29, 0.26)
        for j in range(6):
            x = -26.1 + j * 8.7
            rim.tube((x, 20.08 * s, 323.35), (x + 8.7, 20.08 * s, 327.76), 0.1, 5)
        for y in (-6.8, 6.8):
            box(shadow, s * 11.15, y, 321.57, 17.2, 9.5, 2.4)
            for j in range(10):
                box(metal, s * 11.15 - 7.4 + j * 1.63, y, 323.97, 0.69, 9.58, 0.24)


podium()
tower()
crown()
for part, name, color in [
    (glass, "A Curtain wall", (0.077, 0.174, 0.302)),
    (wall, "B Terrace wings", (0.162, 0.301, 0.44)),
    (shadow, "C Spandrels and joints", (0.035, 0.059, 0.093)),
    (metal, "D Stainless steel", (0.407, 0.481, 0.549)),
    (rim, "E Braces and rails", (0.766, 0.8, 0.827)),
]:
    part.build(name, material(name, color))
export_model("three-world-trade-center", "Three World Trade Center", TOP)
