"""名古屋电视塔（中部电力 MIRAI TOWER）外观 · KeshikiEngine · CC BY 4.0。

-Y 为南面，z = 0 为塔脚的广场。标高与宽度由五张照片联合平差求得，总高取公布的 180 m。
"""

from itertools import pairwise
from math import cos, hypot, pi, sin

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

# 主柱中心：标高、方形的半宽
LEVELS = (
    (-1.5, 19.6),
    (0, 19.07),
    (5.18, 17.45),
    (11.5, 15.69),
    (18.1, 14.2),
    (35.95, 9.95),
    (49.62, 7.81),
    (61.64, 6.47),
    (71.46, 5.65),
    (80.27, 5.17),
    (88.5, 4.75),
    (97.2, 4.28),
    (104.08, 3.93),
    (110.65, 3.47),
    (117.5, 3.2),
    (124, 2.94),
    (130, 2.7),
    (136, 2.46),
    (141.6, 2.23),
)
PANELS = LEVELS[4:]
# 塔脚的内弦：在各面上的横向位置与标高，两侧对称
CHORD = ((0.5, 17.9), (6.95, 11.5), (13.35, 5.2), (17.6, 0), (18.4, -1.5))
# 拱腹的剖面
ARCH = ((0, 14.1), (2.2, 13.9), (3.9, 13.35), (5.75, 11.75), (7.95, 9.4), (10.1, 6.9), (12.4, 4.1), (15.6, 0), (16.8, -1.5))
# 八角的盒体：(半宽, 平边的半长, 标高)
HALL = ((14, 12.3, 17.9), (16.61, 14.07, 18.98), (17.75, 14.49, 26.76))
DECK = ((8.45, 5.2, 88.6), (8.55, 5.25, 89.4), (9.01, 5.41, 92.1))


def side(i, x, y, z):
    """第 i 面（南、东、北、西）上，自外看向右 x、离中心 y 的一点。"""
    return Vector(((x, -y, z), (y, x, z), (-x, y, z), (-y, -x, z))[i % 4])


def reach(z):
    for (low, a), (high, b) in pairwise(LEVELS):
        if z <= high:
            return a + (b - a) * (z - low) / (high - low)
    return LEVELS[-1][1]


def on_face(i, x, z):
    return side(i, x, reach(z), z)


def bar(part, start, end, width, depth=None, up=(0, 0, 1)):
    """方截面的杆：width 沿水平，depth 沿另一方向。"""
    start, end = Vector(start), Vector(end)
    axis = (end - start).normalized()
    u = axis.cross(Vector(up) if abs(axis.dot(Vector(up))) < 0.98 else Vector((0, 1, 0))).normalized()
    w = axis.cross(u)
    u, w, k = u * width / 2, w * (depth or width) / 2, len(part.v)
    for c in (start, end):
        part.v.extend((c - u - w, c + u - w, c + u + w, c - u + w))
    part.face(k + 3, k + 2, k + 1, k)
    part.face(k + 4, k + 5, k + 6, k + 7)
    for i in range(4):
        j = (i + 1) % 4
        part.face(k + i, k + j, k + j + 4, k + i + 4)


def octagon(wide, flat, z):
    return [Vector((x, y, z)) for x, y in ((-flat, -wide), (flat, -wide), (wide, -flat), (wide, flat), (flat, wide), (-flat, wide), (-wide, flat), (-wide, -flat))]


def loft(part, rings, bottom=True, top=True):
    k, n = len(part.v), len(rings[0])
    for ring in rings:
        part.v.extend(ring)
    for a in range(k, k + n * (len(rings) - 1), n):
        for i in range(n):
            j = (i + 1) % n
            part.face(a + i, a + j, a + j + n, a + i + n)
    if bottom:
        part.face(*reversed(range(k, k + n)))
    if top:
        part.face(*range(len(part.v) - n, len(part.v)))


