"""东京晴空塔 · Tamatamatori · CC BY 4.0。"""

from itertools import pairwise
from math import pi, sqrt, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, angles, export_model, material, point

# 高度以塔脚为零点。第一根主弦沿本地 +X，真北定向由转换配方处理。
# 50 m 合龙、315 m 正二十四边形。中间节距按Komata Bridge 方向的可见横梁估读。
LEVELS = (
    50,
    64,
    78,
    92,
    106,
    118,
    130,
    141,
    152,
    163,
    174,
    184,
    194,
    204,
    214,
    224,
    234,
    244,
    254,
    263,
    271,
    279,
    287,
    294,
    301,
    308,
    315,
    320,
    325,
    330,
    335,
    338,
)
FOOT = 68 / sqrt(3)
UP = Vector((0, 0, 1))


def rod(part, a, b, r, n=5):
    part.tube(a, b, r, n, False)


def node(i, z):
    # 每边八个节间。由塔脚三角形的等分点向圆形对应的弦点过渡。
    corner, j = divmod(i % 24, 8)
    a = corner * tau / 3
    start = point(FOOT, a, z).lerp(point(FOOT, a + tau / 3, z), j / 8)
    crown = point(15.24, i * tau / 24, z)
    if z > 315:
        return point(15.24 + max(0, z - 325) * 0.285, i * tau / 24, z)
    return start.lerp(crown, z / 315)


def base(steel, shadow):
    legs, web, feet = Part(), Part(), Part()
    for c in (0, 8, 16):
        foot = node(c, 0)
        feet.tube(foot, foot + 2.6 * UP, 2.17, 16)

        # 三条腿分别以菱形四弦起步，向两侧展开，在 50 m 处连成外塔。
        def leg(k, d, index=c):
            z = (1.3, 13, 25, 37.5, 50)[k]
            if d == 0:
                return node(index, z)
            end = node(index + 4 * d, 50)
            return node(index + d, 1.3).lerp(end, (z - 1.3) / 48.7)

        for k in range(4):
            a, b = leg(k, 0), leg(k + 1, 0)
            rod(legs, a, b, 1.15, 10)
            for d in (-1, 1):
                l, r = leg(k, d), leg(k + 1, d)
                rod(legs, l, r, 0.87, 8)
                for m in range(1, 4):
                    rod(web, a.lerp(l, m / 4), b.lerp(r, m / 4), 0.34)
                for m in range(4):
                    f, g = (m, m + 1) if (k + m) % 2 else (m + 1, m)
                    rod(web, a.lerp(l, f / 4), b.lerp(r, g / 4), 0.38)
                if k:
                    rod(web, a, l, 0.32)
            rod(web, leg(k, -1), leg(k, 1), 0.29)
        feet.tube(leg(0, -1) - 1.3 * UP, leg(0, -1) + 1.2 * UP, 1.62, 10)
        feet.tube(leg(0, 1) - 1.3 * UP, leg(0, 1) + 1.2 * UP, 1.62, 10)
    legs.build("01 · 三组塔脚", steel)
    web.build("02 · 合龙腹杆", steel)
    feet.build("03 · 支座", shadow)


def body(steel, shadow, metal):
    columns, rings, braces, walk = Part(), Part(), Part(), Part()
    for i in range(24):
        for z, zz in pairwise(LEVELS):
            a, b = node(i, z), node(i, zz)
            c, d = node(i + 1, z), node(i + 1, zz)
            r = 0.99 - 0.46 * min(1, z / 250) if i % 8 == 0 else 0.71 - 0.22 * min(1, z / 250)
            rod(columns, a, b, r, 7)
            rod(rings, a, c, 0.265, 5)
            rod(braces, a if i % 2 else c, d if i % 2 else b, 0.31 if z < 214 else 0.24)
            if z in (50, 106, 152, 204, 254, 279, 315) and i % 2 == 0:
                rod(rings, a, point(9.6, tau * i / 24, z), 0.21)
            if z in (106, 204, 279):
                u = a + 1.08 * Vector((a.x, a.y, 0)).normalized()
                v = c + 1.08 * Vector((c.x, c.y, 0)).normalized()
                rod(walk, u, v, 0.19)
                rod(walk, a - 0.88 * UP, u, 0.135)
    columns.build("04 · 二十四根外弦", steel)
    rings.build("05 · 环梁与内撑", metal)
    braces.build("06 · 斜腹杆", steel)
    walk.build("07 · 检修走道", steel)
    core, lifts, frame = Part(), Part(), Part()
    core.shell([(4, 0), (4, 375)], 32)
    core.shell([(5.9, 375), (5.9, 450)], 24)
    for a in angles(6):
        lifts.tube(point(7.2, a, 0), point(7.2, a, 338), 2.23, 8)
    for i, a in enumerate(angles(12)):
        rod(frame, point(9.5, a, 0), point(9.5, a, 338), 0.21)
        for k in range(17):
            # 首道横撑的管壁也要在地面以上，导出以支座底面为零点。
            z = max(0.16, k * 19.85)
            rod(frame, point(9.5, a, z), point(9.5, a + pi / 6, z), 0.158)
            rod(frame, point(9.5, a, z), point(9.5, a + (-1) ** i * pi / 6, z + 19.85), 0.142)
    core.build("08 · 心柱及上段内筒", metal)
    lifts.build("09 · 设备及电梯井道", shadow)
    frame.build("10 · 内部支架", metal)


