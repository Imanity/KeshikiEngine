"""纽约大都会人寿大厦 · Tamatamatori · CC BY 4.0。原点在塔楼中心，+Y 沿公园大道向北。"""

from math import cos, pi, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material, point

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
glass, stone, metal, white, blue, green = [Part() for _ in range(6)]
up = Vector((0, 0, 1))


def face(part, *pts):
    start = len(part.v)
    part.v.extend(pts)
    part.face(*range(start, start + len(pts)))


def rect(x, y, w, d):
    return [(x + a * w / 2, y + b * d / 2) for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]


def octagon(trim=0):
    a, b = 49.1 - trim, 21.85 - trim
    c, e = 19.15 - 0.14 * trim, 13.5 - 0.76 * trim
    return [(-a, -e), (-c, -b), (c, -b), (a, -e), (a, e), (c, b), (-c, b), (-a, e)]


def sides(ring):
    pts = [Vector((x, y, 0)) for x, y in ring]
    return zip(pts, pts[1:] + pts[:1])


def slab(part, ring, z, t):
    for a, b in sides(ring):
        face(part, a + up * z, b + up * z, b + up * t, a + up * t)
    face(part, *(Vector((x, y, t)) for x, y in ring))
    face(part, *(Vector((x, y, z)) for x, y in reversed(ring)))


def facade(a, b, z, t, rows, bays, fin, pane, relief=0, frame=stone, infill=glass):
    """窗、层间板和通高竖肋共用边界，窗洞后方不另铺墙。"""
    step = (b - a) / bays
    half = step.normalized() * (fin / 2)
    out = step.normalized().cross(up) * relief
    pitch = (t - z) / rows

    def strip(part, l, r, lo, hi):
        face(part, l + up * lo, r + up * lo, r + up * hi, l + up * hi)

    for j in range(bays):
        l, r = a + step * j + half, a + step * (j + 1) - half
        for k in range(rows):
            lo = z + k * pitch
            strip(frame, l, r, lo, lo + pitch - pane)
            strip(infill, l, r, lo + pitch - pane, lo + pitch)
    for j in range(bays + 1):
        p = a + step * j
        l, r = (p - half if j else a), (p + half if j < bays else b)
        strip(frame, l + out, r + out, z, t)
        if relief:
            strip(frame, l, l + out, z, t)
            strip(frame, r + out, r, z, t)
            face(frame, l + up * t, l + out + up * t, r + out + up * t, r + up * t)
            face(frame, r + up * z, r + out + up * z, l + out + up * z, l + up * z)


def podium():
    # 跨站场的裙房向北多伸出约 45 m。南侧突出部分与车站相接。
    for ring in [rect(0, 19.6, 91, 96), rect(0, -36.85, 79, 16.9)]:
        slab(metal, ring, 0, 1)
        for a, b in sides(ring):
            n = round((b - a).length / 5)
            facade(a, b, 1, 10, 2, n, 0.83, 4.05, 0.55)
            facade(a, b, 10, 29.4, 5, n * 2, 0.56, 2.52, 0.16)
        slab(stone, ring, 29.4, 30)
    for i in range(19):
        x = (i - 9) * 4.83
        slab(metal, rect(x, 67.98, 0.84, 1.23), 0, 10.4)
    slab(metal, rect(0, 69, 35, 5.5), 6.53, 7.06)
    slab(white, rect(0, 69, 35.1, 5.6), 7.06, 7.28)
    slab(metal, rect(-47, 7, 4.5, 22), 5, 5.63)
    ring = rect(0, 13.9, 78, 82.2)
    for a, b in sides(ring):
        facade(a, b, 30, 37.45, 2, round((b - a).length / 1.67), 0.32, 2.68, frame=metal)
    slab(stone, ring, 37.45, 38)
    slab(metal, octagon(2.8), 37.6, 41.54)
    for a, b in sides(octagon(0.6)):
        n = round((b - a).length / 5)
        for j in range(n):
            p = a + (b - a) * j / n
            slab(stone, rect(p.x, p.y, 1, 1), 30 if abs(p.x) > 38.4 else 38, 41.54)


def shaft():
    for z, t in [
        (41.54, 41.92),
        (82.63, 82.96),
        (88.71, 89.04),
        (184.8, 185.12),
        (189.22, 189.56),
        (230.21, 230.61),
    ]:
        slab(stone, octagon(), z, t)
    for i, (a, b) in enumerate(sides(octagon())):
        bays = (20, 24, 20, 16)[i % 4]
        for lo, hi, n in [(41.92, 82.63, 10), (89.04, 184.8, 24), (189.56, 230.21, 10)]:
            facade(a, b, lo, hi, n, bays, 0.37, 2.61, 0.29)
        # 顶部百叶和密集竖肋。字牌位于其外侧。
        facade(a, b, 230.61, 239.75, 1, bays, 0.39, 8.97, 0.42, infill=metal)
    for lo, hi in [(82.96, 88.71), (185.12, 189.22)]:
        slab(metal, octagon(2.1), lo, hi)
        for i, (a, b) in enumerate(sides(octagon(0.61))):
            n = (6, 8, 6, 4)[i % 4]
            d = (b - a) / n
            for j in range(n):
                p = a + d * j
                slab(stone, rect(p.x, p.y, 1, 1), lo, hi)


