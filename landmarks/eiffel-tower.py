"""埃菲尔铁塔 · Tamatamatori · CC BY 4.0。用 Blender 后台运行。"""

from itertools import pairwise
from math import cos, sin

import bpy
from mathutils import Vector

from eiffel_profile import FIRST, HEIGHT, LEGS, SECOND, SHAFT, THIRD
from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
stone, chords, web, arches, floors, glass, aerial, trim = [Part() for _ in range(8)]


def turn(p, i):
    x, y, z = p
    return Vector(((x, y), (-y, x), (-x, -y), (y, -x))[i] + (z,))


def box(part, x, y, z0, z1, rx, ry, top=1):
    start = len(part.v)
    for z, s in [(z0, 1), (z1, top)]:
        part.v.extend(
            Vector((x + i * rx * s, y + j * ry * s, z)) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        )
    part.face(*reversed(range(start, start + 4)))
    part.face(*range(start + 4, start + 8))
    for k in range(4):
        a, b = start + k, start + (k + 1) % 4
        part.face(a, b, b + 4, a + 4)


def ring(part, r, inside, z0, z1):
    # 构成中空方环，俯看仍能透过平台中央。
    for axis in (-1, 1):
        center = axis * (r + inside) / 2
        half = (r - inside) / 2
        box(part, 0, center, z0, z1, r, half)
        box(part, center, 0, z0, z1, half, inside)


def beam(part, a, b, r):
    # 节点埋在交接梁内，杆件端部不封盖。
    part.tube(a, b, r, n=4, cap=False)


def lattice(a, b, c, d, n, r):
    # a,b 为下弦的左右端，c,d 为上弦的左右端。
    for j in range(n):
        beam(web, a.lerp(b, j / n), c.lerp(d, (j + 1) / n), r)
        beam(web, a.lerp(b, (j + 1) / n), c.lerp(d, j / n), r)


def leg_ring(side, level):
    z, x, w = level
    return [turn((a, b, z), side) for a, b in [(x, x), (x - w, x), (x - w, x - w), (x, x - w)]]


def legs(side):
    x, y, _ = turn((50.7, 50.7, 0), side)
    # 基础在源模型内下延，与转换配方的深度一致，保持地上各层按 1:1 输出。
    box(stone, x, y, -2, 1.2, 11.75, 11.75)
    box(stone, x, y, 1.2, 4, 11.4, 11.4, 0.85)
    box(chords, x, y, 4, 5.1, 8.85, 8.85)
    for lower, upper in pairwise(LEGS):
        bottom, top = leg_ring(side, lower), leg_ring(side, upper)
        for i in range(4):
            a, b = bottom[i - 1], bottom[i]
            c, d = top[i - 1], top[i]
            beam(chords, a, c, 0.67 if lower[0] < 58 else 0.52)
            beam(chords, a, b, 0.43)
            lattice(a, b, c, d, 1, 0.37)
            # 腹杆内分成四个小三角，内侧斜向升降机轨道贯穿各节。
            m = a.lerp(c, 0.5)
            beam(web, m, b.lerp(d, 0.5), 0.23)
            beam(web, m, a.lerp(b, 0.5), 0.21)
            beam(web, m, c.lerp(d, 0.5), 0.21)
            beam(web, b.lerp(d, 0.5), a.lerp(b, 0.5), 0.21)
            beam(web, b.lerp(d, 0.5), c.lerp(d, 0.5), 0.21)
        for t in (0.35, 0.65):
            beam(floors, bottom[1].lerp(bottom[3], t), top[1].lerp(top[3], t), 0.73)


