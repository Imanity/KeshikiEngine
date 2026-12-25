"""乐天世界塔 · Tamatamatori · CC BY 4.0。独立建模，保留周围商场。"""

from itertools import pairwise
from math import cos, pi, sin

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material
from lotte_profile import BELTS, BRIDGE, HEIGHT, ROOF, SECTIONS, section

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
glass, channel, silver, lattice, deck, fine, vents = [Part() for _ in range(7)]
SIGNS = (-1, 1)
LEVELS = [-9] + [row[0] for row in SECTIONS if row[0] <= ROOF]
N = 32


def arc(z, t, side, pad=0):
    """沿每一瓣外墙逆时针行走，t 从开缝一端的 0 到另一端的 1。"""
    x, y, n, gap, _ = section(z)

    def point(a):
        u, v = cos(a), sin(a)
        r = (2 / (abs(u + v) ** n + abs(u - v) ** n)) ** (1 / n)
        return u * r, v * r

    # 截取圆角方形对角线两端，形成两条沿塔身逐渐加宽的竖缝。
    lo, hi = 0, pi / 2
    for _ in range(16):
        a = (lo + hi) / 2
        if point(a)[1] * y < gap:
            lo = a
        else:
            hi = a
    u, v = point(a + t * (pi - 2 * a))
    return Vector((side * u * (x + pad) / point(a)[0], side * v * (y + pad), z))


def strip(part, rows, smooth=False):
    k = len(part.v)
    w = len(rows[0])
    for row in rows:
        part.v.extend(row)
    for j in range(len(rows) - 1):
        for i in range(w - 1):
            p = k + j * w + i
            part.face(p, p + 1, p + w + 1, p + w, smooth=smooth)


def box(part, center, size):
    base = len(part.v)
    for h in SIGNS:
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            part.v.append(Vector(center) + Vector((i * size[0], j * size[1], h * size[2])) / 2)
    for face in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        part.face(*(base + i for i in face))


def slot(z, s):
    x, _, _, g, d = section(z)
    return [Vector((s * u, s * v, z)) for u, v in [(x, -g), (x - d, -g), (x - d, g), (x, g)]]


def cap(z, up):
    # 凹口单独接到中央屋面，避免大多边形在开缝处被错误扇形剖分。
    for s in SIGNS:
        row = [arc(z, i / N, s) for i in range(N + 1)]
        k = len(glass.v)
        glass.v.extend(row if up else row[::-1])
        glass.face(*range(k, k + len(row)))
    k = len(channel.v)
    path = slot(z, 1)[1:3] + slot(z, -1)[1:3]
    channel.v.extend(path if up else path[::-1])
    channel.face(*range(k, k + 4))


def facade(s):
    strip(glass, [[arc(z, i / N, s) for i in range(N + 1)] for z in LEVELS], True)
    strip(channel, [slot(z, s) for z in LEVELS])
    for t in (0, 1):
        line = [arc(z, t, s) for z in LEVELS]
        for a, b in pairwise(line):
            silver.tube(a, b, 0.53, 8, False)

    # 细窗框仅留在 Blender 工程中。横向层间带顺应圆角，深色通风带分布在各立面。
    for i in range(1, 64):
        t = i / 64
        strip(fine, [[arc(z, t + q * 0.00088, s, 0.16) for q in SIGNS] for z in LEVELS[1:]], True)
    for z in range(5, ROOF, 4):
        strip(fine, [[arc(z + h, i / N, s, 0.067) for i in range(N + 1)] for h in (-0.10, 0.10)], True)
    for center, count, pitch in BELTS:
        for j in range(count):
            z = center + (j - (count - 1) / 2) * pitch
            for t in (0.245, 0.755):
                strip(
                    vents,
                    [[arc(z + h, t + i * 0.02, s, 0.115) for i in range(-3, 4)] for h in (-0.82, 0.82)],
                    True,
                )


