"""爪木埼灯台：各层标高取自航空激光点云，粗细取自两张实拍。原点在塔轴与院内地面的交点。"""

from math import radians

from landmark_blender import Part, export_model, material, outward, point
from mathutils import Vector

# 入口与入口上方的窗朝西北，另三扇窗在背面；方位角自北向东
DOOR = 312
BACK = DOOR - 180
# 院墙的四角，由两张近照联合解出，与正射影像相符：北、东、南、西
CORNERS = [(-1.22, 4.68), (4.40, 0.48), (0.20, -5.14), (-5.42, -0.95)]
# 西北面留出入口，两侧的门柱
GATE = [(-4.06, 0.87), (-2.58, 2.86)]
YARD_Z = 0.12
SUNK = -0.8

TOWER_FOOT, TOWER_TOP = (1.76, 1.80), (1.36, 12.46)


def radius_at(z):
    (r0, z0), (r1, z1) = TOWER_FOOT, TOWER_TOP
    return r0 + (r1 - r0) * (z - z0) / (z1 - z0)


white = material("白色瓷砖", (0.78, 0.78, 0.76))
concrete = material("旧混凝土", (0.34, 0.31, 0.25))
steel = material("深色钢管", (0.12, 0.10, 0.09))
glass = material("灯室玻璃", (0.10, 0.13, 0.14))
dark = material("窗洞", (0.05, 0.05, 0.05))
grey = material("灰色铁门", (0.42, 0.43, 0.42))
lens = material("透镜", (0.70, 0.72, 0.68))

plinth = Part()
plinth.shell([(2.22, SUNK), (2.22, 1.80)], 48)
plinth.block((sum(x for x, _ in CORNERS) / 4, sum(y for _, y in CORNERS) / 4), (0.82, 0.57), 7.0, 7.0, SUNK, YARD_Z)
plinth.build("01 · 混凝土基座与院内地面", concrete)

tower = Part()
tower.shell(
    [TOWER_FOOT, TOWER_TOP, (1.62, 12.46), (1.70, 12.52), (1.72, 12.66), (1.98, 12.67), (2.12, 12.76), (2.12, 13.0), (1.31, 13.0), (1.31, 14.24), (1.36, 14.28), (1.36, 14.42), (1.30, 14.50), (1.00, 14.50), (0.0, 14.50)],
    64,
)
tower.build("02 · 塔身、平台与灯笼座", white)

portal = Part()
out = outward(DOOR)
portal.block(out * 1.55, out, 1.42, 1.7, SUNK, 3.12)
portal.block(out * 1.60, out, 1.9, 1.75, 3.12, 3.27)
for step in range(4):
    portal.block(out * (2.6 + 0.28 * step), out, 1.5, 0.3, SUNK, 0.95 - 0.24 * step)
portal.build("03 · 门廊与台阶", white)
door = Part()
door.block(out * 2.41, out, 0.8, 0.04, 1.05, 2.90)
door.build("04 · 铁门", grey)

windows = Part()
for bearing, z in ((DOOR, 11.24), (BACK, 11.28), (BACK, 8.40), (BACK, 5.58)):
    toward = outward(bearing)
    windows.block(toward * (radius_at(z) - 0.10), toward, 0.42, 0.26, z, z + 0.72)
windows.build("05 · 窗洞", dark)

lantern = Part()
lantern.shell([(0.93, 14.50), (0.93, 15.70)], 32)
lantern.build("06 · 灯室玻璃", glass)
frames = Part()
for i in range(16):
    # 斜格的窗棂，相邻两根向相反的方向倾斜
    a, b = radians(22.5 * i), radians(22.5 * (i + 1))
    low, high = (14.50, 15.70) if i % 2 else (15.70, 14.50)
    frames.tube(point(0.95, a, low), point(0.95, b, high), 0.025, 6)
frames.build("07 · 斜格窗棂", white)
light = Part()
light.shell([(0.40, 14.60), (0.40, 15.60)], 24)
light.build("08 · 透镜", lens)

dome = Part()
dome.shell(
    [(1.10, 15.68), (1.10, 15.76), (0.97, 15.80), (0.92, 16.02), (0.80, 16.26), (0.62, 16.46), (0.42, 16.60), (0.40, 16.76), (0.28, 16.84), (0.16, 16.92), (0.22, 17.02), (0.20, 17.16), (0.10, 17.28), (0.0, 17.28)],
    40,
)
dome.build("09 · 圆顶", white)
vane = Part()
vane.tube((0, 0, 17.2), (0, 0, 17.88), 0.025, 6)
for bearing in (0, 90):
    arm = outward(bearing) * 0.22
    vane.tube((-arm.x, -arm.y, 17.55), (arm.x, arm.y, 17.55), 0.015, 6)
vane.block((0.1, 0), (0, 1), 0.24, 0.02, 17.58, 17.72)
vane.build("10 · 风向标", steel)

rail = Part()
posts = 20
for i in range(posts):
    a = radians(360 / posts * i)
    rail.tube(point(1.94, a, 13.0), point(1.94, a, 14.0), 0.02, 6)
for z in (13.3, 13.65, 14.0):
    for i in range(48):
        rail.tube(point(1.94, radians(7.5 * i), z), point(1.94, radians(7.5 * (i + 1)), z), 0.02, 5, cap=False)
rail.build("11 · 平台栏杆", steel)

fence, bars = Part(), Part()
north, east, south, west = (Vector((*corner, 0)) for corner in CORNERS)
gate_west, gate_north = (Vector((*corner, 0)) for corner in GATE)
for start, end, bays in ((north, east, 3), (east, south, 3), (south, west, 3), (west, gate_west, 1), (gate_north, north, 1)):
    along = (end - start).normalized()
    fence.block((start + end) / 2, along, 0.26, (end - start).length, SUNK, 0.42)
    for i in range(bays + 1):
        # 转角处的柱由下一段画，免得两根重合
        if i < bays or end in (gate_west, north):
            fence.block(start.lerp(end, i / bays), along, 0.38, 0.38, SUNK, 1.14)
    for z in (0.58, 0.79, 1.00):
        bars.tube(start + Vector((0, 0, z)), end + Vector((0, 0, z)), 0.03, 6)
fence.build("12 · 院墙", white)
bars.build("13 · 院墙横杆", steel)

export_model("tsumekizaki-lighthouse", "爪木埼灯台", 17.88)
