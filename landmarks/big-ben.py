"""伊丽莎白塔 · Tamatamatori · CC BY 4.0。米制模型，以塔轴地面为原点。"""

from itertools import pairwise
from math import cos, pi, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

stone, ribs, dark, slate, gold, enamel, blue, filigree = [Part() for _ in range(8)]
DIAL = 55


# 由南立面开始，沿塔轴复制到四个方向。数字与指针均使用凸起几何。
def front(side, x, r, z):
    return Vector(((x, -r), (r, x), (-x, r), (-r, -x))[side] + (z,))


def square(part, levels):
    start = len(part.v)
    for z, r in levels:
        part.v.extend(front(i, -r, r, z) for i in range(4))
    part.face(*reversed(range(start, start + 4)))
    for k in range(start, len(part.v) - 4, 4):
        for i in range(4):
            a, b = k + i, k + (i + 1) % 4
            part.face(a, b, b + 4, a + 4)
    part.face(*range(len(part.v) - 4, len(part.v)))


def cornice(z, r, h):
    square(ribs, [(z - h / 2, r - 0.24), (z, r), (z + h * 0.5, r)])


def face_panel(part, s, x, d, z, w, h):
    # 立面浅浮雕嵌入石墙。
    k = len(part.v)
    for r in (d - 0.23, d):
        part.v.extend(
            front(s, x + u, r, z + v) for u, v in [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)]
        )
    part.face(*range(k + 4, k + 8))
    for i in range(4):
        a, b = k + i, k + (i + 1) % 4
        part.face(a, b, b + 4, a + 4)


def lancets(s, n, span, d, z0, z1, radius):
    pitch = span / n
    for i in range(n):
        x = (i - (n - 1) / 2) * pitch
        z = z1 - min(0.62, pitch * 0.62)
        left, right = front(s, x - pitch / 2, d, z), front(s, x + pitch / 2, d, z)
        peak = front(s, x, d, z1)
        face_panel(dark, s, x, d - 0.04, z0, pitch * 0.87, z - z0)
        for p in (left, right):
            ribs.tube(p, peak, radius, 4, False)
        for sign in [-1, 1] if i == n - 1 else [-1]:
            a = x + sign * pitch / 2
            ribs.tube(front(s, a, d, z0), front(s, a, d, z), radius, 6, False)
        filigree.tube(front(s, x, d, z0), peak, radius * 0.26, 4, False)


def dial(s):
    def at(x, y, d=6.42):
        return front(s, x, d, DIAL + y)

    def radial(angle, r, d=6.42):
        return at(r * sin(angle), r * cos(angle), d)

    enamel.tube(at(0, 0, 6.18), at(0, 0, 6.37), 3.5, 80)
    for r, w, part in [
        (3.62, 0.13, gold),
        (3.46, 0.062, blue),
        (3.23, 0.043, blue),
        (2.49, 0.062, blue),
        (2.23, 0.044, blue),
        (0.3, 0.05, gold),
    ]:
        for j in range(64):
            part.tube(radial(j * tau / 64, r), radial((j + 1) * tau / 64, r), w, 4, False)
    for j in range(60):
        a = tau * j / 60
        blue.tube(radial(a, 3.23), radial(a, 3.47), 0.064 if j % 5 == 0 else 0.032, 4, False)
        filigree.tube(radial(a, 0.31, 6.38), radial(a, 2.22, 6.38), 0.016, 4, False)
    for j, label in enumerate(("XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI")):
        a = tau * j / 12
        for i, char in enumerate(label):

            def digit(u, v, i=i, label=label, a=a):
                x = (i - (len(label) - 1) / 2) * 0.25 + u
                return at(x * cos(a) + v * sin(a), v * cos(a) - x * sin(a))

            strokes = {"I": [(0, 0)], "V": [(0, -0.11), (0, 0.11)], "X": [(-0.1, 0.1), (0.1, -0.1)]}
            for l, r in strokes[char]:
                blue.tube(digit(l, 2.56), digit(r, 3.16), 0.062, 5)
        for r in [2.28, 3.34]:
            gold.tube(radial(a + pi / 12, r, 6.39), radial(a + pi / 12, r, 6.5), 0.092, 6)
    # 固定 10:10 以辨认表盘，不参与应用时钟计算。
    for a, r, w, d in [(10.1666667 * pi / 6, 2.37, 0.115, 6.54), (pi / 3, 3.31, 0.078, 6.64)]:
        blue.tube(radial(a, -0.62, d), radial(a, r, d), w, 6)
        blue.tube(radial(a, r * 0.72, d), radial(a, r * 0.83, d), 1.7 * w, 6)
    gold.tube(at(0, 0, 6.38), at(0, 0, 6.76), 0.22, 16)


def pinnacle(p, z, h, r):
    a = Vector((p.x, p.y, z))
    gold.tube(a, a + Vector((0, 0, h)), r, 6)
    gold.tube(a + Vector((0, 0, h * 0.69)), a + Vector((0, 0, h * 0.78)), r * 2.65, 6)
    ribs.tube(a, a + Vector((0, 0, h * 0.38)), r * 2.4, 6)