def lantern(s):
    # 独立双瓣钢架，开放式灯笼段。镂空到实际几何中，避免贴图或透明排序。
    def post(t, z, inset=0):
        p = arc(z, t, s, inset)
        p.z -= 2.35 * (2 * t - 1) ** 2 * max(0, (z - BRIDGE) / (HEIGHT - BRIDGE))
        return p

    levels = [ROOF, 511, 517, 523, 529, 535, BRIDGE, 548, HEIGHT]
    for i in range(17):
        t = i / 16
        for a, b in pairwise((ROOF, BRIDGE, HEIGHT)):
            silver.tube(post(t, a), post(t, b), 0.5 if i in (0, 16) else 0.245, 6)
    for z in levels:
        for i in range(16):
            a, b = i / 16, (i + 1) / 16
            silver.tube(post(a, z), post(b, z), 0.47 if z == HEIGHT else 0.34, 6, False)
            lattice.tube(post(a, z, -1.25), post(b, z, -1.25), 0.42, 6, False)
            if i % 2 == 0:
                lattice.tube(post(a, z), post(a, z, -1.25), 0.23, 5, False)
        # 每层的检修走道。
        strip(deck, [[post(i / 16, z, pad) for i in range(17)] for pad in (0, -1.28)])
    for j, (a, b) in enumerate(pairwise(levels)):
        for i in range(8):
            start, end = i / 8, (i + 1) / 8
            if (j + i) % 2:
                start, end = end, start
            silver.tube(post(start, a, -0.48), post(end, b, -0.48), 0.32, 6, False)
    for t in (0.125, 0.375, 0.625, 0.875):
        lattice.tube(post(t, ROOF, -1.25), post(t, HEIGHT, -1.25), 0.54, 8)
    # 两侧狭缝中的设备平台。
    for z in (470, 474):
        x, _, _, g, d = section(z)
        box(deck, (s * (x - d / 2), 0, z), (d + 0.7, 2 * g, 0.7))


for side in SIGNS:
    facade(side)
    lantern(side)
# 以最高钢管外缘定标。只压缩桥面上方的顶框，保留桥面和所有楼层原标高。
top = max(v.z for part in (lattice, silver, deck) for v in part.v)
for part in (lattice, silver, deck):
    for v in part.v:
        if v.z > BRIDGE:
            v.z = BRIDGE + (v.z - BRIDGE) * (HEIGHT - BRIDGE) / (top - BRIDGE)
cap(-9, False)
cap(ROOF, True)
box(channel, (0, 0, 509), (13.8, 14, 8))
box(silver, (0, 0, 513.3), (14.5, 14.6, 0.6))
box(deck, (0, 0, BRIDGE - 0.38), (2.4, 11, 0.76))
for s in SIGNS:
    for h in (0.53, 1.13):
        silver.tube((1.1 * s, -5.5, BRIDGE + h), (1.1 * s, 5.5, BRIDGE + h), 0.072, 6)
    for k in range(-5, 6, 2):
        silver.tube((1.1 * s, k, BRIDGE), (1.1 * s, k, BRIDGE + 1.13), 0.062, 6)
    # 支座跨过两瓣内缘，连接走道与桥面。
    box(deck, (0, s * 9.45, BRIDGE - 0.38), (3.2, 7.9, 0.76))

glass.build("圆角渐收幕墙", material("浅蓝玻璃", (0.23, 0.40, 0.54)))
channel.build("纵槽及屋面", material("深色夹层", (0.05, 0.12, 0.19)))
silver.build("塔冠外框和收边", material("铝板", (0.86, 0.90, 0.93)))
lattice.build("塔冠内桁架", material("框架", (0.38, 0.47, 0.52)))
deck.build("空中桥和走道", material("钢板", (0.42, 0.48, 0.5)))
fine.build("细窗框与层间带", material("银白竖梃", (0.72, 0.80, 0.85)))
vents.build("设备横带", material("格栅", (0.075, 0.13, 0.16)))
export_model("lotte-world-tower", "乐天世界塔", HEIGHT)
