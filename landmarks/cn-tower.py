"""加拿大国家电视塔 · Tamatamatori · CC BY 4.0。米制模型，以塔轴地面为原点。"""

from itertools import pairwise
from math import cos, pi, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material, point

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

concrete, lifts, trim, dome, glazing, rim, antenna, stripes, detail = [Part() for _ in range(9)]
# 标高、核心筒外接半径、翼端到中心距离、翼端半宽。
STATIONS = [
    (-2, 10.6, 29.3, 2.88),
    (0, 10.6, 29.3, 2.88),
    (28, 10.55, 26.1, 2.87),
    (70, 10.38, 22.4, 2.84),
    (135, 9.63, 16.67, 2.8),
    (205, 8.93, 12.4, 2.71),
    (268, 8.32, 9.48, 2.62),
    (320, 7.87, 8.25, 2.52),
    (337, 7.77, 8.04, 2.5),
]


def local(a, x, y, z):
    return Vector((x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), z))


def loft(part, rows):
    n = len(rows[0])
    start = len(part.v)
    for row in rows:
        part.v.extend(row)
    part.face(*reversed(range(start, start + n)))
    for k in range(start, len(part.v) - n, n):
        for i in range(n):
            a, b = k + i, k + (i + 1) % n
            part.face(a, b, b + n, a + n)
    part.face(*range(len(part.v) - n, len(part.v)))


def supports(a):
    # 三翼中的一翼朝局部正 X，翼间向外的凹槽包围玻璃电梯。
    fins, tracks = [], []
    b = a + pi / 3
    for z, r, x, w in STATIONS:
        fins.append(
            [local(a, u, v, z) for u, v in [(r * 0.805, -r * 0.45), (x, -w), (x, w), (r * 0.805, r * 0.45)]]
        )
        tracks.append(
            [local(b, u * r, v, z) for u, v in [(0.80, -2.2), (0.908, -2.2), (0.908, 2.2), (0.80, 2.2)]]
        )
    loft(concrete, fins)
    loft(lifts, tracks)
    for low, high in pairwise(tracks):
        for t in (0, 0.5, 1):
            trim.tube(low[1].lerp(low[2], t), high[1].lerp(high[2], t), 0.154, 5, False)
        n = round((high[0].z - low[0].z) / 2.3)
        for j in range(n):
            detail.tube(low[1].lerp(high[1], j / n), low[2].lerp(high[2], j / n), 0.066, 4, False)


def main_pod():
    # 圆角微波罩、下观景层、主观景层和旋转餐厅。
    rim.shell([(8.8, 327), (10, 329.4), (17.9, 330.3), (18.24, 339.5), (20.95, 342), (21.2, 343.6)], 64)
    dome.shell(
        [
            (17.25, 330.1),
            (18.8, 330.42),
            (20.22, 331.35),
            (20.87, 332.56),
            (21.07, 334.3),
            (20.83, 336.1),
            (20.1, 337.2),
            (18.89, 338.21),
            (17.9, 338.52),
        ],
        64,
    )
    glazing.shell([(20.91, 342.34), (21.52, 346.8), (22.16, 351.38), (22.18, 353.1)], 80)
    for z, r, h in [
        (342.86, 21.36, 1.25),
        (346.91, 21.97, 1.05),
        (351.23, 22.45, 1.71),
        (353.05, 22.67, 0.59),
    ]:
        rim.hoop(r, z, h, 0.93, 80)
    for j in range(80):
        a = j * tau / 80
        trim.tube(point(21.11, a, 342.93), point(22.29, a, 352.9), 0.087, 4, False)
        detail.tube(point(18.3, a, 338.16), point(21.18, a, 342.1), 0.10, 4, False)
    rim.shell(
        [(19.4, 353.1), (17.14, 355.62), (14.62, 360.06), (14.7, 361.8), (16.25, 362.1), (16.25, 366.36)], 64
    )
    glazing.shell([(15.65, 359.23), (15.65, 362.06)], 64)
    # 环绕步道的外缘和悬臂。
    for r in [20.45, 21.84]:
        trim.hoop(r, 355.95, 0.31, 0.36, 64)
    for j in range(40):
        a = tau * j / 40
        trim.tube(point(19.22, a, 353.05), point(21.7, a, 356.02), 0.123, 5, False)
        trim.tube(point(17.04, a, 355.94), point(21.77, a, 355.94), 0.139, 4, False)
    for j in range(24):
        a = tau * j / 24
        concrete.tube(point(8.11, a, 327.28), point(17.95, a, 330.77), 0.41, 6, False)
        detail.tube(point(16.16, a, 365), point(16.16, a, 367.52), 0.065, 4)
    detail.hoop(16.21, 367.5, 0.12, 0.13, 64)


