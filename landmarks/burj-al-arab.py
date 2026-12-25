"""帆船酒店 · Tamatamatori · CC BY 4.0。独立构造双翼、张拉膜、弧梁和海侧桅杆。"""

from itertools import pairwise
from math import cos, sin, tau

import bpy
from mathutils import Vector

from arab_profile import (
    BAR_HALF,
    BAR_X,
    BAR_Z,
    HEIGHT,
    PAD_R,
    PAD_X,
    PAD_Z,
    ROOF,
    SILLS,
    STATIONS,
    aft,
    arch,
    arch_offset,
    sail,
    section,
)
from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
glass, fabric, steel, mast, truss, pad, bar, window, bands = [Part() for _ in range(9)]


def loft(part, rings, caps=True, smooth=False):
    """各圈从轴正向看按逆时针排列，首尾不重复。"""
    last = None
    for contour in rings:
        row = []
        for p in contour:
            row.append(len(part.v))
            part.v.append(Vector(p))
        if last is None:
            if caps:
                part.face(*reversed(row))
        else:
            for j in range(len(row)):
                part.face(last[j - 1], last[j], row[j], row[j - 1], smooth=smooth)
        last = row
    if caps:
        part.face(*last)


def box(z, x1, x2, y1, y2):
    return [(x1, y1, z), (x2, y1, z), (x2, y2, z), (x1, y2, z)]


def body(z, d=0):
    x, m, b, *_ = section(z)
    rear, y = aft(z)
    # 中庭基面略内退，露出两翼正面的窄窗。钢桅位于两翼交线以外。
    half = [(-5 - d, 8 + d), (rear, y - 2 + d), (x - 5, b + d), (x + d, b - 2 + d), (x + d, m), (x - 1, m)]
    return [(a, -b, z) for a, b in half] + [(a, b, z) for a, b in reversed(half)]


levels = {r[0] for r in STATIONS if r[0] <= ROOF} | set(SILLS)
# 外侧楼层横带留在可编辑工程，网页版仅保留三道大梁和屋面。
for low, high, n in zip(SILLS, (*SILLS[1:], ROOF), (7, 9, 8, 2), strict=True):
    for j in range(n):
        z = low + (high - low) * j / n
        levels.update((z, z + 1.39))
        loft(bands, [body(h, 0.25) for h in sorted(levels) if z <= h <= z + 1.39])
loft(glass, [body(h) for h in [-4] + sorted(levels)])
loft(steel, [body(z, 0.5) for z in [-4, 9]])
for z in (*SILLS[1:], ROOF):
    loft(steel, [body(z - 1.1, 0.32), body(z, 0.32)])

# 十段膜面。帆边落在玻璃边界，底部与顶部沿曲线封回中庭。
rows = []
for j in range(51):
    z = SILLS[0] + (SILLS[-1] - SILLS[0]) * j / 50
    row = [sail(z, i / 8) for i in range(-8, 9)]
    row.extend([(section(z)[0] - 1.3, y * section(z)[1], z) for y in (1, -1)])
    rows.append(row)
loft(fabric, rows, smooth=True)
for row in rows[::5]:
    for left, right in pairwise(row[:-2]):
        bands.tube(left, right, 0.16, 6, False)
for k in (0, 16):
    for a, b in pairwise(rows):
        steel.tube(a[k], b[k], 0.38, 6, False)

