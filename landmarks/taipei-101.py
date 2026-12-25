"""台北 101 · Tamatamatori · CC BY 4.0。主塔独立建模，保留地图中的商场。"""

from itertools import pairwise
from math import cos, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material
from taipei_profile import (
    COIN_D,
    COIN_Z,
    COLLAR,
    HEIGHT,
    LIP,
    MODULE,
    RIM,
    RUYI_D,
    RUYI_Z,
    START,
    STEP,
    WAIST,
)

SIGNS = (-1, 1)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
glass, shade, aluminum, trim, bronze = [Part() for _ in range(5)]


# 远景和手机上细窗框会混叠。独立分组，网页配方跳过，工程保留。
fine = Part()


def xyz(q, u, d, z):
    # 正面横轴向右，进深轴向外。依次转向南、东、北、西。
    return Vector(((u, -d), (d, u), (-u, d), (-d, -u))[q] + (z,))


def panel(p, *corners):
    k = len(p.v)
    p.v.extend(corners)
    p.face(*range(k, k + len(corners)))


def box(p, q, x, d, z, w, t, h):
    rings = [
        [xyz(q, x + i * w / 2, d + j * t / 2, k) for i, j in [(-1, 1), (1, 1), (1, -1), (-1, -1)]]
        for k in [z, z + h]
    ]
    panel(p, *reversed(rings[0]))
    panel(p, *rings[1])
    for i in range(4):
        panel(p, rings[0][i - 1], rings[0][i], rings[1][i], rings[1][i - 1])


def ring(width, z, step):
    # 一角两级内凹。四面同形，正面起点在西南角内侧。
    if not step:
        return [xyz(q, -width, width, z) for q in range(4)]
    f = width - step
    t = width - step * 0.45
    return [xyz(q, x, d, z) for q in range(4) for x, d in [(-f, width), (f, width), (f, t), (t, t), (t, f)]]


def course(part, lo, hi, a, b, step=STEP, *, bottom=False, top=False):
    lower = ring(a, lo, step)
    upper = ring(b, hi, step)
    for j in range(len(lower)):
        p = shade if step and part == glass and j % 5 != 1 else part
        panel(p, lower[j - 1], lower[j], upper[j], upper[j - 1])
    if bottom:
        panel(part, *reversed(lower))
    if top:
        panel(part, *upper)


def face_disk(part, q, x, d, z, r, n=24):
    panel(part, *(xyz(q, x + r * cos(i * tau / n), d, z + r * sin(i * tau / n)) for i in range(n)))


def coin(q):
    # 四面有独立厚度的圆形钱纹，方孔处保留玻璃格栅。
    radius = 7.12
    aluminum.tube(xyz(q, 0, 22, COIN_Z), xyz(q, 0, COIN_D, COIN_Z), radius, 48)
    face_disk(glass, q, 0, COIN_D + 0.03, COIN_Z, 6.56, 48)
    for j in range(-6, 7):
        a = 0.96 * j
        span = 2 * (6.46**2 - a * a) ** 0.5
        box(trim, q, a, COIN_D + 0.065, COIN_Z - span / 2, 0.095, 0.12, span)
        box(trim, q, 0, COIN_D + 0.065, COIN_Z + a, span, 0.12, 0.095)
    box(shade, q, 0, COIN_D + 0.12, COIN_Z - 1.42, 2.84, 0.15, 2.84)
    for j in SIGNS:
        box(bronze, q, 1.5 * j, COIN_D + 0.22, COIN_Z - 1.55, 0.18, 0.2, 3.1)
        box(bronze, q, 0, COIN_D + 0.22, COIN_Z + j * 1.5 - 0.09, 2.95, 0.2, 0.18)


