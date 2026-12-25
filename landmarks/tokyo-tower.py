"""东京塔外观 · Tamatamatori · CC BY 4.0。"""

from itertools import pairwise

import bpy
from mathutils import Vector

from landmark_blender import Part, angles, export_model, material, point

# H3–H27 各节的地上标高、方形主弦半跨（米）。130 m 以下两层平台以及中间节间作近似。
HEIGHTS = (
    40,
    53.4,
    66,
    77.5,
    88,
    97.5,
    106.5,
    114,
    120,
    125,
    130,
    141,
    151.7,
    161.8,
    171.7,
    181.05,
    190.2,
    199,
    207.5,
    215.6,
    223.55,
    231.2,
    238.6,
    245.8,
    252.65,
)
RADII = (
    26.18,
    20.69,
    16.88,
    14.36,
    12.71,
    11.52,
    10.6,
    9.92,
    9.55,
    9.3,
    8.95,
    8.12,
    7.42,
    6.95,
    6.44,
    5.9,
    5.41,
    4.97,
    4.67,
    4.43,
    4.14,
    3.88,
    3.67,
    3.48,
    3.33,
)
NODES = dict(enumerate(zip(HEIGHTS, RADII), 3))


def side(i, x, y, z):
    return Vector(((x, -y, z), (y, x, z), (-x, y, z), (-y, -x, z))[i % 4])


def joint(i, h, t=1):
    z, r = NODES[h]
    return side(i, r * t, r, z)


def rod(part, start, end, r, n=6):
    part.tube(start, end, r, n, False)


def box(part, profile, chamfer=0, close=False):
    # 正方形台阶或四角切去的八边形台阶。
    k = len(part.v)
    count = 8 if chamfer else 4
    for r, z in profile:
        for i in range(4):
            part.v.append(side(i, chamfer - r, r, z))
            if chamfer:
                part.v.append(side(i, r - chamfer, r, z))
    for index in range(len(profile) if close else len(profile) - 1):
        a = k + count * index
        b = k + count * ((index + 1) % len(profile))
        for i in range(count):
            j = (i + 1) % count
            part.face(a + i, a + j, b + j, b + i)
    if not close:
        part.face(*reversed(range(k, k + count)))
        part.face(*range(len(part.v) - count, len(part.v)))


def foundations(red, stone):
    feet, legs, arches, bracing = Part(), Part(), Part(), Part()
    # 80 m 方形塔脚。每面两条内弦沿圆滑的拱腹上升，外弦向 H3 收拢。
    profile = [
        (2, 39.7, 37.1),
        (7, 38.1, 33.9),
        (12.1, 36.35, 30.6),
        (17.8, 34.3, 26.45),
        (24, 32.1, 21.6),
        (31.6, 29.15, 15.8),
        (40, 26.18, 0),
    ]
    arc = [(15.8, 31.6), (13.7, 33.85), (11.35, 35.8), (8.7, 37.25), (5.9, 38.4), (3, 39.05), (0, 39.28)]
    for i in range(4):
        plinth = Part()
        box(plinth, [(3.35, 0), (3.35, 1.8), (2.38, 3.15)], 0.55)
        o = side(i, 40, 40, 0)
        offset = len(feet.v)
        feet.v.extend(v + o for v in plinth.v)
        for f in plinth.f:
            feet.face(*(a + offset for a in f))
        for sign in (-1, 1):
            for j, ((z, r, u), (zz, rr, uu)) in enumerate(pairwise(profile)):
                a, b = side(i, sign * r, r, z), side(i, sign * u, r, z)
                c, d = side(i, sign * rr, rr, zz), side(i, sign * uu, rr, zz)
                if sign == 1:
                    rod(legs, a, c, 0.74 - j * 0.026, 10)
                rod(bracing, b, a, 0.235)
                if j < 5:
                    rod(arches, b, d, 0.39, 8)
                    rod(bracing, a if j % 2 else b, d if j % 2 else c, 0.24)
                    rod(bracing, b if j % 2 else a, c if j % 2 else d, 0.104, 5)
                else:
                    rod(bracing, b, side(i, sign * 13.09, rr, 40), 0.265)
                    rod(bracing, b, c, 0.27)
            for j, ((x, z), (u, v)) in enumerate(pairwise(arc)):
                a = side(i, sign * x, 26.18 + 0.35 * (40 - z), z)
                b = side(i, sign * u, 26.18 + 0.35 * (40 - v), v)
                rod(arches, a, b, 0.34, 8)
                if j < 5:
                    rod(bracing, a if j % 2 else b, side(i, sign * (u if j % 2 else x), 26.18, 40), 0.123)
        # 另一方向的斜撑形成四角的空间桁架。
        for j, ((z, r, u), (zz, rr, uu)) in enumerate(pairwise(profile[:-1])):
            a, b = side(i, u, r, z), side(i, r, u, z)
            rod(bracing, a, b, 0.135)
            rod(bracing, a, side(i, rr, uu, zz), 0.145)
            rod(bracing, b, side(i, uu, rr, zz), 0.145)
    feet.build("01 · 四脚基座", stone)
    legs.build("02 · 主腿", red)
    arches.build("03 · 四面拱弦", red)
    bracing.build("04 · 塔脚腹杆", red)