def arch(side):
    # 装饰拱与塔腿共面，向上向内倾斜。约 74 m 的净跨在两端收入塔腿。
    def at(x, z):
        return turn((x, -60.42 + 0.449 * z, z), side)

    def span_x(t, r):
        # 拱脚向外展，端头与倾斜塔腿的内弦相接。
        return r * sin(t) * (1 + 0.115 * sin(t) ** 2)

    def rib(t, r):
        return at(span_x(t, r), 3.96 + r * cos(t))

    for sign in (-1, 1):
        foot = at(sign * 37.2, 17.35)
        beam(arches, rib(sign * 1.14, 39.42), foot, 0.45)
        beam(arches, rib(sign * 1.14, 37.38), foot, 0.45)

    for j in range(-20, 20):
        a, b = j * 0.057, (j + 1) * 0.057
        for r, w in [(37.38, 0.37), (38.32, 0.26), (39.42, 0.36)]:
            beam(arches, rib(a, r), rib(b, r), w)
        beam(arches, rib(a, 37.38), rib(a, 39.42), 0.18)
        beam(arches, rib(a, 37.38), rib(b, 39.42), 0.14)
        if -13 <= j < 13:
            foot = rib(a, 39.42)
            # 拱肩上方每格小拱与第一层承重带衔接。
            left, right = at(span_x(a, 39.42), 44.3), at(span_x(b, 39.42), 44.3)
            beam(arches, foot, left, 0.31)
            peak = left.lerp(right, 0.5)
            beam(arches, foot.lerp(left, 0.70), peak, 0.21)
            beam(arches, rib(b, 39.42).lerp(right, 0.70), peak, 0.21)
            if j < -5 or j >= 5:
                beam(web, foot, right, 0.19)
    for z0, z1, span, n in [(44.3, 50.9, 36, 16), (101.6, 111, 16.75, 6)]:

        def line(z, span=span):
            y = -60.42 + 0.449 * z if z < 60 else -19.53 + 0.24 * (z - 100.8)
            a, b = [turn((i * span, y, z), side) for i in (-1, 1)]
            beam(chords, a, b, 0.49)
            return a, b

        a, b = line(z0)
        c, d = line(z1)
        lattice(a, b, c, d, n, 0.34)
        for j in range(1, n):
            beam(trim, a.lerp(b, j / n), c.lerp(d, j / n), 0.13)


def deck(level, lower, upper, inside, bays):
    z, r = level
    if level == SECOND:
        # 二层外缘向外挑出，角部削平。用方环的四条边分别接入八边形。
        for side in range(4):
            for h, radius, cut in [
                (lower, 17.4, 1.2),
                (z - 0.85, 18.3, 1.4),
                (z, r, 2.5),
                (z + 0.43, r, 2.5),
            ]:
                floors.v.extend(turn((x, -radius, h), side) for x in (cut - radius, radius - cut))
        start = len(floors.v) - 32
        inner = len(floors.v)
        for h in (lower, z + 0.43):
            floors.v.extend(turn((-inside, -inside, h), i) for i in range(4))
        for side in range(4):
            a = start + 8 * side
            b = start + 8 * ((side + 1) % 4)
            for j in (0, 2, 4):
                floors.face(a + j, a + j + 1, a + j + 3, a + j + 2)
                floors.face(a + j + 1, b + j, b + j + 2, a + j + 3)
            c, d = inner + side, inner + (side + 1) % 4
            floors.face(a + 1, a, c, d)
            floors.face(b, a + 1, d)
            floors.face(a + 6, a + 7, d + 4, c + 4)
            floors.face(a + 7, b + 6, d + 4)
            floors.face(d, c, c + 4, d + 4)
        ring(chords, 17.25, inside, lower - 0.49, lower)
        r -= 1.6
    else:
        ring(floors, r, inside, lower, z)
        ring(chords, r + 0.28, inside - 0.1, z, z + 0.43)
        ring(chords, r + 0.19, inside, lower - 0.49, lower)
    ring(glass, r - 3.1, inside, z + 0.43, upper)
    ring(floors, r - 0.38, inside, upper, upper + 0.81)
    for side in range(4):
        for j in range(bays):
            x = (2 * j / bays - 1) * (r - 0.6)

            def post(y, h, x=x, side=side):
                return turn((x, -r + y, h), side)

            beam(chords, post(0.6, z), post(0.6, upper), 0.21)
            beam(trim, post(0, lower), post(0, z), 0.13)
            beam(trim, post(1.7, z + 0.5), post(0.1, z + 1.6), 0.14)
        for h in (lower + 0.4, z - 0.55, z + 1.5):
            beam(trim, turn((-r, -r, h), side), turn((r, -r, h), side), 0.11)