def ruyi(q, z, d, scale=1):
    # 如意云头与下垂的柄，在纯色预览中也有独立轮廓。
    box(aluminum, q, 0, d - 0.15, z - 4.1 * scale, 0.47 * scale, 0.53, 4 * scale)
    for x, h, r in [(-1, -0.12, 0.68), (1, -0.12, 0.68), (0, 0.1, 1.01), (0, -4, 0.55)]:
        aluminum.tube(
            xyz(q, x * scale, d - 0.88, z + h * scale), xyz(q, x * scale, d, z + h * scale), r * scale, 10
        )
        face_disk(bronze, q, x * scale, d + 0.025, z + h * scale, r * 0.58 * scale, 10)
    for s in SIGNS:
        box(trim, q, 2.42 * s, d - 0.72, z - 0.93 * scale, 1.63, 0.38, 1.54 * scale)


def facade(lo, hi, a, b, floors):
    # 隔层色带和凸起横梃顺着楼身倾角走，四角依次退台。
    def size(t):
        return a + (b - a) * (t - lo) / (hi - lo)

    course(glass, lo, hi, a, b, bottom=True, top=True)
    for j in range(floors):
        z = lo + (hi - lo) * j / floors
        course(fine, z, z + 1.0, size(z) + 0.035, size(z + 1) + 0.035)
        course(fine, z + 0.91, z + 1.08, size(z + 0.91) + 0.105, size(z + 1.08) + 0.105)
    for q in range(4):
        for i in range(-10, 11):
            # 棱柱形竖梃，只有可见的两个斜面。
            x = i / 10
            u = x * (a - STEP - 0.12)
            v = x * (b - STEP - 0.12)
            for s in SIGNS:
                points = [
                    xyz(q, u, a + 0.17, lo),
                    xyz(q, u + s * 0.071, a, lo),
                    xyz(q, v + s * 0.071, b, hi),
                    xyz(q, v, b + 0.17, hi),
                ]
                panel(fine, *(points if s > 0 else points[::-1]))
        for s in SIGNS:
            trim.tube(xyz(q, s * (a - STEP), a, lo), xyz(q, s * (b - STEP), b, hi), 0.19, 5)


def base():
    course(shade, -1.5, 0.04, 33.33, 33.33, bottom=True)
    facade(0, START + 0.05, 33.33, WAIST, 26)
    for h in (32, 72):
        d = WAIST + ((START - h) / START) * (33.33 - WAIST)
        course(shade, h, h + 6, d + 0.18, d - 0.32)
    for q in range(4):
        for j in range(1, 24):
            z = START - 4.57 * j - 5
            d = WAIST + ((START - z) / START) * (33.33 - WAIST)
            box(aluminum, q, 0, d + 0.17, z, 15, 0.64, 0.33)
        box(trim, q, 0, WAIST, COIN_Z - 3.6, 2 * (WAIST - STEP), 2, 7.2)
        coin(q)


def module(j):
    z = RIM - j * MODULE
    facade(z - MODULE + 0.025, z, WAIST, LIP, 8)
    course(trim, z - 0.46, z + 0.05, LIP + 0.12, LIP + 0.21, bottom=True, top=True)
    for q in range(4):
        ruyi(q, RUYI_Z - j * MODULE, RUYI_D)
        # 分段弧形收边，中心压低，角部上翘。
        for s in SIGNS:
            arc = [xyz(q, s * (2 + i * 3.2), LIP + 0.2, z - 0.85 * (1 - i / 6) ** 2) for i in range(7)]
            for left, right in pairwise(arc):
                aluminum.tube(left, right, 0.17, 5, False)
            box(aluminum, q, s * (LIP - STEP + 0.52), LIP - 0.3, z - 2.95, 1.17, 1.01, 2.82)
            box(trim, q, s * (LIP - STEP + 1.25), LIP - 1.37, z - 4, 0.58, 1.64, 4)