def facade(s):
    for i in range(9):
        x = (i - 4) * 1.016
        ribs.tube(front(s, x, 5.7, 0.9), front(s, x, 5.7, 47.6), 0.146, 6)
        if i < 8:
            for z in (3.2, 14.3, 25.4, 36.5):
                face_panel(dark, s, x + 0.508, 5.68, z, 0.49, 8.8)
                filigree.tube(front(s, x + 0.508, 5.7, z), front(s, x + 0.508, 5.7, z + 8.8), 0.038, 4, False)
    for sign in [-1, 1]:
        x = sign * 4.8
        face_panel(stone, s, x, 5.83, 1.1, 1.28, 46.5)
        face_panel(stone, s, x, 6.34, 48, 1.5, 11.92)
        for shift in (-0.54, 0, 0.54):
            ribs.tube(front(s, x + shift, 6.36, 48), front(s, x + shift, 6.36, 60.08), 0.13, 6)
    for z, d, top, r in [(1.1, 5.65, 47.9, 0.51), (47.75, 6.1, 60.1, 0.58), (60, 5.43, 64.8, 0.23)]:
        ribs.tube(front(s, -d, d, z), front(s, -d, d, top), r, 8)
    lancets(s, 9, 8.35, 5.86, 44.9, 47.55, 0.086)
    lancets(s, 9, 8.36, 6.39, 47.92, 50.31, 0.125)
    lancets(s, 8, 8.32, 5.79, 60.08, 64.05, 0.14)
    lancets(s, 6, 5.25, 2.96, 72.3, 76.72, 0.103)
    dial(s)
    for sign in (-1, 1):
        for v in (51.56, 58.51):
            gold.tube(front(s, sign * 3.48, 6.2, v), front(s, sign * 3.48, 6.45, v), 0.374, 8)
    for d, z, h, r in [(6.13, 59.65, 2.6, 0.095), (5.53, 64.27, 4.74, 0.083), (2.74, 76.95, 3.67, 0.056)]:
        pinnacle(front(s, -d, d, z), z, h, r)
    # 钟室下的折线饰带、屋顶四角的矮尖饰。
    for j in range(9):
        x = (j - 4) * 0.9
        for sign in [-1, 1]:
            gold.tube(front(s, x + sign * 0.45, 6.38, 59.92), front(s, x, 6.38, 60.27), 0.075, 4, False)
    for sign in [-1, 1]:
        pinnacle(front(s, sign * 4.94, 5.57, 64.55), 64.55, 1.91, 0.054)
    for z, d in [(64.64, 5.57), (77.26, 2.77)]:
        for j in range(16):
            x = d * (j / 8 - 1)
            gold.tube(front(s, x, d, z - 0.26), front(s, x, d, z + 0.54), 0.064, 4)
    for roof in (LOWER, SPIRE):
        for i in range(-4, 5):
            for (z0, r0), (z1, r1) in pairwise(roof):
                ribs.tube(front(s, r0 * i / 4, r0, z0), front(s, r1 * i / 4, r1, z1), 0.049, 4, False)
    for z, d, n in [(65.5, 4.98, 5), (67.67, 3.84, 4), (80.1, 1.83, 3), (83.9, 1.05, 2)]:
        for j in range(n):
            x = (j - (n - 1) / 2) * d * 1.58 / n
            face_panel(dark, s, x, d, z, 0.5, 0.72)
            for sign in (-1, 1):
                gold.tube(
                    front(s, x + 0.33 * sign, d, z + 0.7), front(s, x, d - 0.12, z + 1.1), 0.068, 4, False
                )


LOWER = [(64.8, 5.46), (65.6, 4.83), (67.8, 3.64), (70.25, 3.12), (72, 2.91)]
SPIRE = [(77.38, 2.82), (78.78, 2.15), (82.1, 1.25), (86, 0.68), (90.5, 0.29)]
square(stone, [(-2, 6), (1.18, 6), (1.45, 5.66), (47.45, 5.66), (47.96, 6.26), (60, 6.26)])
square(dark, [(60, 5.67), (64.8, 5.67)])
square(slate, LOWER)
square(dark, [(72, 2.88), (77.38, 2.88)])
square(slate, SPIRE)
for z in (2, 13.16, 24.26, 35.36, 46.46):
    cornice(z, 6.06, 0.42)
for z, r, h in [
    (47.7, 6.54, 0.58),
    (50.45, 6.59, 0.4),
    (59.5, 6.52, 0.29),
    (60, 6.58, 0.38),
    (64.47, 5.93, 0.58),
    (72, 3.13, 0.55),
    (76.9, 3.06, 0.33),
    (77.3, 2.93, 0.27),
]:
    cornice(z, r, h)
for s in range(4):
    facade(s)
gold.shell(
    [
        (0.34, 90.5),
        (0.54, 90.87),
        (0.5, 91.7),
        (0.21, 91.93),
        (0.13, 93.1),
        (0.43, 93.42),
        (0.2, 93.8),
        (0.06, 96),
    ],
    10,
)
for s in range(4):
    for h, r in [(92.98, 0.86), (94.94, 0.35)]:
        gold.tube((0, 0, h), front(s, 0, r, h + 0.11), 0.063, 6)
        gold.tube(front(s, 0, r, h - 0.115), front(s, 0, r, h + 0.165), 0.088, 6)
stone.build("Masonry", material("Stone", (0.63, 0.43, 0.24)))
ribs.build("Gothic mouldings", material("Limestone", (0.74, 0.561, 0.34)))
dark.build("Lancet windows", material("Recess", (0.069, 0.055, 0.042)))
slate.build("Roofs", material("Iron", (0.165, 0.183, 0.208)))
gold.build("Finials and dial frames", material("Gilding", (0.9, 0.535, 0.102)))
enamel.build("Opal dials", material("Opal", (0.93, 0.95, 0.95)))
blue.build("Numerals and hands", material("Prussian blue", (0.014, 0.047, 0.135)))
filigree.build("Secondary mullions", material("Leading", (0.14, 0.196, 0.201)))
export_model("big-ben", "伊丽莎白塔（大本钟）", 96)
