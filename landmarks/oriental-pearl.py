"""东方明珠广播电视塔 · Tamatamatori · CC BY 4.0。"""

from itertools import groupby, pairwise
from math import cos, pi, radians, sin, sqrt, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, angles, export_model, material, point

UP = Vector((0, 0, 1))
# 地图 34 个分部的三柱和斜撑分层拟合，详见 check-oriental-pearl.py。
COLUMN = 9.25
FOOT = 56.99
SLOPE = 0.5827


def rod(part, a, b, r, n=5):
    part.tube(a, b, r, n, False)


def sphere(part, r, z, n=32, steps=14, xy=None):
    profile = [
        (r * cos(a), z + r * sin(a)) for a in (pi * (k / steps - 0.5) * 0.97 for k in range(steps + 1))
    ]
    start = len(part.v)
    part.shell(profile, n)
    if xy is not None:
        for i in range(start, len(part.v)):
            part.v[i] += xy


def apron(concrete, glass, metal):
    podium, canopy, rafters = Part(), Part(), Part()
    podium.shell([(32, 0), (32, 3.8), (30, 5), (23, 5), (22.5, 6.3)], 56)
    podium.hoop(33, 1.1, 1.5, 1.6, 56)
    # 入口扇形雨篷的方位只按东南侧实拍近似。
    start, end = radians(-94), radians(-21)
    for i in range(25):
        a = start + (end - start) * i / 24
        for r in (32, 52):
            canopy.v.append(point(r, a, 9.2 - (r - 32) * 0.10))
        if i:
            j = (i - 1) * 2
            canopy.face(j, j + 1, j + 3, j + 2)
            rod(rafters, canopy.v[j + 1], canopy.v[j + 3], 0.24)
        rod(rafters, canopy.v[-2], canopy.v[-1], 0.12)
        if i % 4 == 0:
            rod(rafters, point(48, a, 0), point(48, a, 7.8), 0.32, 8)
    podium.build("01 · 塔座与平台", concrete)
    canopy.build("02 · 入口雨篷", glass)
    rafters.build("03 · 雨篷支架", metal)


def frame(concrete, metal, glass, ruby):
    columns, braces, joints, lifts, links, rails, rooms = (Part() for _ in range(7))
    for a in angles(3):
        columns.tube(point(COLUMN, a, 0), point(COLUMN, a, 287), 4.5, 28)
        b = a + pi / 3
        foot = point(FOOT, b, 0)
        # 斜筒与地面相交时按水平面截断，维持塔脚为零点。
        start = len(braces.v)
        braces.tube(foot, point(FOOT - 93 * SLOPE, b, 93), 3.5, 24)
        for v in braces.v[start : start + 24]:
            v += point(v.z * SLOPE, b, -v.z)
        c = point(FOOT - 37 * SLOPE, b, 37)
        sphere(joints, 5.45, 37, 24, 12, point(FOOT - 37 * SLOPE, b, 0))
        rod(braces, c, point(11, b, 12), 1.63, 14)
        for z in [9, 36, 64]:
            rod(links, point(COLUMN, a, z), point(COLUMN, a + tau / 3, z), 2.35, 6)
    lifts.shell([(4.56, 0), (4.56, 78)], 24)
    for a in angles(10):
        rod(rails, point(4.65, a, 6), point(4.65, a, 76), 0.15)
    for z in range(8, 74, 4):
        lifts.hoop(4.83, z, 0.21, 0.25, 24)

    # 七组三角连梁，五个小球悬接在中间五组下方。
    for i in range(7):
        z = 121.9 + 22.45 * i
        if 0 < i < 6:
            sphere(rooms, 5.8, z - 6.1, 24, 12)
        for a in angles(3):
            b = a + pi / 3
            side = point(1, b + pi / 2, 0)
            centre = point(5.7, b, z)
            for h, r in ((-2.6, 0.42), (2.6, 0.42)):
                rod(rails, centre + UP * h - 6 * side, centre + UP * h + 6 * side, r, 6)
            for part, height, radius in ((links, 3.05, 3.05), (rooms, 1.05, 3.28)):
                # 横梁采用棱柱形截面，中间窗带前移少许。
                j = len(part.v)
                for u in (-8.0, 8.0):
                    for d, h in [(-radius, -height), (radius, -height), (radius, height), (-radius, height)]:
                        part.v.append(centre + u * side + point(d, b, h))
                for k in range(4):
                    t = (k + 1) % 4
                    part.face(j + k, j + k + 4, j + t + 4, j + t)
            for u in (-5, 0, 5):
                mid = centre + u * side + point(3.35, b, 0)
                rod(rails, mid - 2.9 * UP, mid + 2.9 * UP, 0.17)
    columns.build("04 · 三根主筒", concrete)
    braces.build("05 · 斜筒及内斜撑", concrete)
    joints.build("06 · 三枚支承球", metal)
    lifts.build("07 · 中央电梯井", glass)
    links.build("08 · 七组连梁及基部支架", concrete)
    rails.build("09 · 连梁栏杆与框架", metal)
    rooms.build("10 · 空中旅馆小球及窗带", ruby)


