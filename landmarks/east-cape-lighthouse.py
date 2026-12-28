"""东角灯塔：没有找到设计图，塔身的收分与各层的标高取自 1 m 点云，其余由六张照片联合求得。原点在塔轴与地坪的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, bracket, catwalk, facets, knob, lattice, loop, pane, sweep, upright

SUNK = -1.2
# 回廊的十二道托架，与灯室十二边的转角
POST, NODE = 16.1, 27.5
DOOR, WINDOWS, SHED, CABLE = 330.7, 16.4, 170, 212
RINGS = (2.15, 3.98, 5.82)
# 两扇窗的上下沿，下面一扇有铁栏
SASHES = (0.78, 1.76, True), (4.45, 5.33, False)
COLLAR, NECK = 6.51, 1.71
FLOOR, EDGE, FOOT_RAIL, RAIL = 7.68, 2.70, 7.78, 8.75
WALK, RIM = 9.51, 2.09
LANTERN, LEVELS = 1.52, (9.60, 10.66, 11.70)
EAVES, SPRING = 1.66, 11.83
ANTENNA = 110.7

white = material("白漆", (0.78, 0.78, 0.76))
seam = material("板缝", (0.62, 0.62, 0.60))
trim = material("窗框的白漆", (0.72, 0.72, 0.70))
red = material("塔脚褪色的红漆", (0.37, 0.078, 0.042))
concrete = material("塔脚的水泥", (0.24, 0.23, 0.205))
paving = material("地坪的水泥", (0.135, 0.128, 0.11))
glass = material("窗玻璃", (0.03, 0.035, 0.04))
grey = material("门的灰漆", (0.34, 0.32, 0.29))
steel = material("灯室的钢架", (0.075, 0.072, 0.062))
cream = material("檐下的米色边", (0.55, 0.54, 0.44))
black = material("檐边的黑漆", (0.028, 0.028, 0.027))
copper = material("生锈的铜皮穹顶", (0.058, 0.070, 0.061))
dark = material("灯室的顶棚", (0.022, 0.024, 0.027))
lining = material("灯室的地面", (0.55, 0.55, 0.52))
lens = material("透镜", (0.45, 0.50, 0.46))
sheet = material("小屋的白铁皮", (0.66, 0.66, 0.62))


def wall(z):
    """塔壁外缘的半径，收分是一条直线。"""
    return 2.209 - 0.053 * z


tower = Part()
# 窗洞上下是整圈，窗洞所在的两段从窗边断开
levels = [0.2, *(z for low, high, _ in SASHES for z in (low - 0.04, high + 0.02)), COLLAR]
for n, (low, high) in enumerate(zip(levels, levels[1:])):
    if n % 2:
        gap = float(np.degrees(np.arcsin(0.24 / wall(low))))
        sweep(tower, [(1.7, low), (wall(low), low), (wall(high), high), (1.7, high)], WINDOWS + gap, WINDOWS + 360 - gap, 68)
    else:
        tower.shell([(wall(low), low), (wall(high), high)], 72)
# 领圈以上收成直筒
tower.shell([(wall(COLLAR), COLLAR - 0.012), (wall(COLLAR) + 0.02, COLLAR), (1.862, COLLAR + 0.012), (1.80, 6.80), (1.755, 7.05), (1.725, 7.35), (NECK, 7.65), (NECK, WALK - 0.02)], 72)
# 走道以上到灯室的一圈座
tower.shell([(1.60, WALK - 0.1), (1.60, LEVELS[0] + 0.02), (0, LEVELS[0] + 0.02)], 48)
tower.build("塔身", white)
joints = Part()
for z in RINGS:
    joints.hoop(wall(z) + 0.003, z, 0.014, 0.03, 72)
joints.build("板缝", seam)

foot, kerb, apron = Part(), Part(), Part()
foot.shell([(2.39, SUNK), (2.39, 0.245), (2.36, 0.275), (wall(0.3) - 0.05, 0.29)], 72)
foot.build("塔脚的红边", red)
kerb.shell([(2.63, SUNK), (2.63, 0.06), (2.59, 0.08), (2.3, 0.09)], 72)
kerb.build("塔脚的水泥圈", concrete)
apron.shell([(4.35, SUNK), (4.35, 0.07), (2.5, 0.04)], 60)
apron.build("地坪", paving)

# 窗：玻璃凹在墙里，上一扇是两格的推拉窗，下一扇外面有铁栏，各有斜檐与窗台
frames, panes, ledges = Part(), Part(), Part()
for low, high, barred in SASHES:
    upright(panes, WINDOWS, -0.21, 0.21, low, high, -0.3, -0.06, wall)
    for left, right in ((-0.285, -0.205), (0.205, 0.285)):
        upright(frames, WINDOWS, left, right, low - 0.04, high, -0.3, 0.03, wall)
    upright(frames, WINDOWS, -0.205, 0.205, low - 0.04, low, -0.3, 0.03, wall)
    for near, bottom, top in ((0.12, high, high + 0.05), (0.09, high + 0.05, high + 0.10), (0.05, high + 0.10, high + 0.14)):
        upright(frames, WINDOWS, -0.33, 0.33, bottom, top, -0.3, near, wall)
    upright(ledges, WINDOWS, -0.29, 0.29, low - 0.09, low - 0.04, -0.3, 0.065, wall)
    middle = (low + high) / 2
    upright(frames, WINDOWS, -0.205, 0.205, middle - 0.02, middle + 0.02, -0.3, -0.04, wall)
    if barred:
        for u in np.linspace(-0.164, 0.164, 5).tolist():
            upright(frames, WINDOWS, u - 0.007, u + 0.007, low, high, 0.0, 0.015, wall)
        for z in np.linspace(low, high, 11)[1:-1].tolist():
            upright(frames, WINDOWS, -0.205, 0.205, z - 0.007, z + 0.007, 0.0, 0.015, wall)
frames.build("窗框与窗檐", trim)
panes.build("窗", glass)
ledges.build("窗台", red)

portal, door = Part(), Part()
for left, right in ((-0.40, -0.275), (0.275, 0.40)):
    pane(portal, DOOR, left, right, FLOOR, 9.30, 1.4, NECK + 0.04)
pane(portal, DOOR, -0.275, 0.275, 9.18, 9.30, 1.4, NECK + 0.04)
portal.build("门框", trim)
pane(door, DOOR, -0.275, 0.275, FLOOR, 9.18, 1.4, NECK + 0.01)
door.build("通往回廊的门", grey)

# 回廊：每道托架上一根立柱，两根立柱之间九根细杆，铺板是一道道径向的铁条
gallery, grating = Part(), Part()
for i in range(12):
    a = POST + 30 * i
    bracket(gallery, a, NECK, EDGE, FLOOR - 0.05, 6.56, 0.80, 0.93, 0.145)
    knob(gallery, a, 1.93, 6.60, 0.04)
    gallery.tube(bearing(a, EDGE + 0.015, FLOOR - 0.18), bearing(a, EDGE + 0.015, FLOOR + 0.14), 0.05, 8)
    gallery.tube(bearing(a, EDGE + 0.015, FLOOR), bearing(a, EDGE + 0.015, RAIL + 0.03), 0.022, 6)
    for z in (7.475, 8.80):
        knob(gallery, a, EDGE + 0.015, z, 0.045)
    for j in range(1, 10):
        gallery.tube(bearing(a + 3 * j, EDGE + 0.01, FOOT_RAIL), bearing(a + 3 * j, EDGE + 0.01, RAIL), 0.009, 4, cap=False)
    # 上层走道的小托架
    for (r0, z0), (r1, z1) in (((NECK, 9.12), (RIM - 0.05, WALK - 0.09)), ((NECK, WALK - 0.09), (RIM, WALK - 0.07)), ((NECK, 9.12), (NECK, WALK - 0.09))):
        gallery.tube(bearing(a, r0, z0), bearing(a, r1, z1), 0.025, 4)
for z, thick in ((FOOT_RAIL, 0.018), (RAIL, 0.02)):
    for i in range(60):
        gallery.tube(bearing(6 * i, EDGE + 0.01, z), bearing(6 * i + 6, EDGE + 0.01, z), thick, 5, cap=False)
gallery.build("回廊的托架与栏杆", white)
catwalk(grating, NECK + 0.02, EDGE - 0.02, FLOOR - 0.02, 300, 48, 0.022)
for r in (2.04, 2.37):
    grating.hoop(r, FLOOR - 0.05, 0.02, 0.05, 48)
grating.hoop(EDGE + 0.01, FLOOR - 0.045, 0.13, 0.025, 72)
catwalk(grating, 1.60, RIM - 0.02, WALK - 0.02, 240, 48, 0.02)
grating.hoop(1.85, WALK - 0.05, 0.02, 0.04, 48)
grating.hoop(RIM, WALK - 0.045, 0.09, 0.025, 72)
grating.build("回廊与走道的铺板", white)

# 灯室：十二边，两排三角格，四面透明，外面中间一圈有扶手
cage = Part()
lattice(cage, LANTERN, LEVELS, 12, 0.021, NODE)
for z, turn in zip(LEVELS, (0, 15, 0)):
    for i in range(12):
        a = NODE + turn + 30 * i
        cage.tube(bearing(a, LANTERN, z), bearing(a + 30, LANTERN, z), 0.024, 6, cap=False)
for i in range(12):
    a = NODE + 15 + 30 * i
    cage.tube(bearing(a, LANTERN + 0.12, 10.72), bearing(a + 30, LANTERN + 0.12, 10.72), 0.014, 5, cap=False)
    cage.tube(bearing(a, LANTERN, LEVELS[1]), bearing(a, LANTERN + 0.12, 10.72), 0.014, 4)
cage.build("灯室的钢架", steel)
inside, ceiling = Part(), Part()
inside.shell([(1.48, LEVELS[0] + 0.022), (1.48, LEVELS[0] + 0.04), (0, LEVELS[0] + 0.04)], 24)
inside.build("灯室的内壁", lining)
ceiling.shell([(0, LEVELS[2] - 0.02), (1.50, LEVELS[2] - 0.02), (1.50, LEVELS[2] + 0.02), (0, LEVELS[2] + 0.02)], 24)
ceiling.build("灯室的顶棚", dark)
stand, optic = Part(), Part()
# 灯在塔轴上，高度由 2018 年的一张照片量出；形状看不清，是示意
stand.shell([(0.05, LEVELS[0]), (0.05, 10.42), (0.13, 10.44), (0.13, 10.47), (0, 10.47)], 12)
stand.shell([(0.13, 10.75), (0.13, 10.78), (0, 10.80)], 12)
stand.build("灯具的支座", steel)
optic.shell([(0.11, 10.47), (0.12, 10.54), (0.12, 10.68), (0.11, 10.75)], 20)
optic.build("透镜", lens)

# 檐边：外面一圈黑，里面一圈米色；穹顶上每边一只供攀爬的铁环
band, rim = Part(), Part()
facets(band, [(LANTERN - 0.02, LEVELS[2] - 0.05), (EAVES - 0.05, LEVELS[2] - 0.05), (EAVES - 0.03, 11.72)], 12, NODE)
band.build("檐下的米色边", cream)
facets(rim, [(EAVES - 0.03, 11.715), (EAVES, 11.72), (EAVES, SPRING), (1.40, SPRING + 0.04)], 12, NODE)
rim.build("檐边", black)
PROFILE = [(1.44, 11.85), (1.40, 12.14), (1.31, 12.42), (1.17, 12.68), (0.98, 12.90), (0.74, 13.09), (0.46, 13.22), (0.21, 13.28)]
dome = Part()
dome.shell(PROFILE, 48)
for i in range(12):
    a = NODE + 30 * i
    for (r0, z0), (r1, z1) in zip(PROFILE, PROFILE[1:]):
        dome.tube(bearing(a + 15, r0, z0), bearing(a + 15, r1, z1), 0.01, 4, cap=False)
    loop(dome, a, 1.05, 12.83)
dome.shell([(0.20, 13.27), (0.19, 13.40), (0.22, 13.42), (0.22, 13.45), (0.175, 13.47), (0.165, 13.56), (0.10, 13.62), (0, 13.63)], 20)
dome.build("穹顶与通风口", copper)
aerial = Part()
TOP = 14.28
aerial.tube(bearing(ANTENNA, 0.72, 13.05), bearing(ANTENNA, 0.72, TOP), 0.012, 5)
for side in (-1, 1):
    aerial.tube(bearing(ANTENNA, 0.72, 13.98), bearing(ANTENNA, 0.72, 14.12) + outward(ANTENNA + 70) * 0.13 * side, 0.008, 4)
aerial.build("天线", steel)

# 塔南的单坡小屋：墙面是竖纹的铁皮
hut, roof = Part(), Part()
NEAR, FAR, HALF = 1.9, 3.70, 0.84


def spot(along, aside, z):
    """小屋的坐标：离塔轴的距离、向西偏出的距离、高度。"""
    return bearing(SHED, along, z) + outward(SHED + 90) * (aside - 0.065)


def box(part, near, far, half, low, near_top, far_top):
    k = len(part.v)
    for along, z in ((near, low), (far, low), (far, far_top), (near, near_top)):
        for aside in (-half, half):
            part.v.append(spot(along, aside, z))
    for quad in ((0, 2, 3, 1), (2, 4, 5, 3), (4, 6, 7, 5), (0, 1, 7, 6), (0, 6, 4, 2), (1, 3, 5, 7)):
        part.face(*(k + i for i in quad))


def eave(along):
    """屋面的高度，由点云拟合。"""
    return 2.74 - 0.10 * along


box(hut, NEAR, FAR, HALF, SUNK, eave(NEAR) - 0.10, eave(FAR) - 0.10)
for aside in np.arange(-HALF + 0.09, HALF, 0.19).tolist():
    hut.tube(spot(FAR, aside, 0), spot(FAR, aside, eave(FAR) - 0.12), 0.02, 4)
for along in np.arange(2.2, FAR, 0.19).tolist():
    for side in (-HALF, HALF):
        hut.tube(spot(along, side, 0), spot(along, side, eave(along) - 0.12), 0.02, 4)
hut.build("小屋", sheet)
k = len(roof.v)
box(roof, NEAR, FAR + 0.07, HALF + 0.05, 0, eave(NEAR), eave(FAR + 0.07))
for i, along in zip(range(k, k + 4), (NEAR, NEAR, FAR + 0.07, FAR + 0.07)):
    roof.v[i].z = eave(along) - 0.13
# 沿西南的塔壁下来的电缆
for z0, z1 in ((6.45, 4.0), (4.0, 1.3)):
    roof.tube(bearing(CABLE, wall(z0) + 0.025, z0), bearing(CABLE, wall(z1) + 0.025, z1), 0.018, 5)
roof.tube(bearing(CABLE, wall(1.3) + 0.025, 1.3), bearing(CABLE - 3, 2.66, 0.02), 0.018, 5)
roof.build("小屋的屋顶与电缆", white)

export_model("east-cape-lighthouse", "东角灯塔", TOP)
