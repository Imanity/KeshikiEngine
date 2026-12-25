"""帝国大厦 · Tamatamatori · CC BY 4.0。建筑坐标 +X 朝第五大道，+Y 朝 34 街。"""

from math import pi, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material, point

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

glass, stone, silver, iron, trim = [Part() for i in range(5)]
up = Vector((0, 0, 1))
X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))


def face(part, pts):
    i = len(part.v)
    part.v.extend(pts)
    part.face(*range(i, i + len(pts)))


# 先保留石墙的矩形分区，在同一平面拼接玻璃、横档和窗间柱。
# 窗后没有完整墙面，长焦远景不会因深度精度而交替画出墙和窗。
walls = {}


def wall_key(front, depth):
    return round(front.x), round(front.y), round(depth, 4)


def cut_row(front, depth, left, right, lo, hi):
    key = wall_key(front, depth)
    remaining = []
    removed = 0
    for a, b, z, t in walls[key]:
        l0, r0, z0, t0 = max(a, left), min(b, right), max(z, lo), min(t, hi)
        if l0 >= r0 or z0 >= t0:
            remaining.append((a, b, z, t))
            continue
        removed += (r0 - l0) * (t0 - z0)
        for x, y, u, v in [(a, b, z, z0), (a, b, t0, t), (a, l0, z0, t0), (r0, b, z0, t0)]:
            if y - x > 1e-5 and v - u > 1e-5:
                remaining.append((x, y, u, v))
    if abs(removed - (right - left) * (hi - lo)) > 0.001:
        raise ValueError(f"窗带未落在一整面墙内 {key} {left}–{right} m")
    walls[key] = remaining


def fill_walls():
    for (x, y, d), rects in walls.items():
        f = Vector((x, y, 0))
        side = up.cross(f)
        for a, b, z, t in rects:
            face(stone, [f * d + side * u + up * v for u, v in [(a, z), (b, z), (b, t), (a, t)]])


def prism(part, ring, lo, hi):
    """水平截面沿逆时针排列。"""
    n = len(ring)
    first = len(part.v)
    for z in (lo, hi):
        part.v.extend(Vector((x, y, z)) for x, y in ring)
    part.face(*reversed(range(first, first + n)))
    part.face(*range(first + n, first + 2 * n))
    for i in range(n):
        a, b = first + i, first + (i + 1) % n
        p, q = part.v[a], part.v[b]
        side = (q - p).normalized()
        if part is stone and (abs(side.x) < 1e-6 or abs(side.y) < 1e-6):
            front = side.cross(up)
            key = wall_key(front, p.dot(front))
            walls.setdefault(key, []).append((p.dot(side), q.dot(side), lo, hi))
        else:
            part.face(a, b, b + n, a + n)


def box(part, x, y, w, d, lo, hi):
    prism(part, [(x - w, y - d), (x + w, y - d), (x + w, y + d), (x - w, y + d)], lo, hi)


def octagon(part, x, y, cut, lo, hi):
    prism(
        part,
        [
            (-x + cut, -y),
            (x - cut, -y),
            (x, -y + cut),
            (x, y - cut),
            (x - cut, y),
            (-x + cut, y),
            (-x, y - cut),
            (-x, -y + cut),
        ],
        lo,
        hi,
    )


def bays(front, depth, left, right, lo, hi, floors, pairs, ends=False):
    """深色竖窗带连续越过楼板，铝合金横档区分楼层，石灰岩窗间柱贯穿立面。"""
    side = up.cross(front)

    def p(x, d, z):
        return side * x + front * d + up * z

    cut_row(front, depth, left, right, lo, hi)

    def band(part, a, b, z0, z1):
        face(part, [p(a, depth, z0), p(b, depth, z0), p(b, depth, z1), p(a, depth, z1)])

    previous = left
    pitch = (right - left) / pairs
    for i in range(pairs):
        center = left + (i + 0.5) * pitch
        single = ends and i in (0, pairs - 1)
        gap = min(0.82, pitch * 0.155)
        for x in [center] if single else [center - gap, center + gap]:
            a, b = x - gap * 0.9, x + gap * 0.9

            band(stone, previous, a, lo, hi)
            start = lo
            for j in range(1, floors):
                z = lo + (hi - lo) * j / floors
                band(glass, a, b, start, z - 0.32)
                band(silver, a, b, z - 0.32, z + 0.32)
                start = z + 0.32
            band(glass, a, b, start, hi)
            previous = b
    band(stone, previous, right, lo, hi)


def base():
    # 裙房相对塔轴略偏向 34 街，主入口位于第五大道。
    box(stone, 0, 2.8, 64.7, 29.6, -2, 18.6)
    box(silver, 0, 2.8, 64.98, 29.88, 17.7, 18.9)
    for f in (X, -X, Y, -Y):
        if f.x:
            d = 64.7
            c = 2.8 * f.x
            w = 29.4
        else:
            d = 29.6 + 2.8 * f.y
            c = 0
            w = 64.5
        entrance = 9 if f == X else 5
        for sign in (-1, 1):
            a, b = sorted([c + sign * entrance, c + sign * w])
            bays(f, d, a, b, 0.4, 6, 1, round((b - a) / 5))
            bays(f, d, a, b, 7, 17.2, 3, round((b - a) / 5))
        bays(f, d, c - entrance, c + entrance, 0.5, 16.7, 1, 3)
        for j in (-1, 1):
            q = f * (d + 0.35) + up.cross(f) * (c + j * entrance)
            box(stone, q.x, q.y, 1, 1, 0, 19.5)
    for j in (-1, 0, 1):
        box(iron, 65.7, 2.8 + 5 * j, 1.5, 2.4, 4.2, 4.55)