def globe(name, z, r, breaks, red, concrete, ruby, metal, n):
    skin, windows, frame = Part(), Part(), Part()

    def radius(h):
        return sqrt(max(0, r * r - h * h))

    def surface(a, h):
        return point(radius(h) + 0.08, a, z + h)

    # 同材质的相邻纬带用连续曲面，避免每道分格都在球内生成两张封口面。
    for glazed, bands in groupby(pairwise(breaks), lambda pair: red(*pair)):
        levels = []
        for a, b in bands:
            levels.extend((a, (a + b) / 2))
        levels.append(b)
        (windows if glazed else skin).shell([(radius(t), z + t) for t in levels], n)
    for a, b in pairwise(breaks):
        if not red(a, b):
            continue
        for i, t in enumerate(angles(n)):
            # 交替斜向拼接，按纬度加水平边框。
            u = t + tau / n
            rod(frame, surface(t, a), surface(u, a), 0.087, 4)
            rod(frame, surface(t, a if i % 2 else b), surface(u, b if i % 2 else a), 0.102, 4)
    if z == 93:
        for h in (-12.8, 13.1):
            for a in angles(36):
                p = surface(a, h)
                rod(windows, p - point(0.25, a, 0), p + point(0.10, a, 0), 0.55, 6)
        frame.hoop(25.13, 93, 0.65, 0.3, n)
    elif z == 272.5:
        frame.shell([(18.6, 258.25), (20.6, 258.5), (20.6, 259), (19.4, 259.4)], n)
        for a in angles(48):
            rod(frame, point(20.4, a, 259), point(20.4, a, 262.8), 0.09)
        windows.shell([(19.4, 259.1), (20.4, 262.5), (21.2, 264.3)], n)
        frame.hoop(21.25, 264, 0.74, 0.36, n)
    else:
        frame.hoop(8.17, 342, 0.37, 0.32, n)
    label = {93: "下球", 272.5: "上球", 342: "太空舱"}[z]
    skin.build(f"{name} · {label}壳体", concrete)
    windows.build(f"{int(name) + 1} · {label}玻璃分区", ruby)
    frame.build(f"{int(name) + 2} · {label}斜网与平台", metal)


