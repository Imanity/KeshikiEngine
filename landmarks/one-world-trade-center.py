"""纽约世贸中心一号楼 · Tamatamatori · CC BY 4.0。米制，+Y 沿 West Street 朝北。"""

from itertools import pairwise
from math import pi, sqrt, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material, point

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

glass, sky, steel, edge, plinth = [Part() for _ in range(5)]
UP = Vector((0, 0, 1))
# 采用结构工程方 WSP 的基座和屋顶边长，金属包边单独生成。
FOOT = 0.3048
BASE = 205 * FOOT / 2
CORNICE = 56.7
ROOF = 417.0
APEX = 145 * FOOT / sqrt(2)
DIRECTIONS = [Vector(t) for t in [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]]


def face(part, *pts):
    k = len(part.v)
    part.v.extend(pts)
    part.face(*range(k, k + len(pts)))


def block(part, f, x, y, z, width, depth, height):
    tangent = UP.cross(f)
    p = tangent * x + f * y + UP * z
    pts = [
        p + tangent * (a * width / 2) + f * (b * depth / 2) for a, b in [(-1, 1), (1, 1), (1, -1), (-1, -1)]
    ]
    h = UP * height
    face(part, *reversed(pts))
    face(part, *(v + h for v in pts))
    for a, b in zip(pts, pts[1:] + pts[:1]):
        face(part, a, b, b + h, a + h)


def podium():
    # 四面门廊宽度略有区别。基座玻璃鳍片沿高度分段调整角度。
    block(steel, DIRECTIONS[0], 0, 0, 0, 2 * BASE, 2 * BASE, 0.62)
    for j, f in enumerate(DIRECTIONS):
        side = UP.cross(f)
        entry = (10, 8, 9, 11)[j]
        for l, r in [(-BASE, -entry), (entry, BASE)]:
            block(plinth, f, (l + r) / 2, BASE - 0.48, 0.62, r - l, 0.96, 14.58)
        block(plinth, f, 0, BASE - 0.48, 15.2, BASE * 2, 0.96, 41.5)
        block(glass, f, 0, BASE - 1.25, 0.62, entry * 2, 0.17, 14.58)
        for i in range(-entry + 1, entry):
            block(steel, f, i, BASE - 1, 0.62, 0.096, 0.34, 14.58)
        for sign in (-1, 1):
            block(edge, f, sign * entry, BASE - 0.43, 0.62, 0.46, 2, 14.58)
        for z in [3.62, 7.48, 11.3, 14.9]:
            block(edge, f, 0, BASE - 0.82, z, entry * 2, 0.64, 0.14)
        block(sky, f, 0, BASE + 1.35, 4.86, entry * 2 - 1, 5.3, 0.3)
        block(edge, f, 0, BASE + 4, 4.79, entry * 2 - 1, 0.22, 0.38)
        for x in [-entry + 2, 0, entry - 2]:
            steel.tube(
                side * x + f * (BASE + 3.87) + UP * 5.14, side * x + f * (BASE - 0.6) + UP * 9, 0.061, 5
            )
        for i in range(80):
            x = (i - 39.5) * BASE / 40
            for k, (lo, hi) in enumerate(
                zip((0.62, 15.2, 27.4, 39.6, 51.8), (15.2, 27.4, 39.6, 51.8, CORNICE))
            ):
                if k == 0 and abs(x) < entry:
                    continue
                u = f * BASE + side * (x - 0.23)
                v = u + side * (0.14 + 0.06 * abs(k - 2)) + f * (0.35 + 0.075 * (2 - abs(k - 2)))
                face(sky, u + UP * lo, v + UP * lo, v + UP * hi, u + UP * hi)
                face(steel, v + UP * lo, v + side * 0.086 + UP * lo, v + side * 0.086 + UP * hi, v + UP * hi)
        block(edge, f, 0, BASE, CORNICE - 0.44, BASE * 2, 0.59, 0.44)