def roof():
    slab(metal, octagon(), 239.75, 239.91)
    slab(glass, octagon(1.8), 239.91, 244.62)
    slab(metal, octagon(-0.41), 244.62, 245.94)
    # 在西侧冷却设备上方留出开口，其余为浅色平屋面。
    left, ctr, right = octagon(-0.41)[:3]
    a, e = left
    c, b = ctr
    slab(stone, rect(a + 1.5, 0, 3, -2 * e), 245.94, 246.3)
    slab(stone, [ctr, right, (-a, e), (-a, -e), (-c, -b), (c, -b)], 245.94, 246.3)
    for sign in [-1, 1]:
        slab(stone, rect((a + 3 + c) / 2, sign * (-e - 0.72), c - a - 3, 1.44), 245.94, 246.3)
        slab(stone, [(a, e), (c, b), (c, e)] if sign < 0 else [(a, -e), (c, -e), (c, -b)], 245.94, 246.3)
    for x in (-41.5, -33.4, -25.3):
        for y in (-5.35, 5.35):

            def circle(r, z, x=x, y=y):
                return [Vector((x, y, z)) + point(r, tau * i / 16, 0) for i in range(16)]

            inner, outer = circle(2.84, 246.19), circle(3.55, 246.19)
            for j in range(16):
                face(white, inner[j - 1], outer[j - 1], outer[j], inner[j])
                face(stone, outer[j - 1] - up * 0.25, outer[j] - up * 0.25, outer[j], outer[j - 1])
            for k in range(5):
                a = tau * k / 5
                face(
                    stone,
                    Vector((x, y, 246.09)),
                    *(Vector((x, y, 246.09)) + point(2.65, a + t, 0) for t in (0, 0.33)),
                )


def signs():
    # 南北两侧为自行绘制的简化字形。字牌由面片组成，不依赖字体或商标图片。
    for sign in (1, -1):

        def at(x, y, sign=sign):
            return Vector(((x - 15.25) * sign, -22.54 * sign, y + 233.17))

        def bar(x, y, w, h):
            face(white, at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h))

        def curve(x, y, r, start, end):
            def arc(i, rad):
                a = start + (end - start) * i / 18
                return at(x + rad * cos(a), y + rad * sin(a))

            for i in range(18):
                face(white, arc(i, r), arc(i + 1, r), arc(i + 1, r - 1.13), arc(i, r - 1.13))

        for x in [0, 5.3]:
            bar(x, 0, 1.35, 6.05)
        face(white, at(1.35, 3.53), at(2.58, 1), at(3.325, 2.12), at(1.35, 6.05))
        face(white, at(3.325, 2.12), at(2.58, 1), at(4.06, 1), at(5.3, 3.53), at(5.3, 6.05))
        for x in [9.45, 28.4]:
            curve(x, 2.23, 2.24, 0, 1.81 * pi)
            bar(x - 1.04, 1.56, 3.28, 0.67)
        bar(12.61, 0.36, 1.27, 5.33)
        bar(12.02, 3.52, 0.59, 0.97)
        bar(13.88, 3.52, 1.11, 0.97)
        bar(13.88, 0.36, 1.11, 0.67)
        bar(13.11, 0, 1.88, 0.36)
        bar(15.68, 0, 1.42, 6.05)
        bar(17.1, 0, 2.92, 1.21)
        bar(20.67, 0, 1.31, 4.46)
        bar(20.67, 4.99, 1.31, 1.16)
        bar(23.31, 0, 1.32, 5.13)
        bar(22.59, 3.52, 0.72, 0.97)
        bar(24.63, 3.52, 1.11, 0.97)
        bar(24.04, 5.13, 1.78, 1.02)
        # 东西端面用两片色块指示新版侧标位置。
        for part, side in [(blue, -1), (green, 1)]:

            def mark(u, v, sign=sign, side=side):
                return Vector((sign * 49.83, sign * side * u, 231.52 + v))

            pts = [
                mark(0, 0),
                mark(4, 0),
                mark(4, 6.8),
                mark(2.63, 6.34),
                mark(1.35, 5.41),
                mark(0.51, 4.24),
                mark(0, 2.7),
            ]
            face(part, *(pts if side > 0 else reversed(pts)))


podium()
shaft()
roof()
signs()
for part, name, color in [
    (glass, "A Window glass", (0.064, 0.096, 0.13)),
    (stone, "B Precast concrete", (0.72, 0.66, 0.56)),
    (metal, "C Mechanical floors", (0.028, 0.037, 0.055)),
    (white, "D Lettering and trim", (0.995, 0.995, 0.98)),
    (blue, "E Blue panel", (0.012, 0.19, 0.62)),
    (green, "F Green panel", (0.24, 0.63, 0.087)),
]:
    part.build(name, material(name, color))
export_model("metlife-building", "MetLife Building", 246.3)
