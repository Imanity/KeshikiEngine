"""大阪城天守阁 · Tamatamatori · CC BY 4.0。"""

from itertools import pairwise
from math import cos, exp, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material
from osaka_profile import DEPTH, EAVES, GABLES, HEIGHT, PLINTH, RIDGE, WALLS

SIGNS = (-1, 1)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
plaster, wood, tile, rim, gilt, grille, stone, block, glass = [Part() for _ in range(9)]


def xyz(q, u, d, z):
    # 正面横轴向右，进深轴向外。依次转向南、东、北、西。
    return Vector(((u, -d), (d, u), (-u, d), (-d, -u))[q] + (z,))


def panel(p, *corners):
    k = len(p.v)
    p.v.extend(corners)
    p.face(*range(k, k + len(corners)))


def rect(p, q, x, d, z, w, h):
    panel(
        p,
        xyz(q, x - w / 2, d, z),
        xyz(q, x + w / 2, d, z),
        xyz(q, x + w / 2, d, z + h),
        xyz(q, x - w / 2, d, z + h),
    )


def box(p, q, x, d, z, w, t, h):
    rings = [
        [xyz(q, x + i * w / 2, d + j * t / 2, k) for i, j in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]
        for k in [z, z + h]
    ]
    panel(p, *reversed(rings[0]))
    panel(p, *rings[1])
    for i in range(4):
        panel(p, rings[0][i - 1], rings[0][i], rings[1][i], rings[1][i - 1])


def axis(pair, q):
    return pair[::-1] if q % 2 else pair


def masonry(x, y, u, v, lo, hi, offset=0, dx=0):
    def extents(t):
        return x + (u - x) * (2 * t - t * t), y + (v - y) * (2 * t - t * t)

    n = round((hi - lo) / 0.94)
    for q in range(4):

        def pos(t, f, r=0, q=q):
            a, b = axis(extents(t), q)
            return xyz(q, f * a, b + r, lo + t * (hi - lo)) + Vector((dx, -offset, 0))

        panel(
            stone,
            pos(0, -1),
            pos(0, -1) + Vector((0, 0, -DEPTH)),
            pos(0, 1) + Vector((0, 0, -DEPTH)),
            pos(0, 1),
        )
        for j in range(n):
            a, b = j / n, (j + 1) / n
            panel(stone, pos(a, -1), pos(a, 1), pos(b, 1), pos(b, -1))
            # 错缝砌石。轮廓角保留整石，随机性来自可复现的行列函数。
            count = round(axis((x, y), q)[0] / 1.25)
            split = (
                [-1]
                + [
                    -1 + 2 * (k + 0.23 * sin(42 * j + 11 * k) + 0.32 * (j % 2)) / count
                    for k in range(1, count)
                ]
                + [1]
            )
            for k, (l, r) in enumerate(pairwise(split)):
                f = 0.06 + 0.045 * sin(k * 56 + j * 23)
                front = [
                    pos(t, s, f)
                    for t, s in [
                        (a + 0.002, l + 0.002),
                        (a + 0.002, r - 0.002),
                        (b - 0.002, r - 0.002),
                        (b - 0.002, l + 0.002),
                    ]
                ]
                panel(block if (j + 2 * k) % 3 else stone, *front)
                for m in [0, 3]:
                    i, h = front[m - 1], front[m]
                    back = xyz(q, 0, -f - 0.01, 0)
                    panel(stone, i + back, h + back, h, i)
    box(stone, 0, dx, offset, hi - 0.15, u * 2, v * 2, 0.15)