def deck(steel, glass, metal):
    windows, panels, mullions = Part(), Part(), Part()

    # 340、345、350 m 三层天望甲板，底部开始外扩，外侧为连续窗带。
    def radius(z):
        return 18.38 + (z - 338) * 0.36

    windows.shell([(radius(338), 338), (radius(366.25), 366.25)], 80)
    for z, zz in [(337.6, 340), (342.75, 345), (347.65, 350), (354.7, 366.3)]:
        panels.shell([(radius(z) + 0.18, z), (radius(zz) + 0.18, zz)], 80)
    for a in angles(120):
        rod(mullions, point(radius(338) + 0.14, a, 338), point(radius(366.25) + 0.14, a, 366.25), 0.125)
    panels.shell(
        [
            (28.8, 366.25),
            (27.65, 368.65),
            (27.65, 371.45),
            (28.5, 371.65),
            (28.5, 372.7),
            (26.6, 372.7),
            (26.6, 373.72),
            (28.7, 373.72),
            (28.7, 376.1),
            (15.45, 376.1),
            (15.45, 386.9),
        ],
        80,
    )
    windows.hoop(27.24, 373.22, 0.94, 0.8, 72)
    for a in angles(48):
        rod(mullions, point(15.53, a, 376), point(15.53, a, 386.85), 0.123)
        rod(mullions, point(24.5, a, 376), point(24.5, a, 377.36), 0.085)
    windows.build("11 · 天望甲板窗带", glass)
    panels.build("12 · 外倾裙板、屋面与机房", steel)
    mullions.build("13 · 甲板竖框及机房格栅", metal)


def upper(steel, glass, metal):
    shaft, beams, aerials = Part(), Part(), Part()
    # 上部塔体从十二边形过渡到圆形平台。
    for i, a in enumerate(angles(12)):
        for k, (z, zz) in enumerate(pairwise([386, 396, 406, 416, 426, 436, 445])):
            r = 12.56 - 0.017 * (z - 386)
            rr = 12.56 - 0.017 * (zz - 386) if zz < 445 else 13.6
            rod(shaft, point(r, a, z), point(rr, a, zz), 0.5, 7)
            rod(beams, point(r, a, z), point(r, a + pi / 6, z), 0.236)
            rod(shaft, point(r, a, z), point(rr, a + (-1) ** i * pi / 6, zz), 0.273)
        rod(beams, point(8.4, a, 386), point(8.4, a, 445), 0.24)
    for a in angles(6):
        for k in range(6):
            z = 401.6 + 4.86 * k
            rod(beams, point(11.1, a, z), point(16.2, a, z), 0.33)
            aerials.tube(point(14.9, a, z + 0.1), point(14.9, a, z + 2.2), 1.13, 8)
        for z in (391.5, 397.1):
            aerials.tube(point(11.3, a, z), point(13.53, a, z), 1.32, 10)
    shaft.build("14 · 中继段外弦", steel)
    beams.build("15 · 通信平台", metal)
    aerials.build("16 · 定向天线组", steel)
    roof, wall, spiral = Part(), Part(), Part()
    roof.shell([(13.45, 442.1), (14.7, 444.6), (14.7, 445.4), (16.22, 445.4), (16.65, 449.6)], 56)
    wall.shell([(16.57, 449.48), (17.86, 456.43)], 56)
    roof.shell(
        [(17.87, 456.32), (17.97, 457.4), (13.12, 459.77), (13.12, 465.85), (9.3, 465.85), (9.3, 480.6)], 56
    )
    for a in angles(56):
        rod(roof, point(16.62, a, 449.5), point(17.89, a, 456.4), 0.103)
    # 约 110 m 长的外廊，起止方位未实测。深色外管和两条窗边分件建模。
    for j in range(96):
        a, b = j * tau / 96, (j + 1) * tau / 96
        z, zz = 445.75 + j * 5.36 / 96, 445.75 + (j + 1) * 5.36 / 96
        rod(spiral, point(17.14, a, z), point(17.14, b, zz), 1.6, 8)
        for h in (-1.47, 1.47):
            rod(roof, point(17.66, a, z + h), point(17.66, b, zz + h), 0.22)
        if j % 2 == 0:
            rod(roof, point(18.69, a, z - 1.04), point(18.69, a, z + 1.04), 0.105)
    roof.build("17 · 天望回廊机房与窗框", steel)
    wall.build("18 · 空中观景层", glass)
    spiral.build("19 · 螺旋外廊", glass)
    lift = Part()
    for i, a in enumerate(angles(12)):
        for j in range(6):
            z = 465 + j * 5.25
            r = 10.33 - 0.145 * j
            rod(lift, point(r, a, z), point(r - 0.145, a, z + 5.25), 0.36, 6)
            rod(lift, point(r, a, z), point(r, a + pi / 6, z), 0.19)
            rod(lift, point(r, a, z), point(r - 0.145, a + pi / 6, z + 5.25), 0.21)
    lift.shell([(10.46, 495.7), (10.96, 496.5), (10.96, 497)], 48)
    lift.build("20 · 塔体顶部", steel)