def lattice(red, white):
    chords, web, beams = [(Part(), Part()) for _ in range(3)]
    for i in range(4):
        for h in range(3, 27):
            paint = int(16 <= h < 19 or h >= 22)
            r = 0.56 if h <= 5 else 0.44 if h <= 10 else 0.389 if h <= 15 else 0.315
            rod(chords[paint], joint(i, h), joint(i, h + 1), r, 10)
            rod(beams[paint], joint(i, h, -1), joint(i, h), r * 0.63, 8)
            if 11 <= h < 13 or h >= 25:
                continue
            n = 4 if h < 11 else 2
            # 连续两个节间的主斜杆在腰梁相交。细竖杆分隔网格。
            for j in range(n + 1):
                t = -1 + 2 * j / n
                if 0 < j < n:
                    rod(web[paint], joint(i, h, t), joint(i, h + 1, t), r * 0.28)
                if (h + j) % 2 == 0:
                    continue
                for v in [j - 1, j + 1]:
                    if 0 <= v <= n:
                        rod(web[paint], joint(i, h, t), joint(i, h + 1, -1 + 2 * v / n), r * 0.59)
            if h < 5 or 9 <= h < 11:
                for j in range(n):
                    a, b = -1 + 2 * j / n, -1 + 2 * (j + 1) / n
                    t, u = (b, a) if (j + h) % 2 else (a, b)
                    rod(web[paint], joint(i, h, t), joint(i, h + 1, u), 0.119, 5)
            if h in (3, 5, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 22, 24):
                a, b = joint(i, h, -1), joint(i, h)
                delta = Vector((0, 0, -0.84 if h < 11 else -0.58))
                rod(beams[paint], a + delta, b + delta, r * 0.34)
                for j in range(12):
                    rod(
                        beams[paint],
                        a.lerp(b, j / 12) + delta * (j % 2),
                        a.lerp(b, (j + 1) / 12) + delta * ((j + 1) % 2),
                        0.067,
                        5,
                    )
                if i < 2:
                    rod(web[paint], a, joint(i + 2, h, -1), 0.095)
    for idx, group in enumerate((chords, web, beams)):
        for j, m in enumerate((red, white)):
            group[j].build(f"{5 + idx:02d} · {('主弦', '斜撑', '水平桁架')[idx]} · {m.name}", m)