def panel(left, right, tip, infill, bays):
    # 一片立面是单个平面三角形，横断面宽度线性变化。用两条斜边裁切每格，
    # 让玻璃、层间缝和竖框共面拼合。远景不靠叠两层近似共面的墙表示玻璃。
    mid = (left + right) * 0.5
    side = (right - left).normalized()
    half = (right - left).length * 0.5
    step = 2 * half / bays

    def width(z):
        return half * (tip.z - z) / (tip.z - mid.z)

    def point_at(x, z):
        return mid + (tip - mid) * ((z - mid.z) / (tip.z - mid.z)) + side * x

    def cell(part, l, r, z, t):
        # 裁剪后最多五个顶点。按横轴向右、竖轴向上排列。
        poly = [(l, z), (r, z), (r, t), (l, t)]
        for sign in [-1, 1]:
            out = []
            for a, b in zip(poly[-1:] + poly[:-1], poly):
                d0 = width(a[1]) - sign * a[0]
                d1 = width(b[1]) - sign * b[0]
                if d0 * d1 < 0:
                    u = d0 / (d0 - d1)
                    out.append((a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])))
                if d1 >= 0:
                    out.append(b)
            poly = out
        if len(poly) < 3:
            return
        pts = [point_at(x, h) for x, h in poly]
        pts = [p for i, p in enumerate(pts) if (p - pts[i - 1]).length > 0.0005]
        if len(pts) >= 3:
            face(part, *pts)

    # 普通层合并相邻两块玻璃的竖缝，设备带保留垂直百叶。
    bands = [(CORNICE, 346, 71), (371.6, 386.5, 4), (386.5, 394, 2), (394, 414.85, 5)]
    for i in range(bays):
        l = -half + i * step
        r = l + step
        cell(steel, l, l + 0.073, CORNICE, 414.85)
        for low, high, count in bands:
            for n in range(count):
                z = low + n * (high - low) / count
                t = low + (n + 1) * (high - low) / count
                if max(width(z), width(t)) <= max(l, -r):
                    continue
                cell(plinth, l + 0.073, r, z, z + (0.16 if low == CORNICE else 0.32))
                cell(infill, l + 0.073, r, z + (0.16 if low == CORNICE else 0.32), t)
        cell(steel, l + 0.073, l + 0.63, 346, 371.6)
        cell(infill, l + 0.63, r, 346, 371.6)
    cell(edge, -half, half, 414.85, 417)


def shaft():
    # 正置三角形在底部展开，倒三角形在屋顶展开。四对三角形共用八条长棱。
    corners = [(f - UP.cross(f)) * BASE + UP * CORNICE for f in DIRECTIONS]
    apexes = [f * APEX + UP * ROOF for f in DIRECTIONS]
    for i, a in enumerate(corners):
        b = corners[(i + 1) % 4]
        p = apexes[i]
        panel(a, b, p, glass, 20)
        panel(apexes[i - 1], p, a, sky, 16)
        for v in (a, b):
            edge.tube(v, p, 0.27, 6)
    face(steel, *apexes)