def mast(steel, metal):
    truss, pods, rails, cap = Part(), Part(), Part(), Part()
    for a in angles(6):
        rod(truss, point(2.56, a, 496), point(2.56, a, 622), 0.475, 7)
        for j in range(30):
            z = 497 + j * 4.1
            rod(truss, point(2.56, a, z), point(2.56, a + pi / 3, z + 4.1), 0.16)
    # 下部两组通信外罩和上部四段发射天线。
    for lo, hi, r in [
        (509, 527.6, 4.34),
        (542, 560.1, 4.49),
        (578, 588.5, 3.49),
        (588.6, 599.2, 3.49),
        (599.3, 609.8, 3.49),
        (609.9, 620.1, 3.49),
    ]:
        pods.shell([(r, lo), (r, hi)], 36)
        for a in angles(24):
            rod(rails, point(r, a, lo), point(r, a, hi), 0.109)
        for j in range(1, 4):
            rails.hoop(r + 0.09, lo + j * (hi - lo) / 4, 0.134, 0.27, 24)
    for z, r in [
        (509, 5.25),
        (527.42, 5.32),
        (542, 5.63),
        (560, 5.42),
        (563.3, 4.38),
        (577.8, 4.59),
        (588.5, 4.55),
        (599.2, 4.55),
        (609.8, 4.55),
        (620.3, 5.9),
    ]:
        rails.shell([(r - 0.27, z - 0.58), (r, z - 0.28), (r, z + 0.42)], 32)
    cap.shell(
        [(5.88, 620.65), (5.88, 623.77), (5.32, 624.2), (5.32, 631.86), (7.11, 631.86), (7.11, 632.7)], 40
    )
    # 最高点用对称的屋面避雷构件表示，保持瞄准点在中心轴。
    for a in angles(12):
        rod(rails, point(5.55, a, 623.1), point(7.07, a, 632.52), 0.136)
        cap.tube(point(6.94, a, 632.6), point(6.94, a, 634), 0.076, 5)
    truss.build("21 · 六角形天线塔", steel)
    pods.build("22 · 发射天线", steel)
    rails.build("23 · 环形维护平台与面板分隔", metal)
    cap.build("24 · 制振机房及避雷构件", steel)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    steel = material("浅色钢构", (0.799, 0.855, 0.884))
    metal = material("金属", (0.37, 0.455, 0.529))
    glass = material("蓝灰窗带", (0.054, 0.139, 0.189))
    base(steel, metal)
    body(steel, glass, metal)
    deck(steel, glass, metal)
    upper(steel, glass, metal)
    mast(steel, metal)
    export_model("tokyo-skytree", "Tokyo Skytree", 634)