def lantern():
    # 观景台、收腰的设备层和最上方三圈外挑檐口。
    shade.shell([(20.7, 389.8), (20.7, 391.2), (24.55, 392.1), (24.55, 393.1)], 48)
    aluminum.hoop(24.68, 393.08, 0.31, 0.42)
    course(glass, 393.1, 400.15, 13.55, 14.45, 1.24, top=True)
    course(trim, 399.9, 400.6, 14.88, 14.88, 1.24, top=True, bottom=True)
    course(shade, 400.55, 410, 11.38, 7.82, 1.34)
    course(glass, 410, 435, 7.82, 10.72, 1.34, top=True)
    for q in range(4):
        for j in range(-6, 7):
            fine.tube(xyz(q, j * 1.05, 7.84, 410), xyz(q, j * 1.5, 10.74, 435), 0.062, 4, False)
            fine.tube(xyz(q, j * 1.92, 13.56, 393.1), xyz(q, j * 2.1, 14.46, 400), 0.069, 4, False)
            for k in range(3):
                w = 9.31 + k * 0.33
                z = 435 + k * 4.15
                fine.tube(xyz(q, j * 1.3, w + 0.02, z), xyz(q, j * 1.31, w + 0.43, z + 4.15), 0.063, 4, False)
        for s in SIGNS:
            aluminum.tube(xyz(q, s * 9.62, 12.65, 400.2), xyz(q, s * 6.1, 8, 411), 0.46, 6)
            for u in (7, 12):
                trim.tube(xyz(q, s * u, 11.71, 400.5), xyz(q, s * u, 11.71, 408.3), 0.17, 5)
            for h in (401, 404.4, 407.8):
                trim.tube(xyz(q, s * 7, 11.71, h), xyz(q, s * 12, 11.71, h), 0.2, 5)
        ruyi(q, 433.25, 11.34, 0.72)
    for j in range(10):
        z = 410 + 2.6 * j
        w = 7.82 + 0.116 * (z - 410)
        course(aluminum, z, z + 0.24, w + 0.35, w + 0.35, 1.34, top=True, bottom=True)
    for j in range(3):
        z = 435 + j * 4.15
        w = 9.31 + j * 0.33
        course(glass, z, z + 4.15, w, w + 0.41, 1.1, top=True, bottom=True)
        course(trim, z + 3.35, z + 4.16, w + 0.5, w + 1.16, 1.1, top=True, bottom=True)
    course(shade, 447.45, 458.57, 5.51, 4.85, 0.64, top=True)
    for i in range(8):
        z = 448.24 + i * 1.37
        w = 5.64 - i * 0.085
        course(aluminum, z, z + 0.3, w, w, 0.65, top=True, bottom=True)


def spire():
    shade.shell([(4.61, 458.2), (5.2, 459.7), (7.1, 462.5), (7.1, COLLAR)], 32)
    for j in range(5):
        aluminum.hoop(5.37 + 0.5 * j, 459.92 + j * 0.91, 0.33, 0.51, 32)
    aluminum.shell(
        [(2.42, COLLAR), (1.61, 488.28), (1.64, 504.35), (1.28, 506.3), (0.58, 507.6), (0.19, HEIGHT)], 16
    )
    for j in range(10):
        z = 488.4 + j * 1.83
        shade.hoop(2.02 - 0.028 * j, z, 0.49, 0.64, 20)
    for i in range(8):
        t = tau * i / 8
        trim.tube((2.42 * cos(t), 2.42 * sin(t), COLLAR), (1.63 * cos(t), 1.63 * sin(t), 488.27), 0.065, 4)


base()
for i in range(8):
    module(i)
lantern()
spire()
for p, name, color in [
    (glass, "蓝绿色幕墙", (0.041, 0.227, 0.251)),
    (shade, "层间带与转角", (0.026, 0.102, 0.142)),
    (fine, "细窗框与层间带", (0.084, 0.166, 0.19)),
    (trim, "铝合金分格", (0.169, 0.337, 0.37)),
    (aluminum, "如意与塔尖", (0.69, 0.72, 0.7)),
    (bronze, "古钱与纹饰", (0.57, 0.353, 0.154)),
]:
    p.build(name, material(name, color))
export_model("taipei-101", "台北 101", HEIGHT)
