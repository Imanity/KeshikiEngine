"""芝加哥威利斯大厦 · Tamatamatori · CC BY 4.0。+X 向街区东，原点在西天线正下方。"""

from itertools import pairwise

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()


glass, pier, grille, mast, trim, sky = [Part() for _ in range(6)]
Z = Vector((0, 0, 1))
FOOT = 0.3048
SPAN = 75 * FOOT
HALF = SPAN / 2
CENTER = 13.5 + HALF
ROOF = 1432 * FOOT
SKYDECK = 1353 * FOOT
# 名义层号对应退台标高，并非逐层施工标高。西筒和中央筒直达主屋面。
LEVELS = {
    (-1, 1): 50,
    (1, -1): 50,
    (-1, -1): 66,
    (1, 1): 66,
    (0, 1): 90,
    (0, -1): 90,
    (1, 0): 90,
    (-1, 0): 109,
    (0, 0): 109,
}
HEIGHT = {
    0: 0,
    4: 17.8,
    50: 658 * FOOT,
    66: 874 * FOOT,
    90: 1186 * FOOT,
    103: SKYDECK,
    109: ROOF,
}
VENTS = {29, 30, 31, 32, 64, 65, 88, 89, 107, 108}
DIRECTIONS = [(0, -1), (1, 0), (0, 1), (-1, 0)]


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


def level(i):
    if i in HEIGHT:
        return HEIGHT[i]
    a, b = next((a, b) for a, b in pairwise(HEIGHT) if a < i < b)
    return HEIGHT[a] + (HEIGHT[b] - HEIGHT[a]) * (i - a) / (b - a)


def front(part, origin, u, normal, x, depth, z, w, h):
    a = origin + normal * depth + u * x + Z * z
    b = a + u * w
    face(part, a, b, b + Z * h, a + Z * h)


def facade(center, dx, dy, start, stop):
    # 邻筒以上才有外墙。柱距 15 英尺，深色竖肋、层间铝板和窗带按米建模。
    n = Vector((dx, dy, 0))
    u = Z.cross(n)
    origin = center + n * (HALF + 0.12) - u * HALF
    a, b = level(start), level(stop)
    for i in range(start, stop):
        z = level(i)
        h = level(i + 1) - z
        if i in VENTS:
            front(grille, origin, u, n, 0, 0, z, SPAN, h)
            for j in range(5):
                front(pier, origin, u, n, 0, 0.084, z + (j + 0.5) * h / 5, SPAN, 0.082)
        else:
            band = 0.42 if i < 4 or i == 103 else 1.33
            front(
                sky if i == 103 or i < 4 else glass,
                origin,
                u,
                n,
                0,
                0,
                z,
                SPAN,
                h - band,
            )
            front(pier, origin, u, n, 0, 0, z + h - band, SPAN, band)
    for j in range(16):
        x = j * SPAN / 15
        major = j % 3 == 0
        depth = 0.37 if major else 0.086
        w = 0.71 if major else 0.082
        lo = max(0, x - w / 2)
        hi = min(SPAN, x + w / 2)
        front(pier if major else grille, origin, u, n, lo, depth, a, hi - lo, b - a)
        for sign, e in [(-1, lo), (1, hi)]:
            p = origin + u * e + Z * a
            q = p + n * depth
            if sign > 0:
                p, q = q, p
            face(grille, p, q, q + Z * (b - a), p + Z * (b - a))
        if major:
            front(trim, origin, u, n, lo, depth + 0.009, a, 0.044, b - a)
    # 女儿墙和压顶。
    c = center + n * (HALF + 0.22)
    box(pier, c.x, c.y, b - 0.34, 0.56 if dx else SPAN, SPAN if dx else 0.56, 0.46)


def shaft():
    # 明确建出地下两米，导出时保留地面以上的原始比例。
    box(pier, CENTER, 0, -2, SPAN * 3 + 0.24, SPAN * 3 + 0.24, 2)
    corners = {}
    for (ix, iy), top in LEVELS.items():
        x, y = CENTER + ix * SPAN, iy * SPAN
        center = Vector((x, y, 0))
        z = level(top)
        box(pier, x, y, z - 0.25, SPAN + 0.23, SPAN + 0.23, 0.25)
        for dx, dy in DIRECTIONS:
            bottom = LEVELS.get((ix + dx, iy + dy), 0)
            if bottom >= top:
                continue
            facade(center, dx, dy, bottom, top)
            for k in (-1, 1):
                key = 2 * ix + dx + k * dy, 2 * iy + dy + k * dx
                lo, hi = corners.get(key, (bottom, top))
                corners[key] = min(lo, bottom), max(hi, top)
        if top < 90:
            # 四个低位退台的圆形设备房。
            cylinder(grille, x, y, [(4.18, z), (4.18, z + 3.7)])
            cylinder(pier, x, y, [(4.32, z + 3.7), (4.32, z + 4.08)])
            for j in range(4):
                cylinder(
                    pier, x, y, [(4.23, z + 0.7 + j * 0.8), (4.23, z + 0.82 + j * 0.8)]
                )
        if top == 90:
            for k in (-1, 1):
                box(
                    grille,
                    x + ix * 4 + k * iy * 4.15,
                    y + iy * 4 + k * ix * 4.15,
                    z,
                    4.2,
                    4.2,
                    0.82,
                )
    # 填平转角处空隙。相邻面共用一根角柱。
    for (i, j), (lo, hi) in sorted(corners.items()):
        x, y = CENTER + i * HALF, j * HALF
        box(pier, x, y, level(lo), 0.87, 0.87, level(hi) - level(lo))