def shaft():
    # 21、25、30 层的退进在长短立面上交错。中段平面呈 H 形，中央凹槽一直延伸到 81 层。
    for lo, hi, w, d, cut, recess, floors in [
        (18.6, 78, 47, 25.1, 14, 20.6, 16),
        (78, 92, 35.6, 25.1, 14, 20.6, 4),
        (92, 111, 33.8, 20.6, 9, 14.45, 5),
        (111, 263, 27.9, 20.6, 9, 14.45, 42),
        (263, 296.5, 25.9, 18.65, 10.9, 14.45, 9),
    ]:
        # 两翼和中央联廊。低区另有朝东西的短翼。
        wing = 35.45 if lo < 78 else 27.9 if lo == 92 else w
        half = [(-wing, -d), (-cut, -d), (-cut, -recess), (cut, -recess), (cut, -d), (wing, -d)]
        if w > wing:
            half.extend([(wing, -recess), (w, -recess), (w, recess), (wing, recess)])
        prism(stone, half + [(-x, -y) for x, y in half], lo, hi)
        for f in (Y, -Y):
            for j in (-1, 1):
                a, b = sorted([j * wing, j * cut])
                bays(f, d, a, b, lo + 0.45, hi - 1.55, floors, 4 if lo < 263 else 3)
                if w > wing:
                    a, b = sorted([j * wing, j * w])
                    bays(f, recess, a, b, lo + 0.45, hi - 0.95, floors, 2)
            bays(f, recess, -cut, cut, lo + 0.25, hi - 0.5, floors, 5 if cut > 11 else 3)
        for f in (X, -X):
            extent = d if w == wing else recess
            bays(f, w, -extent, extent, lo + 0.55, hi - 1.55, floors, 7 if extent > 18 else 5, True)
            if w > wing:
                for j in (-1, 1):
                    a, b = sorted([j * recess, j * d])
                    bays(f, wing, a, b, lo + 0.55, hi - 1.55, floors, 1)
    # 顶部设备层、露天观景台与后退的机房，带切角。
    octagon(stone, 22.6, 14.5, 2.2, 296.5, 313.2)
    octagon(stone, 21.2, 13.4, 1.8, 313.2, 320.1)
    octagon(silver, 21.45, 13.65, 1.85, 319.95, 320.45)
    for f in (Y, -Y, X, -X):
        a = 19.8 if f.y else 11.7
        d = 14.5 if f.y else 22.6
        bays(f, d, -a, a, 297, 308.5, 3, 7 if f.y else 4)
        bays(f, 13.4 if f.y else 21.2, -a + 0.75, a - 0.75, 314.1, 317.7, 1, 7 if f.y else 4, True)
        for j in range(-3, 4):
            q = f * (d + 0.14) + up.cross(f) * (j * a / 3.35)
            box(stone, q.x, q.y, 0.47, 0.47, 297, 309.25 - abs(j) * 0.5)
        side = up.cross(f)
        for level in (321.3, 322.15):
            iron.tube(f * (d - 1) + up * level - side * a, f * (d - 1) + up * level + side * a, 0.083, 5)
        for i in range(-8, 9):
            q = f * (d - 1) + side * a * i / 8
            iron.tube(q + up * 320.1, q + up * 322.2, 0.067, 4, False)
    for w, d, z, top in [
        (16.2, 10.2, 320.1, 323),
        (15, 9.35, 323, 325.5),
        (11.6, 8.6, 325.5, 328.4),
        (10.7, 8, 328.4, 331.2),
    ]:
        octagon(glass, w, d, 1.25, z, top)
        octagon(silver, w + 0.38, d + 0.38, 1.25, top - 0.84, top + 0.12)

    # 西北角检修架与竖向天线，站在 34 街一侧能看见它伸出楼体。
    for z in [297.2, 300.5, 311.5]:
        box(iron, -21.7, 15.6, 1.07, 2.2, z, z + 0.22)
    for x in [-22.5, -20.9]:
        iron.tube((x, 14.9, 297), (x, 14.9, 311.6), 0.14, 6)
        iron.tube((x, 14.9, 298), (x, 17.5, 300.5), 0.1, 5)
    silver.tube((-21.7, 17.5, 300.7), (-21.7, 17.5, 311.6), 0.58, 10)