def main_deck(red, white, glass):
    body, post, roof, core, shaft, service = Part(), Part(), Part(), Part(), Part(), Part()
    box(core, [(3.32, 0), (3.32, 117), (3, 117), (3, 160), (1.62, 160), (1.62, 224)], 0.34)
    for i in range(4):
        rod(shaft, side(i, 3.7, 3.7, 0), side(i, 3.7, 3.7, 120), 0.22)
        for j in range(24):
            z = 5 * j
            rod(shaft, side(i, -3.7, 3.7, z), side(i, 3.7, 3.7, z), 0.11, 5)
            rod(shaft, side(i, (-1) ** j * 3.7, 3.7, z), side(i, (-1) ** (j + 1) * 3.7, 3.7, z + 5), 0.096, 5)
    # 主展望台的两排外倾窗与削角柱。
    box(body, [(13.82, 120), (14.7, 129.94)], 3.38)
    for r, z, d in [(13.98, 120, 0.65), (14.39, 124.68, 1.12), (14.83, 129.39, 0.66)]:
        box(post, [(r, z), (r + 0.08, z + d)], 3.38)
    for i in range(4):
        for j in range(20):
            t = 2 * j / 19 - 1
            rod(post, side(i, t * 10.52, 13.89, 120), side(i, t * 11.4, 14.77, 130), 0.099 if j % 5 else 0.15)
        for j in range(1, 5):
            t = j / 5
            rod(
                post,
                side(i, 10.52 + t * 3.38, 13.9 - t * 3.38, 120),
                side(i, 11.4 + t * 3.38, 14.78 - t * 3.38, 130),
                0.112,
            )
        for j in [-1, 1]:
            rod(shaft, joint(i, 10, j), side(i, j * 10.3, 13.8, 120), 0.235)
        for j in range(11):
            x = 2.12 * (j - 5)
            rod(roof, side(i, x, 14.2, 130), side(i, x, 14.2, 131.23), 0.054, 5)
    box(roof, [(14.25, 131.2), (14.25, 131.35), (14.07, 131.35), (14.07, 131.2)], 3.38, True)
    box(shaft, [(9.6, 106), (8.9, 119.9)], 0.65)
    box(service, [(6.2, 130), (6.2, 139.4), (6.62, 139.4), (6.62, 140)], 0.6)
    box(body, [(6.26, 135.8), (6.26, 138.63)], 0.61)
    body.build("08 · 主展望台窗带及机房窗", glass)
    post.build("09 · 两层窗框与檐口", white)
    roof.build("10 · 屋面栏杆", glass)
    shaft.build("11 · 电梯井架和展望台下部", red)
    core.build("12 · 中央核心筒", glass)
    service.build("13 · 屋面机房", white)


def inner_truss(red, white):
    # 核心筒外侧的通道和折返梯用梯梁、平台与栏杆概括。
    stairs, lower, upper = Part(), Part(), Part()
    for j in range(21):
        z = 20 + 4 * j
        i = j % 4
        a, b = side(i, -4.23, 4.23, z), side(i, 4.23, 4.23, z + 4)
        for y in (3.84, 4.74):
            rod(stairs, side(i, -4.23, y, z), side(i, 4.23, y, z + 4), 0.163)
        lift = Vector((0, 0, 1.1))
        rod(stairs, a + lift, b + lift, 0.069, 5)
        for k in range(6):
            pt = a.lerp(b, k / 5)
            rod(stairs, pt, pt + lift, 0.058, 5)
        box(stairs, [(4.89, z - 0.26), (4.89, z), (3.43, z), (3.43, z - 0.26)], close=True)
    for h in range(14, 24):
        z, zz = NODES[h][0], NODES[h + 1][0]
        steel = upper if 16 <= h < 19 or h >= 22 else lower
        r = 2.68 if h <= 19 else 2.38
        for i in range(4):
            rod(steel, side(i, r, r, z), side(i, r, r, zz), 0.17)
            for k in range(2):
                u = z + (zz - z) * k * 0.5
                v = u + (zz - z) * 0.5
                rod(steel, side(i, -r, r, u), side(i, r, r, u), 0.115)
                for sign in (-1, 1):
                    rod(steel, side(i, sign * r, r, u), side(i, -sign * r, r, v), 0.099, 5)
            rod(steel, side(i, r, r, z), joint(i, h), 0.129)
    stairs.build("11b · 外梯和平台", red)
    lower.build("12b · 上段内桁架", red)
    upper.build("12c · 上段内桁架", white)


