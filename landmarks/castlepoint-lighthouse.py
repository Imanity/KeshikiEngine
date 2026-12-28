"""卡斯尔角灯塔：塔身照 1911 年的设计图，灯室以上与设计图不同，由照片求得。原点在塔轴与地面的交点。
方位是只看塔身求得的，彼此相差多少很准，整体却偏了 2.2°；由照片里的礁脊纠正，记在登记的 yawDegrees。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, blanked, bracket, facets, knob, ladder, lattice, loop, plate, upright

SUNK = -1.0
FOOT = 0.3048
# 铸铁塔身坐在混凝土基座上，图纸的高度从这里算起
BASE = 0.26
# 门廊的朝向，与两列窗的方位；每列自上而下装着玻璃的扇数，其余封死了
PORCH = 330.8
WINDOWS = {225.4: 3, 74.5: 2}
# 各扇窗的窗台与窗顶，英尺；最下一扇与上面的隔得远些
SASHES = ((43.5, 46.8), (31.45, 34.75), (19.5, 22.8), (6.63, 9.93))
# 灯室十二边，两排三角格，上下两圈结点在 NODE，中间一圈错开半格
LANTERN, NODE = 1.504, 4.6
LEVELS = (18.55, 19.645, 20.737)
# 朝陆地的一侧以白板遮住，取上下两圈与中间一圈的首末结点
BLANKED = LEVELS, 30, (NODE + 195, NODE + 315), (NODE + 210, NODE + 330)
# 回廊的铁架每 30° 一道
BRACKET = 8.8
LADDER, BEACON, PANEL, ROD = 61.8, 109.3, 340, 90
# 通风球上的风标随风转动，按 2012 年照片中的方向
LEE = 105

white = material("白漆", (0.78, 0.78, 0.76))
seam = material("板缝", (0.68, 0.68, 0.655))
trim = material("窗框的白漆", (0.62, 0.62, 0.59))
lining = material("内壁的白漆", (0.68, 0.68, 0.66))
red = material("塔脚的红漆", (0.52, 0.035, 0.03))
faded = material("基座褪色的红漆", (0.40, 0.13, 0.10))
glass = material("窗玻璃", (0.03, 0.035, 0.04))
steel = material("灯室的绿漆钢架", (0.045, 0.075, 0.062))
copper = material("生绿锈的铜皮", (0.105, 0.165, 0.135))
lens = material("透镜", (0.42, 0.50, 0.42))
bronze = material("透镜的铜框", (0.10, 0.085, 0.05))
cells = material("太阳能板", (0.018, 0.022, 0.045))
lamp = material("备用灯的灯罩", (0.60, 0.62, 0.62))
dark = material("灯室内的暗处", (0.03, 0.032, 0.03))


def up(feet):
    return BASE + feet * FOOT


def radius(feet):
    """塔身外缘：每 12 英尺约收 1 英尺，最上两层是直筒。"""
    return np.interp(feet, (0, 48), (2.762, 1.562))


walls = Part()
walls.shell([(2.70, SUNK), (2.70, up(1.10)), *((radius(f), up(f)) for f in (1.10, 48)), (1.562, up(50.2)), (1.60, up(50.25)), (1.60, up(50.45)), (1.562, up(50.5)), (1.562, up(59.6)), (1.0, up(59.6))], 72)
walls.build("塔身", white)

band = Part()
band.shell([(2.877, up(-0.3)), (2.877, up(0.15)), (2.84, up(0.45)), (2.80, up(0.75)), (2.775, up(1.05)), (2.72, up(1.12))], 72)
band.hoop(2.762, up(1.66), 0.075, 0.09, 72)
band.build("塔脚的红边", red)
skirt = Part()
skirt.shell([(3.42, SUNK), (3.42, 0.04), (2.95, BASE - 0.02), (2.7, BASE - 0.02)], 48)
skirt.build("混凝土基座", faded)

joints = Part()
for tier in range(1, 9):
    joints.hoop(radius(tier * 6) + 0.004, up(tier * 6), 0.022, 0.05, 72)
for i in range(12):
    for low, high in ((2, 48), (50.5, 54)):
        a = PORCH + 30 * i + 15
        side = outward(a - 90) * 0.008
        k = len(joints.v)
        for f, w in ((low, 1), (low, -1), (high, -1), (high, 1)):
            joints.v.append(bearing(a, radius(f) + 0.004, up(f)) - side * w)
        joints.face(k, k + 1, k + 2, k + 3)
joints.build("铸铁板的接缝", seam)

frames, panes, boards = Part(), Part(), Part()


def wall(z):
    return radius((z - BASE) / FOOT)


for front, glazed in WINDOWS.items():
    for n, sash in enumerate(SASHES):
        low, high = up(sash[0]), up(sash[1])
        upright(panes if n < glazed else boards, front, -0.22, 0.22, low, high, -0.25, 0.012 if n < glazed else 0.035, wall)
        for left, right in ((-0.275, -0.215), (0.215, 0.275)):
            upright(frames, front, left, right, low - 0.02, high + 0.02, -0.2, 0.055, wall)
        upright(frames, front, -0.33, 0.33, high, high + 0.055, -0.2, 0.11, wall)
        upright(frames, front, -0.33, 0.33, low - 0.06, low, -0.2, 0.12, wall)
        if n < glazed:
            for z, half in (((low + high) / 2, 0.02), (high - 0.025, 0.025), (low + 0.025, 0.025)):
                upright(frames, front, -0.22, 0.22, z - half, z + half, -0.2, 0.035, wall)
frames.build("窗框", trim)
panes.build("窗", glass)
boards.build("封死的窗", white)

# 门廊：单坡顶，门开在东北面
porch, entrance, curb = Part(), Part(), Part()
HALF, NEAR, FAR = 0.755, 2.2, 4.24
TOP, EAVE = up(9.8), up(7.62)


def across(along, aside, z):
    """门廊的坐标：离塔轴的距离、向东北偏出的距离、高度。"""
    return bearing(PORCH, along, z) + outward(PORCH + 90) * aside


def box(part, near, far, left, right, low, near_top, far_top):
    k = len(part.v)
    for along, z in ((near, low), (far, low), (far, far_top), (near, near_top)):
        for aside in (left, right):
            part.v.append(across(along, aside, z))
    for quad in ((0, 2, 3, 1), (2, 4, 5, 3), (4, 6, 7, 5), (0, 1, 7, 6), (0, 6, 4, 2), (1, 3, 5, 7)):
        part.face(*(k + i for i in quad))


box(porch, NEAR, FAR, -HALF, HALF, 0.1, TOP, EAVE)
k = len(porch.v)
box(porch, NEAR, FAR + 0.04, -HALF - 0.04, HALF + 0.04, 0, TOP + 0.05, EAVE + 0.01)
# 屋面是一块斜板：底面随顶面倾斜
for i, z in zip(range(k, k + 4), (TOP, TOP, EAVE - 0.04, EAVE - 0.04)):
    porch.v[i].z = z
porch.build("门廊", white)
# 东北面的门，西南面封死的窗与窗台
box(entrance, 3.02, 3.08, HALF, HALF + 0.03, 0.22, 2.12, 2.12)
box(entrance, 3.92, 3.98, HALF, HALF + 0.03, 0.22, 2.12, 2.12)
box(entrance, 3.02, 3.98, HALF, HALF + 0.03, 2.12, 2.18, 2.18)
box(entrance, 2.95, 3.85, -HALF - 0.10, -HALF, 1.02, 1.07, 1.07)
entrance.build("门框与窗台", trim)
notice = Part()
box(notice, 3.35, 3.62, HALF, HALF + 0.02, 1.50, 1.72, 1.72)
box(notice, 3.12, 3.17, HALF, HALF + 0.07, 1.05, 1.25, 1.25)
notice.build("门上的牌子与门锁", dark)
box(curb, NEAR, FAR + 0.05, -HALF - 0.05, HALF + 0.05, SUNK, 0.13, 0.13)
box(curb, 3.0, 4.0, HALF, HALF + 0.32, SUNK, 0.07, 0.07)
curb.build("门廊的红边", red)

# 回廊
gallery, grating = Part(), Part()
FLOOR, RAIL, EDGE = up(54.43), up(58.16), 2.476
for i in range(12):
    a = BRACKET + 30 * i
    bracket(gallery, a, 1.60, EDGE, FLOOR, up(50.35), 0.86, 1.13, 0.161)
    # 立柱上下两端各有一只圆球
    gallery.tube(bearing(a, EDGE, FLOOR - 0.12), bearing(a, EDGE, RAIL + 0.03), 0.028, 6)
    for z in (FLOOR - 0.15, RAIL + 0.06):
        knob(gallery, a, EDGE, z, 0.045)
    for j in range(1, 9):
        b = a + 30 * j / 9
        gallery.tube(bearing(b, EDGE, FLOOR + 0.07), bearing(b, EDGE, RAIL), 0.011, 4, cap=False)
for z, thick in ((FLOOR + 0.07, 0.018), (RAIL, 0.022)):
    for i in range(60):
        gallery.tube(bearing(6 * i, EDGE, z), bearing(6 * i + 6, EDGE, z), thick, 5, cap=False)
gallery.build("回廊的托架与栏杆", white)
# 镂空的格板，从下面看得见天
for r in np.linspace(1.64, EDGE - 0.03, 15):
    grating.hoop(r + 0.017, FLOOR, 0.02, 0.034, 48)
grating.hoop(EDGE + 0.02, FLOOR - 0.03, 0.075, 0.03, 60)
grating.build("回廊的格板", white)

# 灯室的座：檐沿外挑，供擦玻璃时站立
sill = Part()
sill.shell([(1.56, up(58.9)), (1.63, up(59.3)), (1.70, up(59.55)), (1.88, up(59.62)), (1.90, up(59.7)), (1.90, up(59.85)), (1.86, up(59.9)), (1.60, up(60)), (0, up(60))], 60)
for i in range(12):
    a = BRACKET + 15 + 30 * i
    plate(sill, a - 90, [(1.55, up(58.3)), (1.60, up(58.3)), (1.88, up(59.6)), (1.55, up(59.6))], -0.012, 0.012)
sill.build("灯室的座", white)

cage = Part()
lattice(cage, LANTERN, LEVELS, 12, 0.021, NODE)
for z, turn in zip(LEVELS, (0, 15, 0)):
    for i in range(12):
        a = NODE + turn + 30 * i
        cage.tube(bearing(a, LANTERN, z), bearing(a + 30, LANTERN, z), 0.026, 6, cap=False)
# 中间一圈外面的扶手
for i in range(12):
    a = NODE + 15 + 30 * i
    cage.tube(bearing(a, LANTERN + 0.13, LEVELS[1]), bearing(a + 30, LANTERN + 0.13, LEVELS[1]), 0.012, 5, cap=False)
    cage.tube(bearing(a, LANTERN, LEVELS[1]), bearing(a, LANTERN + 0.13, LEVELS[1]), 0.012, 4)
cage.build("灯室的钢架", steel)

shades, inside = Part(), Part()
blanked(shades, *BLANKED, 1.485, 1.505)
shades.build("遮光板", white)
# 被灯照亮的内壁：遮光板的背面与地面
blanked(inside, *BLANKED, 1.465, 1.483)
inside.shell([(1.50, up(60) + 0.002), (1.50, up(60) + 0.02), (0, up(60) + 0.02)], 24)
inside.build("灯室的内壁", lining)
ceiling = Part()
ceiling.shell([(0, LEVELS[2] + 0.02), (1.50, LEVELS[2] + 0.02), (1.50, LEVELS[2] + 0.04), (0, LEVELS[2] + 0.04)], 24)
ceiling.build("灯室的顶棚", dark)

# 透镜：一人多高的二等透镜，由铜框分成几面
optic, ribs = Part(), Part()
FLOOR_L = up(60)
barrel = [(0.40, 0.12), (0.62, 0.42), (0.72, 0.80), (0.72, 1.20), (0.62, 1.55), (0.40, 1.85), (0, 1.88)]
optic.shell([(r, FLOOR_L + z) for r, z in barrel], 24)
optic.build("透镜", lens)
for i in range(9):
    for (r0, z0), (r1, z1) in zip(barrel, barrel[1:-1]):
        ribs.tube(bearing(40 * i, r0 + 0.01, FLOOR_L + z0), bearing(40 * i, r1 + 0.01, FLOOR_L + z1), 0.02, 4, cap=False)
ribs.shell([(0.45, FLOOR_L + 0.02), (0.45, FLOOR_L + 0.12), (0, FLOOR_L + 0.12)], 24)
for r, z in barrel[1:5]:
    ribs.hoop(r + 0.015, FLOOR_L + z, 0.03, 0.03, 24)
ribs.build("透镜的铜框", bronze)

# 圆顶
SPRING = LEVELS[2]
dome = Part()
facets(dome, [(1.50, SPRING - 0.01), (1.62, SPRING + 0.01), (1.63, SPRING + 0.07), (1.55, SPRING + 0.10)], 12, NODE)
PROFILE = [(1.55, 0.10), (1.51, 0.28), (1.42, 0.48), (1.27, 0.69), (1.06, 0.88), (0.80, 1.03), (0.53, 1.13), (0.24, 1.18), (0.22, 1.22), (0.19, 1.30), (0.18, 1.52), (0.21, 1.58)]
PROFILE += [(0.21, 1.66), (0.20, 1.92), (0.15, 2.06), (0, 2.12)]
dome.shell([(r, SPRING + z) for r, z in PROFILE], 48)
for i in range(12):
    a = NODE + 30 * i
    for (r0, z0), (r1, z1) in zip(PROFILE[:7], PROFILE[1:8]):
        dome.tube(bearing(a, r0, SPRING + z0), bearing(a, r1, SPRING + z1), 0.014, 4, cap=False)
    loop(dome, a + 15, 1.36, SPRING + 0.57)
for z, r in ((0.87, 1.07), (1.01, 0.84)):
    for side in (-9, 9):
        loop(dome, LADDER + side, r, SPRING + z)
# 通风口与风标
plate(dome, LEE + 90, [(0.05, SPRING + 1.62), (0.27, SPRING + 1.62), (0.42, SPRING + 1.93), (0.05, SPRING + 1.90)], -0.13, 0.13)
dome.tube(bearing(LEE, -0.05, SPRING + 2.08), bearing(LEE, 0.22, SPRING + 2.02), 0.02, 5)
plate(dome, LEE + 90, [(0.18, SPRING + 1.98), (0.58, SPRING + 1.99), (0.58, SPRING + 2.11), (0.18, SPRING + 2.09)], -0.09, 0.09)
dome.tube(bearing(ROD, 0.82, SPRING + 0.98), bearing(ROD, 0.82, SPRING + 2.40), 0.014, 5)
dome.tube(bearing(ROD, 0.82, SPRING + 1.78), bearing(ROD, 0.22, SPRING + 1.28), 0.012, 4)
dome.build("圆顶、通风球与避雷针", copper)

# 由回廊登上圆顶的直梯，与栏杆边的备用灯
fittings = Part()
ladder(fittings, bearing(LADDER, 1.74, up(60) - 0.05), bearing(LADDER, 1.72, SPRING + 0.12), outward(LADDER - 90), 0.13, 9)
ladder(fittings, bearing(LADDER, 1.62, FLOOR), bearing(LADDER, 1.62, up(59)), outward(LADDER - 90), 0.13, 7)
fittings.tube(bearing(BEACON, EDGE - 0.12, FLOOR), bearing(BEACON, EDGE - 0.12, RAIL + 0.12), 0.055, 8)
k = len(fittings.v)
fittings.shell([(0.10, RAIL + 0.10), (0.11, RAIL + 0.20), (0.09, RAIL + 0.23)], 10)
for v in range(k, len(fittings.v)):
    fittings.v[v] = fittings.v[v] + bearing(BEACON, EDGE - 0.12, 0)
# 由回廊绕到门廊屋面的电缆：(方位, 高度)
cable = [(45, 16.8), (31, 15.0), (17, 13.2), (0, 11.2), (-15, 9.4), (-29, 7.4), (-39, 5.4), (-48, 3.4)]
for (a, z0), (b, z1) in zip(cable, cable[1:]):
    fittings.tube(bearing(a, radius((z0 - BASE) / FOOT) + 0.03, z0), bearing(b, radius((z1 - BASE) / FOOT) + 0.03, z1), 0.014, 4, cap=False)
fittings.build("爬梯、灯架与电缆", white)
beacon = Part()
beacon.shell([(0.09, RAIL + 0.22), (0.12, RAIL + 0.30), (0.12, RAIL + 0.50), (0.06, RAIL + 0.64), (0, RAIL + 0.68)], 10)
for v in range(len(beacon.v)):
    beacon.v[v] = beacon.v[v] + bearing(BEACON, EDGE - 0.12, 0)
beacon.build("备用灯", lamp)
solar = Part()
k = len(solar.v)
for lift in (0, 0.03):
    for u, r, z in ((-0.28, 1.86, 0.02), (0.28, 1.86, 0.02), (0.28, 1.62, 0.36), (-0.28, 1.62, 0.36)):
        solar.v.append(bearing(PANEL, r + lift * 0.8, up(60) + z + lift * 0.6) + outward(PANEL - 90) * u)
solar.face(k + 3, k + 2, k + 1, k)
solar.face(k + 4, k + 5, k + 6, k + 7)
for i in range(4):
    j = (i + 1) % 4
    solar.face(k + i, k + j, k + j + 4, k + i + 4)
solar.build("太阳能板", cells)
crate = Part()
crate.block(bearing(140, 2.18, 0), outward(140), 0.42, 0.36, FLOOR - 0.40, FLOOR - 0.14)
crate.build("回廊下的箱子", dark)

export_model("castlepoint-lighthouse", "卡斯尔角灯塔", SPRING + 2.40)