def mooring_mast():
    # 四根阶梯状翼肋包住玻璃与铝板组成的圆柱。顶部保留 102 层环形观景窗。
    glass.shell([(5.55, 330), (5.52, 370.5), (5.7, 371.1), (5.7, 375.6)], 48)
    for i in range(4):
        angle = i * pi / 2 + pi / 4
        f = point(1, angle, 0)
        side = up.cross(f)
        for j in range(-5, 5):
            a = angle + j * 0.102
            b = a + 0.102
            face(
                silver,
                [point(5.64, a, 330), point(5.64, b, 330), point(5.64, b, 371.2), point(5.64, a, 371.2)],
            )
        for j in range(-2, 3):
            a = angle + pi / 4 + j * 0.101
            silver.tube(point(5.58, a, 330), point(5.58, a, 370.9), 0.082, 5, False)
        for step, r in enumerate((9.8, 8.53, 7.2)):
            top = 336 + step * 5.4
            for sign in (-1, 1):
                a = f * (r - 1.94) + side * (sign * 1.8)
                b = f * r + side * (sign * 0.87)
                pts = [a + up * 330, b + up * 330, b + up * top, a + up * (top + 2.3)]
                face(silver, pts if sign < 0 else pts[::-1])

            def pair(d, w, z, f=f, side=side):
                return [f * d + side * w * k + up * z for k in (-1, 1)]

            a, b = pair(r, 0.87, 330)
            c, d = pair(r, 0.87, top)
            e, g = pair(r - 1.94, 1.8, top + 2.3)
            face(silver, [a, b, d, c])
            face(silver, [c, d, g, e])
    for z in (371.1, 375.2):
        silver.hoop(5.98, z, 0.59, 0.55, 40)
    for i in range(24):
        a = i * pi / 12
        silver.tube(point(5.74, a, 371), point(5.74, a, 375.2), 0.104, 5, False)
    silver.shell([(5.9, 375.4), (5.34, 376.9), (5.34, 379.35), (4.88, 381)], 40)
    for z, r in [(377, 5.6), (378.6, 5.58), (380.65, 5.87)]:
        silver.hoop(r, z, 0.42, 0.77, 40)


def radio():
    # 黑色检修环、中央芯柱和两段逐渐变细的广播桁架。
    iron.shell(
        [
            (4.85, 380),
            (5.9, 380.5),
            (5.9, 381.5),
            (3.3, 382.1),
            (2.34, 382.5),
            (2.34, 390),
            (1.31, 391.1),
            (1.03, 401),
            (0.78, 418.8),
            (0.36, 419.5),
            (0.29, 434.4),
            (0.13, 443.2),
        ],
        20,
    )
    for z, r, h in [(382.3, 3.18, 0.45), (389.8, 3.85, 1.45), (417.45, 2.1, 0.67), (435, 0.72, 0.4)]:
        iron.shell([(r * 0.77, z - h), (r, z - h * 0.25), (r, z + h * 0.29), (r * 0.65, z + h * 0.55)], 16)
    for bottom, top, r0, r1, n in [
        (381.8, 389.7, 2.88, 2.84, 3),
        (390.2, 417.5, 1.96, 1.38, 10),
        (417.5, 434.7, 0.84, 0.58, 9),
    ]:
        for j in range(4):

            def post(i, j=j, r0=r0, r1=r1, bottom=bottom, top=top, n=n):
                return point(r0 + (r1 - r0) * i / n, j * pi / 2 + pi / 4, bottom + (top - bottom) * i / n)

            iron.tube(post(0), post(n), 0.142 if r0 > 1 else 0.088, 6)
            for i in range(n):
                a, b, c = post(i), post(i + 1, j + 1), post(i, j + 1)
                iron.tube(a, b, 0.083, 4, False)
                iron.tube(a, c, 0.083, 4, False)
                trim.tube(c, post(i + 1), 0.044, 4, False)
    for z in (396, 401, 408, 412, 417, 421, 425, 429, 432, 435, 438):
        for i in range(4):
            a = pi * i / 2
            iron.tube(point(0.27, a, z), point(1 if z > 420 else 2.07, a, z), 0.091, 5)
    silver.tube((0.25, 2.37, 389), (0.25, 2.37, 400), 0.38, 8)
    for k in range(3):
        f = point(1, k * tau / 3 + 0.35, 0)
        for z in range(383, 389):
            trim.tube(f * 2.78 + up * z, f * 2.78 + up * (z + 0.54), 0.27, 7)
    for i in range(4):
        a = i * pi / 2 + pi / 4
        for j in range(1, 11):
            z = 330 + j * 3.76
            trim.tube(point(5.59, a + 0.515, z), point(5.59, a + pi / 2 - 0.515, z), 0.061, 4)


base()
shaft()
fill_walls()
mooring_mast()
radio()
for part, name, color in [
    (glass, "A Recessed window strips", (0.038, 0.063, 0.104)),
    (stone, "B Limestone piers", (0.66, 0.585, 0.487)),
    (iron, "C Broadcast lattice", (0.092, 0.11, 0.13)),
    (silver, "D Aluminum and mullions", (0.42, 0.48, 0.53)),
    (trim, "E Secondary braces", (0.28, 0.31, 0.34)),
]:
    part.build(name, material(name, color))
export_model("empire-state-building", "Empire State Building", 443.2)