def cylinder(part, x, y, profile, n=16):
    k = len(part.v)
    part.shell(profile, n)
    for i in range(k, len(part.v)):
        part.v[i] += Vector((x, y, 0))


def ledges():
    # 103 层正西侧五个外伸玻璃箱，平台外伸 4.3 英尺。
    length = 4.3 * FOOT
    wall = CENTER - 3 * HALF - 0.49
    for i in range(-2, 3):
        y = i * SPAN / 5
        box(sky, wall - length / 2, y, SKYDECK, length, 3.22, 2.99)
        for z in (SKYDECK - 0.18, SKYDECK + 2.99):
            box(trim, wall - length / 2, y, z, length + 0.11, 3.35, 0.18)
        for sign in (-1, 1):
            box(trim, wall - length, y + sign * 1.55, SKYDECK, 0.11, 0.13, 3)
            box(grille, wall - 0.45, y + sign * 1.45, SKYDECK + 3.17, 1.95, 0.2, 0.28)


def equipment():
    box(grille, 13.5, 0, ROOF, 15.4, 12.6, 442.1 - ROOF)
    for j in range(6):
        box(pier, 13.5, 0, ROOF + 0.7 + j * 0.84, 15.56, 12.8, 0.16)
    for s in (-1, 1):
        for j in range(4):
            box(trim, 7.8 + j * 3.8, s * 7.7, ROOF, 2.78, 1.87, 1.42)
        for x in (3, 6, 8, 19, 21, 24):
            cylinder(trim, x, 7.95 * s, [(0.105, ROOF), (0.105, ROOF + 6.2 + x % 5)], 7)
    for i in range(3):
        grille.tube((6, 4 * i - 4, 442.1), (21, 4 * i - 4, 446.5), 0.094, 5)
        grille.tube((21, 4 * i - 4, 442.1), (6, 4 * i - 4, 446.5), 0.094, 5)


def aerial(x, top, west):
    # 2026 年更换天线后的近似节段。两侧支架、短杆和顶部灯具单独建模。
    collar = 459.3 if west else 465.4
    head = top - (22.7 if west else 14.7)
    cylinder(
        mast,
        x,
        0,
        [
            (2.3, ROOF),
            (2.3, ROOF + 2.5),
            (1.93, ROOF + 2.5),
            (1.93, collar),
            (1.71, collar),
            (1.71, head - 21.5),
            (1.49, head - 21.5),
            (1.49, head - 1.8),
            (1.12, head - 1.8),
            (1.12, head),
            (0.49, head),
            (0.49, top - 8.5),
            (0.33, top - 8.5),
            (0.33, top - 0.6),
        ],
    )
    for z, r, h in [
        (collar, 2.32, 0.51),
        (head - 21.6, 1.79, 0.19),
        (head - 0.16, 1.29, 0.46),
        (top - 8.6, 0.7, 0.86),
        (top - 0.65, 0.52, 0.65),
    ]:
        cylinder(grille if z > head - 1 else trim, x, 0, [(r, z), (r, z + h)], 12)
    # 顶端灯具最高点居中。
    for s in (-1, 1):
        y = s * 7.5
        z = collar + 2.25
        cylinder(
            trim,
            x,
            y,
            [(0.235, ROOF), (0.235, z + 16), (0.31, z + 16), (0.31, z + 29.4)],
            8,
        )
        for h in [z, z - 1.2]:
            trim.tube((x, 0, h), (x, y, h), 0.22, 7)
        for j in range(4):
            a = s * j * 1.875
            grille.tube(
                (x, a, z - (j % 2) * 1.2),
                (x, a + 1.875 * s, z - ((j + 1) % 2) * 1.2),
                0.12,
                5,
            )
        for h in (z + 17, z + 21, z + 25, z + 29):
            cylinder(grille, x, y, [(0.34, h), (0.34, h + 0.18)], 8)
        box(trim, x + 1.84 * s, 0, ROOF, 0.22, 0.35, collar - ROOF)
    box(grille, x + 0.71, 0, top - 2.8, 1.12, 0.31, 0.49)


shaft()
ledges()
equipment()
aerial(0, 527.0, True)
aerial(27, 524.9, False)
for part, name, color in [
    (glass, "A Bronze solar glass", (0.03, 0.063, 0.113)),
    (pier, "B Anodized aluminium", (0.056, 0.071, 0.093)),
    (grille, "C Louvers and frames", (0.011, 0.017, 0.028)),
    (mast, "D Broadcast antennas", (0.855, 0.867, 0.886)),
    (trim, "E Metal trim", (0.222, 0.256, 0.291)),
    (sky, "F Skydeck and lobby", (0.126, 0.232, 0.315)),
]:
    part.build(name, material(name, color))
export_model("willis-tower", "Willis Tower", 527)