def mullions(part, low, high, step, width=0.12, out=0.06):
    """两圈八角之间按 step 米分格的竖梃。"""
    for i, (a, b) in enumerate(zip(low, high)):
        c, d = low[(i + 1) % 8], high[(i + 1) % 8]
        n = max(1, round((d - b).length / step))
        away = Vector(((c - a).y, -(c - a).x, 0)).normalized()
        for j in range(n):
            t = j / n
            bar(part, a.lerp(c, t) + away * out, b.lerp(d, t) + away * out, width, 0.16, away)


def ring_of(part, ring, width, depth):
    for i, a in enumerate(ring):
        bar(part, a, ring[(i + 1) % len(ring)], width, depth)


def lattice(silver):
    posts, webs, beams = Part(), Part(), Part()
    for i in range(4):
        for (low, a), (high, b) in pairwise(LEVELS):
            size = 1.1 if high < 36 else 0.9 if high < 62 else 0.75 if high < 98 else 0.55 if high < 111 else 0.36
            bar(posts, side(i, a, a, low), side(i, b, b, high), size)
        # 每一层：斜杆自上层两角汇到下层横梁的正中，半高处的横撑再连回立柱
        for n, ((low, _), (high, b)) in enumerate(pairwise(PANELS)):
            size = 0.42 if high < 62 else 0.34 if high < 98 else 0.24 if high < 111 else 0.14
            middle = (low + high) / 2
            for s in (-1, 1):
                bar(webs, on_face(i, 0, low), on_face(i, s * b, high), size)
                bar(webs, on_face(i, s * b / 2, middle), on_face(i, s * reach(middle), middle), size * 0.7)
                bar(webs, on_face(i, s * b / 2, middle), on_face(i, s * reach(low), low), size * 0.7)
            bar(beams, on_face(i, -b, high), on_face(i, b, high), size * 1.1)
            # 平面内的斜撑：相邻两面横梁的正中相连，再拉到塔芯
            if high < 89 and n:
                bar(beams, on_face(i, 0, low), on_face(i + 1, 0, low), 0.22)
                bar(beams, on_face(i, reach(low), low), side(i, 2.6, 2.6, low), 0.22)
        # 盒体以下：内弦、短柱与两道横杆
        for s in (-1, 1):
            for (x, z), (u, w) in pairwise(CHORD):
                bar(posts, on_face(i, s * x, z), on_face(i, s * u, w), 0.8)
            (node, z1), (heel, z0) = CHORD[1:3]
            leg = LEVELS[4][1]
            bar(webs, on_face(i, s * leg, 18.1), on_face(i, s * node, z1), 0.45)
            bar(webs, on_face(i, s * node, 18), on_face(i, s * node, z1), 0.42)
            bar(beams, on_face(i, s * reach(z1), z1), on_face(i, s * node, z1), 0.45)
            bar(webs, on_face(i, s * reach(z1), z1), on_face(i, s * heel, z0), 0.36)
            bar(beams, on_face(i, s * reach(z0), z0), on_face(i, s * heel, z0), 0.36)
    posts.build("主柱与内弦", silver)
    webs.build("斜撑", silver)
    beams.build("横梁", silver)


def vault(concrete):
    """塔脚间的交叉拱：四面的筒拱在对角线上相接，厚约 0.9 m。"""
    part = Part()
    line = [(-x, z) for x, z in reversed(ARCH[1:])] + list(ARCH)
    normals = []
    for i in range(len(line)):
        (x0, z0), (x1, z1) = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
        size = hypot(x1 - x0, z1 - z0)
        normals.append((-(z1 - z0) / size, (x1 - x0) / size))
    for i in range(4):
        k, n = len(part.v), len(line)
        for (x, z), (nx, nz) in zip(line, normals):
            front, crown = reach(z) - 0.75, 0.9 * min(1, max(0.3, 1.6 - z / 14))
            out, up = x + nx * crown, z + nz * crown
            part.v.extend((side(i, x, front, z), side(i, x, abs(x), z), side(i, out, front, up), side(i, out, abs(out), up)))
        for a in range(k, k + 4 * (n - 1), 4):
            b = a + 4
            part.face(a, a + 1, b + 1, b)
            part.face(a + 2, b + 2, b + 3, a + 3)
            part.face(a, b, b + 2, a + 2)
    # 三层楼板下、拱背与柱之间填实的四角
    for sx in (-1, 1):
        for sy in (-1, 1):
            part.block((sx * 8.7, sy * 8.7), (1, 0), 4.6, 4.6, 11.9, 14.5)
    part.build("交叉拱", concrete)


