"""哈利法塔 · Tamatamatori · CC BY 4.0。以米为单位，塔轴为原点。"""

from itertools import pairwise

import bpy
from mathutils import Vector

from burj_profile import HEIGHT, LEVELS, outline
from landmark_blender import Part, export_model, material

MECHANICAL = (73, 156, 268, 398, 514, 592)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
glass, roofs, belts, spire, spandrels, mullions = [Part() for _ in range(6)]


def loop(part, poly, z, depth):
    first = len(part.v)
    for j, p in enumerate(poly):
        # 沿各折线的外法线挤出层间带，避免长翼端部和两翼交界处宽度悬殊。
        edge = poly[(j + 1) % len(poly)] - poly[j - 1]
        v = p - 1j * edge / abs(edge) * depth
        part.v.append(Vector((v.real, v.imag, z)))
    return list(range(first, len(part.v)))


def strip(part, poly, profile):
    last = None
    for z, d in profile:
        row = loop(part, poly, z, d)
        if last:
            for j in range(len(row)):
                part.face(last[j - 1], last[j], row[j], row[j - 1])
        last = row


def band(part, poly, z, h, w):
    strip(part, poly, [(z, -0.05), (z, w), (z + h, w), (z + h, -0.05)])


for lo, hi in pairwise([-5] + LEVELS):
    poly = outline(lo)
    strip(glass, poly, [(lo, 0), (hi, 0)])
    if lo == -5:
        roofs.face(*reversed(loop(roofs, poly, lo, 0)))
    roofs.face(*loop(roofs, poly, hi, 0))
    band(roofs, poly, hi - 0.64, 0.64, 0.20 if lo < 515 else 0.10)
    # 设备层在几组翼端退台下方。粗腰线进入网页，密集的窗间横板和竖梃仅用于本地。
    if hi in MECHANICAL:
        strip(
            belts,
            poly,
            [
                (hi - 10, -0.1),
                (hi - 10, 0.29),
                (hi - 9.4, 0.29),
                (hi - 9.4, 0.12),
                (hi - 1, 0.12),
                (hi - 1, 0.29),
                (hi - 0.65, 0.29),
                (hi - 0.65, -0.1),
            ],
        )
        for j in range(12):
            band(spandrels, poly, hi - 9.2 + 0.69 * j, 0.21, 0.25)
    if hi <= 690:
        bottom = max(0, lo)
        top = hi - (10 if hi in MECHANICAL else 0)
        n = max(1, round((top - bottom) / (3.65 if lo < 398 else 4.05)))
        for j in range(n):
            band(spandrels, poly, bottom + (top - bottom) * j / n, 0.52, 0.06)
        for j, p in enumerate(poly):
            a = poly[j - 1]
            count = max(1, round(abs(p - a) / 1.55))
            for k in range(count):
                u = a + (p - a) * (k / count)
                mullions.tube((u.real, u.imag, bottom), (u.real, u.imag, top), 0.082, 5, False)

spire.shell(
    [
        (1.05, 708),
        (1.05, 768),
        (0.99, 768),
        (0.99, 792),
        (0.76, 792),
        (0.76, 810),
        (0.68, 810),
        (0.68, HEIGHT),
    ],
    24,
)
for z in (768, 792, 810, 825):
    spire.hoop(1.32 if z <= 792 else 0.94, z, 0.46, 0.68, 24)

for obj, name, rgb in (
    (glass, "WingGlass", (0.15, 0.32, 0.47)),
    (roofs, "Terraces", (0.58, 0.67, 0.75)),
    (belts, "Mechanical", (0.34, 0.43, 0.5)),
    (spire, "Pinnacle", (0.69, 0.75, 0.81)),
    (spandrels, "Spandrels", (0.48, 0.59, 0.68)),
    (mullions, "Mullions", (0.66, 0.73, 0.77)),
):
    obj.build(name, material(name, rgb))
export_model("burj-khalifa", "哈利法塔", HEIGHT)