def base():
    masonry(18.55, 20.7, *WALLS[0], 0, PLINTH)
    # 小天守台与东侧登城踏步。
    masonry(15.6, 9, 14.95, 8.4, 0, 8.45, 28.0, 1.55)
    masonry(12.8, 5.95, 12.15, 5.4, 0, 8.36, 41.1, -1.55)
    for i in range(35):
        box(block, 0, 13.82, 47 - i * 0.31, -DEPTH, 6.45, 0.32, DEPTH + 8.45 * (i + 1) / 35)
    for i in [-13.3, 10.45]:
        box(block, 0, i, 41.15, 8.35, 0.59, 10.5, 0.71)
    for i in range(21):
        box(stone, 0, -5, 30 - i * 0.56, 8.44, 5, 0.57, (i + 1) * 4.86 / 21)
    box(wood, 0, -5, 18.72, PLINTH, 5.2, 0.4, 2.85)
    box(wood, 0, -5, 19.72, 16.1, 6.3, 2.8, 0.36)
    box(tile, 0, -5, 19.6, 16.46, 6, 2.9, 0.32)
    # 西南外置升降机及入楼连廊。
    box(glass, 0, -15.8, 26.2, -DEPTH, 3.4, 3.9, 17.7 + DEPTH)
    box(glass, 0, -15.8, 22, 12.8, 3.15, 5, 2.8)
    for i in range(6):
        box(grille, 0, -15.8, 26.2, 8 + i * 1.91, 3.52, 4.02, 0.12)
    for i in range(4):
        box(grille, 0, -17.48 + i * 1.12, 28.16, 8, 0.1, 0.1, 9.7)
    box(wood, 0, -15.8, 26.2, 17.65, 3.7, 4.2, 0.3)


def window(q, x, d, z, w, h):
    rect(wood, q, x, d + 0.025, z, w, h)
    for n in range(1, 6):
        mid = x + w * (n / 6 - 0.5)
        for s in SIGNS:
            u = mid + s * 0.045
            face = [
                xyz(q, mid, d + 0.089, z),
                xyz(q, u, d + 0.023, z),
                xyz(q, u, d + 0.023, z + h),
                xyz(q, mid, d + 0.089, z + h),
            ]
            panel(grille, *(face if s > 0 else face[::-1]))
    rect(grille, q, x, d + 0.054, z + 0.55 * h, w, 0.058)


def walls(level, start):
    x, y = WALLS[level - 1]
    top = EAVES[level - 1][2]
    box(wood if level == 5 else plaster, 0, 0, 0, start, 2 * x, 2 * y, top - start)
    for q in range(4):
        a, b = axis((x, y), q)
        if level == 5:
            for i in range(-6, 7):
                box(gilt, q, i * 0.97, b + 0.04, 42.45, 0.19, 0.14, 0.25)
            for s in SIGNS:
                # 虎纹浮饰简化成分节起伏的金色轮廓。
                for i, h in enumerate([0.31, 0.6, 0.78, 0.7, 0.62, 0.67, 0.95, 0.84]):
                    rect(gilt, q, s * (2.25 + i * 0.35), b + 0.03, 40.87 + 0.07 * sin(i), 0.36, h)
                for j in [3, 6]:
                    rect(gilt, q, s * (2.25 + j * 0.35), b + 0.04, 40.58, 0.27, 0.41)
            box(wood, q, 0, b + 0.51, 42.75, 2 * a + 2, 1.04, 0.4)
            for k in range(20):
                box(grille, q, (a + 0.81) * (2 * k / 19 - 1), b + 0.82, 43.13, 0.071, 0.071, 2.93)
            for z in (43.38, 43.83, 44.16):
                box(grille, q, 0, b + 0.82, z, 2 * a + 1.8, 0.095, 0.087)
            continue
        if level == 1:
            for u in [-a + 1.55, 0, a - 1.55]:
                box(plaster, q, u, b + 0.25, 14.65, 3.12, 0.8, 4.79)
                box(grille, q, u, b + 0.27, 14.5, 3.22, 0.88, 0.16)
            for i in range(-7, 8):
                rect(wood, q, i * a / 8, b + 0.015, 13.77, 0.36, 0.54)
        count = [3, 3, 2, 2][level - 1]
        for s in SIGNS:
            for j in range(count):
                u = (j + (0.94 if level == 1 else 0.55)) * a / (count + (0.8 if level == 1 else 0))
                width = min(1.15, a / count * 0.21)
                for k in SIGNS:
                    window(
                        q,
                        u * s + k * (width / 2 + 0.11),
                        b,
                        top - 4.48 if level < 4 else top - 3.69,
                        width,
                        1.73 if level < 4 else 1.35,
                    )