def upper(concrete, metal, glass):
    shaft, web, rings, panels, cap = (Part() for _ in range(5))
    shaft.shell([(5.9, 293), (4.7, 307), (4.15, 308), (3.55, 334), (3.55, 350)], 36)
    for z in (307, 334.5, 349.5):
        rings.hoop(5.36, z, 0.68, 1.5, 32)
        for a in angles(24):
            rod(web, point(5.13, a, z), point(6.48, a, z + 1.92), 0.062, 4)
    for i in range(9):
        z = 307.5 + i * 3
        rings.hoop(4.89, z, 0.28, 0.46, 24)
        for a in angles(12):
            rod(web, point(4.65, a, z), point(4.65, a, z + 3), 0.10)
            rod(web, point(4.65, a, z), point(4.65, a + pi / 6, z + 3), 0.091)
        if i % 2 == 0:
            for a in angles(6):
                panels.tube(point(4.03, a, z + 1.48), point(4.66, a, z + 1.48), 1.17, 10)
    # 方形钢桁架中留出透空的节间。面板、检修台和上部细桅分开。
    for z0, z1, r, m, steps in [(349.8, 377.5, 3.25, 0.24, 8), (377.5, 408.6, 1.25, 0.126, 9)]:
        for a in angles(4):
            a += pi / 4
            rod(web, point(r, a, z0), point(r, a, z1), m, 7)
            for j in range(steps):
                z = z0 + j * (z1 - z0) / steps
                zz = z + (z1 - z0) / steps
                b = a + pi / 2
                p, q = point(r, a, z), point(r, b, z)
                rod(web, p, q, m * 0.72)
                rod(web, p, point(r, b, zz), m * 0.6)
                rod(web, q, point(r, a, zz), m * 0.6)
        for a in angles(4):
            rod(panels, point(r * 0.94, a, z1 - 1.2), point(r * 0.94, a, z1 + 0.2), m * 1.65)
    rings.shell([(3.25, 376.5), (4.95, 377.2), (4.95, 378.1), (2.1, 378.1)], 4)
    rings.shell([(1.15, 407.4), (2.85, 408.4), (2.85, 409.25), (1.5, 409.5)], 24)
    for a in angles(12):
        rod(web, point(2.7, a, 409.1), point(2.7, a, 410.4), 0.095)
    rings.hoop(2.8, 410.4, 0.17, 0.18, 24)
    for a, b, r in [(409, 429, 1.23), (429, 448, 1.05), (448, 465, 0.85)]:
        cap.shell([(r, a), (r, b)], 16)
        for h in (a + 0.36, (a + b) / 2, b - 0.36):
            rings.hoop(r + 0.13, h, 0.29, 0.18, 16)
        for t in angles(6):
            rod(panels, point(r, t, a), point(r, t, b), 0.09, 4)
    cap.shell([(0.72, 464.95), (0.75, 465.5), (0.17, 466), (0.116, HEIGHT)], 12)
    shaft.build("20 · 上部单筒", concrete)
    web.build("21 · 馈线筒外架及透空天线桁架", metal)
    rings.build("22 · 检修平台和环梁", metal)
    panels.build("23 · 通信面板及定向天线", glass)
    cap.build("24 · 分段天线和针尖", concrete)


HEIGHT = 468
if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    concrete = material("浅色混凝土", (0.738, 0.72, 0.677))
    metal = material("铝银", (0.467, 0.494, 0.55))
    red = material("玫红色幕墙", (0.54, 0.047, 0.132))
    glass = material("深色玻璃", (0.114, 0.134, 0.178))
    apron(concrete, glass, metal)
    frame(concrete, metal, glass, red)
    globe(
        "11",
        93,
        25,
        [-24.94, -22, -18, -14, -8, -4, 0, 4, 8, 14, 18, 22, 24.94],
        lambda a, b: -8 <= a and b <= 8,
        concrete,
        red,
        metal,
        48,
    )
    globe(
        "14",
        272.5,
        22.5,
        [-22.43, -19, -14, -9, -4, 1, 6, 11, 15, 19, 21, 22.43],
        lambda a, b: -9 <= a and b <= 15,
        concrete,
        red,
        metal,
        48,
    )
    globe(
        "17",
        342,
        8,
        [-7.94, -6, -4, -2, 0, 2, 4, 6, 7.94],
        lambda a, b: -4 <= a and b <= 4,
        concrete,
        red,
        metal,
        32,
    )
    upper(concrete, metal, glass)
    export_model("oriental-pearl", "Oriental Pearl Tower", HEIGHT)