def communications():
    # 三层环形维护平台。留空的桁架同时给斜拉索让位。
    for h, r in [(417.95, 22.05), (421.46, 22.04), (425.05, 22.15)]:
        steel.hoop(r - 1.97, h, 0.63, 3.94, 48)
        edge.hoop(r - 0.12, h + 0.39, 0.17, 0.24, 48)
    for i in range(32):
        a, b = i * tau / 32, (i + 1) * tau / 32
        steel.tube(point(18.9, a, 417), point(18.9, a, 425.09), 0.22, 5)
        for lo, hi in [(418.2, 421.16), (421.72, 424.76)]:
            steel.tube(point(20.15, a, lo), point(20.15, (a + b) / 2, hi), 0.124, 4)
            steel.tube(point(20.15, (a + b) / 2, hi), point(20.15, b, lo), 0.124, 4)
        if i % 2 == 0:
            steel.tube(point(20.22, a, 425.32), point(20.22, a, 427.76), 0.115, 5)
            edge.tube(point(20.22, a, 427.46), point(20.22, a, 427.96), 0.255, 6)
    for i in range(8):
        a = (i + 0.5) * tau / 8
        steel.tube(point(15.86, a, 417), point(3.92, a, 455.8), 0.126, 5)
        edge.tube(point(15.86, a, 417), point(14.6, a, 421.1), 0.24, 6)
        steel.tube(point(2.66, a, 417), point(1.59, a, 454), 0.188, 5)
        steel.tube(point(2.66, a, 417), point(2.61, a, 435), 0.178, 5)
        for j in range(4):
            z = 417.6 + 4.27 * j
            steel.tube(point(2.68, a, z), point(2.68, a + pi / 4, z + 4.27), 0.097, 4)


def antenna():
    # 七段桅杆和逐层缩小的环台，白色套筒与镂空的广播段交替。
    levels = [
        (417, 1.48, 0),
        (455.9, 1.33, 4.55),
        (470.3, 1.13, 3.08),
        (483.3, 1.14, 2.85),
        (496.1, 1.04, 2.56),
        (508.72, 0.98, 2.25),
        (521.36, 0.84, 1.79),
        (533.42, 0.92, 1.33),
    ]
    for i, ((z, r, _), (t, s, rim)) in enumerate(pairwise(levels)):
        casing = edge if i in (4, 6) else steel
        casing.shell([(r, z), (r, t - 1.52), (s, t)], 12)
        steel.hoop((s + rim) / 2, t, 0.52, rim - s, 12)
        edge.hoop(rim - 0.09, t + 0.12, 0.27, 0.2, 12)
        for k in range(12):
            a = k * tau / 12
            steel.tube(point(s - 0.06, a, t - 1.68), point(rim - 0.20, a, t - 0.18), 0.114, 4)
            if i < 6:
                steel.tube(point(rim - 0.18, a, t + 0.19), point(rim - 0.18, a, t + 1.14), 0.057, 4)
                steel.tube(
                    point(rim - 0.18, a, t + 1.14), point(rim - 0.18, a + tau / 12, t + 1.14), 0.068, 4
                )
        if i in (1, 2, 3, 5):
            for k in range(6):
                a = tau * k / 6
                steel.tube(point(r + 0.28, a, z + 0.52), point(r + 0.28, a, t - 1.4), 0.115, 4)
                for j in range(4):
                    lo = z + 1.4 + j * 2.57
                    edge.tube(point(r + 0.28, a, lo), point(r + 0.28, a + pi / 3, lo + 2.15), 0.077, 4)
        elif i in (4, 6):
            for j in range(1, 6):
                steel.hoop(r + 0.03, z + 1.91 * j, 0.064, 0.09, 12)
    edge.shell([(1.17, 533.7), (1.17, 535.03), (0.39, 540.93), (0.24, 541.3)], 12)
    for j in range(6):
        a = tau * j / 6
        steel.tube(point(1.22, a, 533.75), point(0.34, a, 540.93), 0.089, 5)
    steel.shell([(0.31, 541.3), (0.27, 542.15), (0.096, 542.15), (0.068, 546.2)], 8)


podium()
shaft()
communications()
antenna()
for part, name, color in [
    (glass, "A Sloping curtain wall", (0.064, 0.159, 0.264)),
    (sky, "B Skyward curtain wall", (0.233, 0.412, 0.564)),
    (steel, "C Spire and framework", (0.122, 0.163, 0.206)),
    (edge, "D Stainless edges", (0.687, 0.751, 0.792)),
    (plinth, "E Podium and joints", (0.134, 0.214, 0.251)),
]:
    part.build(name, material(name, color))
export_model("one-world-trade-center", "One World Trade Center", 546.2)