def curve(u):
    # 起翘的隅棟，顶重东西面中央另起唐破风。
    return 0.8 * abs(u) ** 5


def roof(q, level):
    width, d = axis(EAVES[level - 1][:2], q)
    top = EAVES[level - 1][2]
    if level == 5:
        inner, back = axis((5.85, 6), q)
        rise = 1.28
    else:
        inner, back = axis(WALLS[level], q)
        rise = [3.1, 2.9, 2.29, 1.75][level - 1]

    def pos(u, t, lift=0, out=0):
        z = top - 0.8 + curve(u) * (1 - t) + rise * (0.57 * t + 0.43 * t * t)
        if q % 2 and level == 5:
            z += 0.79 * exp(-((u / 0.22) ** 4)) * (1 - t)
        return xyz(q, u * (width + (inner - width) * t), d + (back - d) * t + out, z + lift)

    n = 28 if level == 5 else 16
    for j in range(n):
        a, b = 2 * j / n - 1, 2 * (j + 1) / n - 1
        for t, h in pairwise((0, 0.28, 0.61, 1)):
            panel(tile, pos(a, t), pos(b, t), pos(b, h), pos(a, h))
        for p, lo, hi, out in [(wood, -0.57, -0.38, 0), (grille, -0.38, -0.18, 0.02), (tile, -0.18, 0, 0)]:
            panel(p, pos(a, 0, lo, out), pos(b, 0, lo, out), pos(b, 0, hi, out), pos(a, 0, hi, out))
        panel(wood, pos(a, 0, -0.57), pos(a, 1, -0.6), pos(b, 1, -0.6), pos(b, 0, -0.57))
        for u in (a, (a + b) / 2):
            box(grille, q, width * u, d - 0.58, pos(u, 0).z - 0.65, 0.124, 1.09, 0.15)
            # 凸起瓦列。三角截面在日照下给出细条明暗。
            for t, h in pairwise((0, 0.35, 0.7, 1)):
                for s in SIGNS:
                    v = u + s * 0.052 / width
                    points = [pos(u, t, 0.038), pos(v, t), pos(v, h), pos(u, h, 0.038)]
                    panel(rim, *(points if s > 0 else points[::-1]))
    for a, b in pairwise((0, 0.2, 0.5, 0.8, 1)):
        rim.tube(pos(1, a, 0.08), pos(1, b, 0.08), 0.176, 6)
    gilt.tube(pos(1, 0, 0.08), pos(1, 0, 0.48), 0.123, 6)


def crest(q, x, d, z, h):
    # 鯱与脊端饰件。逐层收窄，带反卷尾鳍。
    k = len(gilt.v)
    n = 8
    for a, r, t in [
        (0, 0.24, 0),
        (0.22, 0.235, 0.03),
        (0.52, 0.16, 0.09),
        (0.69, 0.098, 0.115),
        (0.86, 0.075, 0.16),
        (1, 0.016, 0.23),
    ]:
        for i in range(n):
            u = i * tau / n
            gilt.v.append(xyz(q, x + 0.65 * r * h * cos(u), d + h * (t - r * sin(u)), z + a * h))
    for j in range(5):
        for i in range(n):
            a = k + j * n + i
            b = k + j * n + (i + 1) % n
            gilt.face(a, b, b + n, a + n)
    gilt.face(*range(k + 5 * n, k + 6 * n))
    gilt.tube(xyz(q, x, d + 0.08 * h, z + 0.63 * h), xyz(q, x, d - 0.11 * h, z + 0.83 * h), h * 0.05, 5)


def badge(q, x, d, z, r):
    # 浮雕的圆形金属钉帽。
    for j in range(8):
        a, b = tau * j / 8, tau * (j + 1) / 8
        panel(
            gilt,
            xyz(q, x + r * cos(a), d, z + r * sin(a)),
            xyz(q, x + r * cos(b), d, z + r * sin(b)),
            xyz(q, x, d + 0.11, z),
        )