def skypod():
    # 主舱以上为六角柱，包含设备架、上层观景台和锥形顶盖。
    loft(
        concrete,
        [[point(r, j * tau / 6 + pi / 6, z) for j in range(6)] for r, z in [(5.62, 366.36), (5.34, 440.1)]],
    )
    for j in range(3):
        a = tau * j / 3
        for h, r in [(371, 7.64), (386, 6.41)]:
            loft(
                rim,
                [
                    [local(a, x, y, z) for x, y in [(4.6, -1.73), (r, -1.73), (r, 1.73), (4.6, 1.73)]]
                    for z in (h, h + 5.63)
                ],
            )
            trim.tube(local(a, r - 0.15, 0, h + 4), local(a, r - 0.15, 0, h + 8.65), 0.13, 5)
    rim.shell([(5.35, 439.24), (6.03, 439.9), (7.22, 441.7), (7.5, 442.05)], 48)
    glazing.shell([(7.19, 441.89), (7.65, 444.54), (7.52, 446.35)], 48)
    rim.shell([(7.94, 445.72), (7.89, 446.94), (4.1, 451.77)], 48)
    for j in range(36):
        a = tau * j / 36
        trim.tube(point(7.25, a, 442), point(7.79, a, 446), 0.078, 4, False)
    rim.hoop(7.91, 444.62, 0.46, 0.54, 48)


def mast():
    antenna.shell(
        [
            (3.92, 451.76),
            (3.92, 488.64),
            (3.39, 490.2),
            (2.81, 491.32),
            (2.81, 504.12),
            (2.38, 506.1),
            (1.35, 506.52),
            (1.35, 524.68),
            (1.06, 526.68),
            (1.06, 544.4),
            (0.74, 545.38),
            (0.74, 552.67),
            (0.38, 552.67),
            (0.29, 553.3),
        ],
        32,
    )
    for z, r, h in [
        (490, 3.83, 1.66),
        (505, 2.93, 1.9),
        (525, 1.54, 2.45),
        (544, 1.25, 1.86),
        (549, 0.79, 6.42),
    ]:
        stripes.hoop(r, z, h, r * 0.55, 32)
    for z in range(455, 489, 4):
        detail.hoop(3.97, z, 0.094, 0.12, 32)


loft(concrete, [[point(r, pi / 6 + j * pi / 3, z) for j in range(6)] for z, r, _, _ in STATIONS])
for i in range(3):
    supports(i * tau / 3)
main_pod()
skypod()
mast()
concrete.build("Concrete Y", material("Concrete", (0.59, 0.529, 0.441)))
lifts.build("Lift bays", material("Lift glass", (0.048, 0.091, 0.145)))
trim.build("Radial supports", material("Steel", (0.45, 0.46, 0.49)))
dome.build("Radome", material("Radome", (0.83, 0.823, 0.76)))
glazing.build("Observation windows", material("Glass", (0.043, 0.088, 0.16)))
rim.build("Observation decks", material("Aluminium", (0.54, 0.56, 0.595)))
antenna.build("Transmitter", material("Panels", (0.87, 0.88, 0.9)))
stripes.build("Mast markings", material("Red", (0.64, 0.038, 0.029)))
detail.build("Secondary rails", material("Rails", (0.39, 0.404, 0.432)))
export_model("cn-tower", "加拿大国家电视塔", 553.3)