def shaft(side):
    def front(level):
        z, r = level
        return [turn((x, -r, z), side) for x in (-r, r)]

    for bottom, top in pairwise(SHAFT):
        a, b = front(bottom)
        c, d = front(top)
        scale = 0.52 + 0.48 * bottom[1] / 16
        beam(chords, a, c, 0.48 * scale)
        beam(chords, a, b, 0.40 * scale)
        beam(web, a.lerp(b, 0.5), c.lerp(d, 0.5), 0.35 * scale)
        beam(web, a.lerp(c, 0.5), b.lerp(d, 0.5), 0.24 * scale)
        lattice(a, b, c, d, 2, 0.32 * scale)
        for j in (0.25, 0.75):
            beam(trim, a.lerp(b, j), c.lerp(d, j), 0.10)
    for j in range(8):
        x = j * 1.25 - 5
        beam(chords, turn((x, -5, 264.85), side), turn((x * 1.6, -8, 274), side), 0.25)


def summit():
    # 轴线上的升降机、换乘平台、第三层观景台与分段广播天线。
    box(glass, 0, 0, 119, 274, 2.22, 2.22, 0.88)
    box(floors, 0, 0, 193, 196, 8.7, 8.7)
    box(floors, 0, 0, THIRD[0] - 3.3, THIRD[0], THIRD[1] - 0.34, THIRD[1] - 0.34, 1.04)
    box(glass, 0, 0, THIRD[0], 282, 7.15, 7.15, 0.94)
    box(floors, 0, 0, 282, 283, 7.68, 7.68)
    for side in range(4):
        for j in range(-5, 6):
            x = j * 1.44
            beam(chords, turn((x, -7.4, 276), side), turn((x, -7.4, 285), side), 0.12)
            if abs(j) == 5:
                beam(aerial, turn((x, -7.4, 282), side), turn((x, -7.4, 288.2), side), 0.18)
        beam(chords, turn((-7.4, -7.4, 285), side), turn((7.4, -7.4, 285), side), 0.14)
    aerial.shell(
        [
            (5.3, 283),
            (5.3, 286),
            (2.6, 290),
            (2.6, 294),
            (1.32, 294),
            (1.32, 303),
            (1.27, 303),
            (1.27, 307),
            (0.56, 307),
            (0.56, 324),
            (0.19, 324),
            (0.11, HEIGHT),
        ],
        16,
    )
    for h, r in [(287, 5.7), (290, 3.2), (294, 2.95), (299, 2.1), (304, 2), (307, 2.12), (322.6, 2.5)]:
        aerial.hoop(r, h, 0.47, r * 0.55, 16)


for side in range(4):
    legs(side)
    arch(side)
    shaft(side)
deck(FIRST, 51.1, 64.7, 16, 24)
deck(SECOND, 111.1, 119.7, 6, 16)
summit()

stone.build("Stone piers", material("Limestone", (0.54, 0.43, 0.33)))
chords.build("Iron chords", material("Iron", (0.34, 0.206, 0.134)))
web.build("Diagonal trusses", material("Bronze", (0.40, 0.247, 0.167)))
arches.build("Decorative arches", material("Ribs", (0.36, 0.223, 0.16)))
floors.build("Decks and lifts", material("Paint", (0.28, 0.17, 0.117)))
glass.build("Pavilions", material("Glass", (0.074, 0.108, 0.143)))
aerial.build("Antenna", material("Radio", (0.53, 0.468, 0.397)))
trim.build("Fine ties and rails", material("Railings", (0.45, 0.299, 0.19)))
export_model("eiffel-tower", "埃菲尔铁塔", HEIGHT)