def crown(red, white, glass):
    gallery, window, antenna, high, low, walk = Part(), Part(), Part(), Part(), Part(), Part()
    gallery.shell([(3.87, 220.96), (6.44, 222.26), (7.04, 223.5), (7.04, 223.91)], 40)
    window.shell([(6.48, 223.83), (6.48, 225.91)], 40)
    gallery.shell([(7.26, 225.8), (7.47, 226.2), (7.35, 226.82), (5.7, 227.56)], 40)
    for a in angles(36):
        rod(gallery, point(6.48, a, 223.9), point(6.48, a, 225.87), 0.077, 5)
    for i in range(4):
        for h in [16, 17, 18, 23, 24]:
            z, r = NODES[h]
            span = r + 1.6
            for u in [-1, 1]:
                rod(walk, side(i, u * r, r, z - 0.85), side(i, u * span, span, z), 0.11)
                rod(walk, side(i, u * r, r, z), side(i, u * span, span, z), 0.11)
            rod(walk, side(i, -span, span, z), side(i, span, span, z), 0.135)
            if h >= 23:
                a, b = side(i, span - 1, span - 0.88, z + 0.55), side(i, span - 1, span + 0.56, z + 0.55)
                antenna.tube(a, b, 0.88, 10)
            elif h != 16:
                antenna.tube(side(i, span, span, z), side(i, span, span, z + 1.05), 0.365, 8)
        for h in (14, 15):
            z, r = NODES[h]
            antenna.tube(side(i, r - 1.7, r, z + 1.8), side(i, r - 1.7, r + 1.2, z + 1.8), 1.01, 12)
    # 上层通信天线分十个外圈。钢格构桅杆在 312.6 m 处转入针状段。
    for j in range(10):
        z = 241 + j * 1.15
        r = 6.98 if j < 5 else 6.74
        (low if j < 5 else high).shell([(r - 0.16, z), (r, z + 0.2), (r, z + 0.94), (r - 0.16, z + 1.15)], 36)
    high.shell([(5.0, 252.5), (4.8, 253), (3.3, 253), (3.3, 253.58)], 32)
    for a in angles(8):
        rod(high, point(4.7, a, 252.84), point(1.98, a, 259.9), 0.109)
    gallery.build("14 · 顶层展望台", white)
    window.build("15 · 环景窗", glass)
    antenna.build("16 · 通信设备", white)
    walk.build("17 · 维护平台", white)
    low.build("18 · 下五圈天线", white)
    high.build("19 · 上五圈天线", red)
    spire = [Part(), Part()]
    for i in range(4):
        for j in range(24):
            paint = int(9 <= j < 20)

            def corner(t, k, face=i):
                r = 1.79 - 0.0269 * k
                return side(face, t * r, r, 252.6 + 2.5 * k)

            rod(spire[paint], corner(1, j), corner(1, j + 1), 0.128)
            rod(spire[paint], corner(-1, j), corner(1, j), 0.088)
            for t in (-1, 1):
                rod(spire[paint], corner(t, j), corner(-t, j + 1), 0.069, 5)
    spire[0].shell(
        [(1.64, 304.26), (1.64, 312.6), (0.35, 312.6), (0.285, 331.62), (0.109, 331.62), (0.089, 333)], 16
    )
    for z in (304.5, 306.6, 308.8, 311.0, 312.4):
        spire[0].hoop(1.84, z, 0.29, 0.26, 20)
    spire[0].build("20 · 桅杆及针尖", red)
    spire[1].build("21 · 桅杆中段", white)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    red = material("国际橘", (0.78, 0.072, 0.017))
    white = material("暖白", (0.90, 0.864, 0.79))
    glass = material("窗带", (0.071, 0.121, 0.156))
    foundations(red, material("基座", (0.45, 0.43, 0.39)))
    lattice(red, white)
    main_deck(red, white, glass)
    inner_truss(red, white)
    crown(red, white, glass)
    export_model("tokyo-tower", "Tokyo Tower", 333)