for side in (-1, 1):
    # 左右弧梁向上汇入桅肩。上段留出实景可见的三角开口。
    rings = []
    for z in [-4] + [r[0] for r in STATIONS]:
        x, y = arch(z)
        dx, dy = arch_offset(z)
        rings.append(box(z, x - dx, x + dx, side * y - dy, side * y + dy))
    loft(steel, rings)
    aft_wall = []
    for z in (-4, 9, 62, 126, 186, 201, 248, 262, 273):
        x, y = aft(z)
        if z > 248:
            x = min(x, 5 - (z - 248) * 0.22)
        a = -4 if z < 248 else -4 + (z - 248) * 0.04
        aft_wall.append(box(z, a, x, side * y - 1.55, side * y + 1.55))
    loft(steel, aft_wall)
    # 横梁及三层双弦斜撑，弦杆之间交替布置细腹杆。
    for z in SILLS:
        x, y = arch(z)
        a, b = aft(z)
        u = Vector((a - 1, side * b, z))
        v = Vector((x, side * y, z))
        normal = Vector((v.y - u.y, u.x - v.x, 0)).normalized() * 1.43
        loft(
            steel,
            [
                [p + Vector((0, 0, h)) for p in [u + normal, v + normal, v - normal, u - normal]]
                for h in (-1.8, 1.8)
            ],
        )
        truss.tube(v, (x, side * (section(z)[2] - 5), z), 1.05)
    for low, high in pairwise(SILLS):
        a, b = aft(low)
        x, y = arch(high)
        start = Vector((a - 2, side * b, low + 2))
        end = Vector((x, side * y, high - 2))
        dv = end - start
        across = Vector((dv.x, dv.y, 0)).normalized() * dv.z - Vector((0, 0, Vector((dv.x, dv.y, 0)).length))
        offset = across.normalized() * 2.3
        for k in (1, -1):
            truss.tube(start + k * offset, end + k * offset, 0.53, 8)
        for k in range(14):
            u = start + dv * (k / 14)
            v = start + dv * ((k + 1) / 14)
            h = (-1) ** k * offset
            truss.tube(u + h, v - h, 0.24, 6, False)

# 透空塔冠的横撑和削尖桅杆。+X 侧尖端落在推算轴上。
for z in (206, 218, 230, 242, 254, 266):
    mast.tube((-0.9, -aft(z)[1], z), (-0.9, aft(z)[1], z), 0.62)
loft(
    mast,
    [box(z, -3.6, 0, -1.5, 1.5) for z in (199, 314)]
    + [[(-3.6, -1.5, 314.1), (0, -0.05, HEIGHT), (0, 0.05, HEIGHT), (-3.6, 1.5, 314.1)]],
)


# 海侧餐厅为横向椭圆舱。端面深色窗退进白色边框。
def pod(y, rx, rz):
    return [(BAR_X + rx * cos(tau * i / 28), y, BAR_Z - rz * sin(tau * i / 28)) for i in range(28)]


loft(bar, [pod(y, 9.7, 4.45) for y in (-BAR_HALF, BAR_HALF)], smooth=True)
for side in (-1, 1):
    y = side * BAR_HALF
    loft(window, [pod(y + h, 8.4, 3.24) for h in sorted((0, side * 0.08))])
    loft(bar, [pod(y + h, 9.7, 4.45) for h in sorted((0, side * 0.55))], False, True)
    steel.tube((0.6, side * 10, 173), (BAR_X, side * 27, 188), 1.7)

# 停机坪圆盘、锥托、支腿及通道。
pad.shell(
    [(1, 189), (4, 198), (7, 202), (PAD_R - 0.4, PAD_Z - 1.35), (PAD_R, PAD_Z - 0.4), (PAD_R, PAD_Z)], 48
)
for v in pad.v:
    v.x += PAD_X
for side in (-1, 1):
    pad.tube((PAD_X, side * 2, 198), (63, side * 14, 185), 0.78)
loft(pad, [box(z, 52, PAD_X, -2.4, 2.4) for z in (201, 203)])

for obj, name, rgb in (
    (glass, "Hotel", (0.072, 0.20, 0.345)),
    (fabric, "Membrane", (0.76, 0.835, 0.85)),
    (steel, "Frame", (0.79, 0.84, 0.90)),
    (mast, "Mast", (0.83, 0.87, 0.91)),
    (truss, "Trusses", (0.64, 0.73, 0.78)),
    (pad, "Helipad", (0.67, 0.76, 0.8)),
    (bar, "Skyview", (0.75, 0.83, 0.89)),
    (window, "Bar glazing", (0.04, 0.13, 0.22)),
    (bands, "Floor bands", (0.54, 0.65, 0.71)),
):
    obj.build(name, material(name, rgb))
export_model("burj-al-arab", "帆船酒店", HEIGHT)