def halls(silver, soffit, glass, dark):
    panes, frames, slabs, bands = Part(), Part(), Part(), Part()
    low, eave, top = (octagon(*ring) for ring in HALL)
    loft(slabs, [low, eave], bottom=True, top=False)
    loft(panes, [eave, top], False, False)
    loft(slabs, [octagon(17.9, 14.55, 26.5), octagon(17.9, 14.55, 26.95)])
    ring_of(frames, [v + Vector((0, 0, 0.05)) for v in eave], 0.3, 0.3)
    ring_of(frames, octagon(17.92, 14.56, 26.85), 0.22, 0.34)
    mullions(frames, eave, top, 1.07)
    # 四、五层之间的楼板
    at = lambda t, out: [a.lerp(b, t) + Vector((a.x, a.y, 0)).normalized() * out for a, b in zip(eave, top)]
    loft(bands, [at(0.45, 0.03), at(0.62, 0.03)], False, False)
    loft(bands, [at(0, 0.03), at(0.1, 0.03)], False, False)
    ring_of(frames, octagon(17.4, 14.3, 27.9), 0.06, 0.06)
    # 三层：方形，四周在内弦之后
    square = lambda r, z: [Vector((x * r, y * r, z)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    loft(panes, [square(12.95, 14.75), square(13.3, 17.95)], False, False)
    loft(slabs, [square(12.95, 14.3), square(13.05, 14.75)], True, True)
    for i in range(4):
        for j in range(25):
            x = 13.1 * (2 * j / 24 - 1)
            bar(frames, side(i, x * 0.99, 13, 14.75), side(i, x * 1.015, 13.36, 17.95), 0.1)
    # 屋顶上的小屋与机器
    loft(panes, [octagon(9.4, 7.2, 26.9), octagon(9.4, 7.2, 31)], False, False)
    loft(slabs, [octagon(9.8, 7.5, 31), octagon(9.8, 7.5, 31.35)])
    mullions(frames, octagon(9.4, 7.2, 26.9), octagon(9.4, 7.2, 31), 1.2, 0.1)
    for i in (0, 2):
        for x, w, h in ((-11.4, 1.6, 2.3), (-8.6, 2.2, 1.9), (9, 2.6, 2.4), (12, 1.3, 1.8)):
            c = side(i, x, 11.2, 0)
            slabs.block((c.x, c.y), side(i, 0, 1, 0), w, 1.2, 26.9, 26.9 + h)
    # 拱下通往楼上的电梯厅
    panes.block((-7.9, 5), (1, 0), 9, 5, -1.5, 13)
    panes.build("楼面的玻璃", glass)
    frames.build("窗梃", silver)
    slabs.build("檐口与底面", soffit)
    bands.build("层间的暗板", dark)


def lift_house(concrete, silver, glass):
    """西侧 2020 年新建的电梯楼：南端是玻璃梯间，后面的混凝土部分挑在空中，与塔内各层相连。"""
    walls, panes, frames = Part(), Part(), Part()
    span = lambda part, x0, x1, y0, y1, low, high: part.block(((x0 + x1) / 2, (y0 + y1) / 2), (1, 0), y1 - y0, x1 - x0, low, high)
    span(panes, -25, -21, -23.6, -13.4, -1.5, 27.5)
    span(panes, -21, -18.6, -23.2, -13.4, 14, 26.3)
    span(walls, -25.4, -18.1, -13.4, 1.5, 13.3, 28.3)
    span(walls, -23.6, -17.4, -17.5, -0.5, -1.5, 13.3)
    span(walls, -18.1, -16.2, -12, 0, 13.3, 26.4)
    for x, y in ((-25, -23.6), (-21, -23.6), (-25, -13.4), (-18.6, -23.2)):
        bar(frames, (x, y, -1.5 if x < -20 else 14), (x, y, 27.6 if x < -20 else 26.4), 0.3)
    for z in (6.5, 13.6, 20.2, 27.5):
        for a, b in (((-25.03, -23.63), (-21, -23.63)), ((-25.03, -23.63), (-25.03, -13.4))):
            bar(frames, (*a, z), (*b, z), 0.22)
    walls.build("电梯楼的混凝土墙", concrete)
    panes.build("电梯楼的玻璃", glass)
    frames.build("电梯楼的窗框", silver)


def core(curtain, dark):
    shaft, bars, stairs = Part(), Part(), Part()
    shaft.block((0, 0), (1, 0), 4.7, 4.7, 31.3, 88.6)
    for i in range(4):
        for j in range(13):
            x = 2.5 * (2 * j / 12 - 1)
            bar(bars, side(i, x, 2.55, 31.3), side(i, x, 2.55, 88.6), 0.2, 0.12)
        for z in range(34, 88, 3):
            bar(bars, side(i, -2.55, 2.5, z), side(i, 2.55, 2.5, z), 0.16)
        # 半高处绕塔芯一圈的平台
        bar(stairs, side(i, -3.65, 3.6, 62.5), side(i, 3.65, 3.6, 62.5), 0.12, 2)
        if i % 2 == 0:
            for (x, z), (u, w) in (((-1.2, 80), (2.6, 75.4)), ((-2.8, 49.3), (2.4, 44))):
                bar(stairs, side(i, x, 3.2, z), side(i, u, 3.2, w), 0.9, 0.7)
            for x, z in ((-2.4, 80.2), (-3.3, 49.6), (3.1, 44.4)):
                a = side(i, x, 3.3, 0)
                stairs.block((a.x, a.y), side(i, 0, 1, 0), 1.6, 1.3, z - 1.1, z)
            for low, high in ((44, 62), (62, 75.5)):
                for x in (2.75, 3.5):
                    bar(stairs, side(i, x, 3.3, low), side(i, x, 3.3, high), 0.1)
                for j in range(int((high - low) / 0.75)):
                    z = low + 0.75 * j
                    bar(stairs, side(i, 2.75, 3.3, z), side(i, 3.5, 3.3, z), 0.7, 0.14)
    shaft.build("电梯井", dark)
    bars.build("电梯井的百叶", curtain)
    stairs.build("检修梯与平台", dark)


def deck(silver, soffit, glass):
    panes, frames, slabs, cage, stands = Part(), Part(), Part(), Part(), Part()
    low, sill, top = (octagon(*ring) for ring in DECK)
    loft(slabs, [low, sill], True, False)
    loft(panes, [sill, top], False, False)
    loft(slabs, [top, octagon(9.1, 5.45, 92.55)], False, True)
    ring_of(frames, sill, 0.22, 0.3)
    ring_of(frames, [a.lerp(b, 0.22) + Vector((a.x, a.y, 0)).normalized() * 0.05 for a, b in zip(sill, top)], 0.1, 0.1)
    ring_of(frames, octagon(9.08, 5.44, 92.35), 0.2, 0.4)
    mullions(frames, sill, top, 1.07)
    # 露天展望台外的网罩
    profile = ((8.2, 92.5), (8.3, 94.4), (8.0, 95.6), (7.5, 96.4), (6.6, 97.1), (5.2, 97.8))
    ribs = 72
    for j in range(ribs):
        a = 2 * pi * j / ribs
        for (r, z), (s, w) in pairwise(profile):
            cage.tube((r * cos(a), r * sin(a), z), (s * cos(a), s * sin(a), w), 0.065, 3, False)
    for r, z in profile[1:]:
        cage.hoop(r, z, 0.09, 0.09, ribs)
    # 四角挑出的两层天线平台
    for z, out, half in ((97.9, 5.5, 1.32), (108.1, 4.95, 1.35)):
        for i in range(4):
            c = side(i, out, out, 0)
            stands.block((c.x, c.y), (1, 1), half * 1.42, half * 1.42, z - 0.25, z)
            bar(stands, side(i, out, out, z - 0.2), on_face(i, reach(z - 1.6), z - 1.6), 0.16)
            ring_of(frames, [Vector((c.x + x * half, c.y + y * half, z + 1)) for x, y in ((0, -1), (1, 0), (0, 1), (-1, 0))], 0.05, 0.05)
    panes.build("展望台的玻璃", glass)
    frames.build("展望台的窗梃", silver)
    slabs.build("展望台的底面与顶板", soffit)
    cage.build("露天展望台的网罩", silver)
    stands.build("天线平台", soffit)


def crown(silver):
    racks, mast = Part(), Part()
    for i in range(4):
        # 塔身外面两段发射天线的反射架
        for r, w, low, high in ((3.95, 1.7, 113, 126.1), (3.2, 1.35, 126.4, 137.4)):
            for x in (-w, 0, w):
                bar(racks, side(i, x, r, low), side(i, x, r, high), 0.12)
            for j in range(int((high - low) / 0.75) + 1):
                z = low + 0.75 * j
                bar(racks, side(i, -w, r, z), side(i, w, r, z), 0.1)
            for z in (low + 0.5, (low + high) / 2, high - 0.5):
                for x in (-w, w):
                    bar(racks, side(i, x, r, z), side(i, x, reach(z), z), 0.09)
        for z in (141.6, 143.7, 146.3):
            bar(racks, side(i, -2.35, 2.35, z), side(i, 2.35, 2.35, z), 0.16)
        bar(racks, side(i, 2.35, 2.35, 141.6), side(i, 2.35, 2.35, 146.3), 0.16)
        for x in (-0.8, 0.8):
            bar(racks, side(i, x, 2.35, 141.6), side(i, x, 2.35, 146.3), 0.1)
        # 塔身正中的梯井
        bar(racks, side(i, 0.95, 0.95, 92.5), side(i, 0.95, 0.95, 143.7), 0.14)
        for j in range(52):
            bar(racks, side(i, -0.95, 0.95, 92.5 + j), side(i, 0.95, 0.95, 92.5 + j), 0.12)
        # 桅杆下段是方形的格构
        bar(mast, side(i, 0.38, 0.38, 136), side(i, 0.36, 0.36, 163.2), 0.14)
        for j in range(27):
            z = 136 + j
            s = 1 if j % 2 else -1
            bar(mast, side(i, -0.38 * s, 0.38, z), side(i, 0.38 * s, 0.38, z + 1), 0.08)
            bar(mast, side(i, -0.38, 0.38, z), side(i, 0.38, 0.38, z), 0.08)
    mast.tube((0, 0, 163), (0, 0, 178.5), 0.17, 8)
    mast.tube((0, 0, 178.5), (0, 0, 180), 0.06, 6)
    for j in range(20):
        z, r = (163.6 + 1.05 * j, 0.72) if j < 10 else (174.3 + 0.5 * (j - 10), 0.5)
        for i in range(2):
            bar(mast, side(i, -r, 0, z), side(i, r, 0, z), 0.1, 0.4 if j < 10 else 0.1)
    racks.build("发射天线", silver)
    mast.build("桅杆", silver)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    silver = material("银漆", (0.5, 0.51, 0.51))
    soffit = material("银灰板", (0.36, 0.37, 0.37))
    glass = material("暗色玻璃", (0.05, 0.055, 0.06))
    dark = material("暗灰", (0.1, 0.105, 0.11))
    lattice(silver)
    vault(material("拱腹灰", (0.24, 0.245, 0.24)))
    halls(silver, soffit, glass, dark)
    lift_house(material("清水混凝土", (0.33, 0.33, 0.31)), silver, material("蓝灰玻璃", (0.07, 0.1, 0.12)))
    # 与钢架同色，单列一种材质：夜里百叶上的 LED 灯幕远比钢架亮
    core(material("灯幕银漆", (0.5, 0.51, 0.51)), dark)
    deck(silver, soffit, glass)
    crown(silver)
    export_model("nagoya-tv-tower", "名古屋电视塔", 180)