def gable(q, level, spec):
    x, w, peak, inset = spec
    _, edge = axis(EAVES[level - 1][:2], q)
    d = edge - inset
    z = EAVES[level - 1][2] - 0.59 + (1.44 if level == 5 else 0.15)
    back = 0 if level == 5 else axis(WALLS[level], q)[1] - 0.23

    def pos(t, r=0, v=0):
        y = peak - (peak - z) * (1.36 * abs(t) - 0.36 * t * t)
        return xyz(q, x + t * w, d + r, y + v)

    count = 18
    for j in range(-count, count):
        l, r = j / count, (j + 1) / count
        panel(plaster, xyz(q, x + l * w, d, z - 0.18), xyz(q, x + r * w, d, z - 0.18), pos(r), pos(l))
        panel(tile, pos(l, 0.27), pos(r, 0.27), pos(r, back - d), pos(l, back - d))
        rim.tube(pos(l, 0.27, 0.036), pos(l, back - d, 0.036), 0.06, 4, False)
        for p, low, high in [(wood, -0.36, -0.1), (rim, -0.1, 0), (gilt, -0.41, -0.36)]:
            panel(p, pos(l, 0.27, low), pos(r, 0.27, low), pos(r, 0.27, high), pos(l, 0.27, high))
        if j % 4 == 0 and abs(j) < count - 3 and w > 8:
            badge(q, x + l * w, d + 0.16, pos(l).z - 1.09, 0.218)
        if abs(j) < count - 2:
            h = pos(l).z - z - 0.85
            if h > 0.1:
                box(grille, q, x + l * w, d + 0.025, z, 0.078, 0.11, h)
    box(wood, q, x, d + 0.06, z - 0.23, 2 * w, 0.37, 0.58)
    for j in [-1, 0, 1]:
        rect(gilt, q, x + j * w * 0.63, d + 0.26, z - 0.06, 0.65, 0.22)
    for j in range(-int(w / 4), int(w / 4) + 1):
        window(q, x + j * 1.06, d + 0.09, z + 0.71, 0.83, min(1.36, (peak - z) * 0.23))
    # 脊瓦有独立厚度，顶部屋脊贯通南北。
    if level != 5:
        box(wood, q, x, (d + back) / 2, peak - 0.27, 0.63, d - back, 0.29)
    if w > 8:
        badge(q, x, d + 0.14, peak - 1.59, 0.52)
        for s in SIGNS:
            for i in range(5):
                badge(q, x + s * (0.48 + i * 0.31), d + 0.1, peak - 1.38 - 0.24 * i, 0.21)
    crest(q, x, d + 0.13, peak, HEIGHT - RIDGE if level == 5 else min(1.86, w * 0.157))


base()
for level in range(1, 6):
    walls(level, PLINTH if level == 1 else EAVES[level - 2][2] - 0.32)
    for q in range(4):
        roof(q, level)
        for spec in GABLES.get((level, q % 2), []):
            gable(q, level, spec)
box(wood, 0, 0, 0, 51.34, 0.72, 12.42, RIDGE - 51.34)
for p, name, color in [
    (plaster, "白漆喰", (0.91, 0.885, 0.82)),
    (wood, "黑漆与檐底", (0.019, 0.016, 0.021)),
    (tile, "绿瓦", (0.082, 0.246, 0.191)),
    (rim, "瓦垄", (0.17, 0.39, 0.31)),
    (gilt, "金鯱与金具", (0.89, 0.48, 0.085)),
    (grille, "格子与栏杆", (0.42, 0.41, 0.37)),
    (stone, "石垣", (0.215, 0.194, 0.177)),
    (block, "角石与台阶", (0.323, 0.30, 0.27)),
    (glass, "升降梯", (0.109, 0.205, 0.257)),
]:
    p.build(name, material(name, color))
export_model("osaka-castle", "大阪城天守阁", HEIGHT)
