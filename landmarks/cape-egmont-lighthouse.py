"""埃格蒙特角灯塔：没有找到设计图，塔身的收分与各层的标高取自 1 m 点云，其余由七张照片联合求得。原点在塔轴与地坪的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, bracket, knob, ladder, pane, plate, polygon, sweep, upright
from mathutils import Vector

SUNK = -1.2
DOOR, WINDOWS = 266.6, (311.6, 221.6, 41.6, 131.6)
# 朝海的两列窗与朝陆地的两列高低错开，随着里面的楼梯
SASHES = ((5.10, 8.83, 12.56), (5.10, 8.83, 12.56), (1.36, 5.10, 12.56), (1.36, 5.10, 12.56))
# 每圈十二块铸铁板，竖缝逐圈错开半块
JOINTS = (0.30, 2.06, 3.92, 5.80, 7.68, 9.56, 11.42, 13.30, 14.17)
SEAM = 11.6
COLLAR, FLOOR, RAIL, EDGE = 14.17, 15.06, 16.17, 2.58
POST = 27
# 灯室十二边：玻璃上缘与下缘的角各自两两靠拢，竖杆便一对外撇、一对内收
AXIS, SPREAD_TOP, SPREAD_FOOT = 27, 20.5, 11.4
SILL, HEAD, R_FOOT, R_TOP = 16.70, 19.02, 1.71, 1.65
TRANSOMS = (17.33, 18.18)
EAVES, NECK = 1.88, 20.29
# 朝陆地的一侧从里面遮住，与海图上的光弧一致
DARK = 20, 172
LADDER, ROD, LEE = 56, 60, 350

white = material("白漆", (0.78, 0.78, 0.76))
shade = material("白漆上的板缝", (0.62, 0.62, 0.595))
trim = material("窗框与门框的白漆", (0.73, 0.73, 0.71))
red = material("红漆", (0.56, 0.028, 0.026))
paving = material("地坪的水泥", (0.27, 0.265, 0.25))
lichen = material("地坪边上生地衣的砌石", (0.27, 0.20, 0.07))
pane_dark = material("窗玻璃", (0.045, 0.055, 0.065))
screen = material("灯室的遮光板", (0.17, 0.18, 0.175))
lining = material("灯室的内壁", (0.62, 0.62, 0.58))
lead = material("风化的铅皮屋顶", (0.115, 0.105, 0.095))
cap = material("通风球下的黑圈", (0.025, 0.026, 0.028))
rust = material("生锈的爬梯", (0.20, 0.095, 0.045))
lens = material("透镜", (0.42, 0.50, 0.44))
iron = material("灯具的铸铁", (0.10, 0.11, 0.105))
ink = material("塔身上的黑字", (0.03, 0.03, 0.03))
steel = material("避雷针", (0.12, 0.12, 0.12))
sheet = material("小屋的铁皮屋顶", (0.50, 0.50, 0.46))
render = material("水箱的水泥", (0.42, 0.40, 0.35))


def wall(z):
    """塔壁外缘的半径，收分是一条直线。"""
    return 2.429 - 0.047 * z


def corners(spread):
    """灯室各角的方位，由大到小、首尾相接。"""
    return [AXIS + 60 * k + side * spread for k in range(6, 0, -1) for side in (1, -1)] + [AXIS + spread]


# 塔身：门洞以上是整圈，门洞两侧由断开的一段接上
HALF, LINTEL = 0.52, 2.50
gap = float(np.degrees(np.arcsin(HALF / wall(1.2))))
tower = Part()
tower.shell([(wall(z), z) for z in np.linspace(LINTEL, COLLAR, 6).tolist()], 72)
sweep(tower, [(2.0, 0.2), (wall(0.2), 0.2), (wall(LINTEL), LINTEL), (2.0, LINTEL)], DOOR + gap, DOOR + 360 - gap, 66)
# 回廊下面缩进去的一段
tower.shell([(1.80, COLLAR - 0.05), (1.81, COLLAR), (1.66, COLLAR + 0.03), (1.66, FLOOR)], 72)
# 塔脚外翻的凸缘与其上的筋
sweep(tower, [(2.3, 0.18), (2.57, 0.18), (2.57, 0.25), (wall(0.30) + 0.03, 0.29), (wall(0.36), 0.37), (2.3, 0.37)], DOOR + gap, DOOR + 360 - gap, 66)
for i in range(12):
    a = 5 + 30 * i
    if abs(a - DOOR) > 14:
        plate(tower, a - 90, [(2.38, 0.24), (2.55, 0.24), (wall(0.5) + 0.02, 0.52), (2.38, 0.52)], -0.016, 0.016)
tower.build("塔身", white)

joints = Part()
for n, z in enumerate(JOINTS[1:-1]):
    joints.hoop(wall(z) + 0.004, z, 0.016, 0.05, 72)
for n, (low, high) in enumerate(zip(JOINTS, JOINTS[1:])):
    for i in range(12):
        a = SEAM + 15 * (n % 2 == 0) + 30 * i
        if low < 1 and abs((a - DOOR + 180) % 360 - 180) < 20:
            continue
        side = outward(a - 90) * 0.006
        k = len(joints.v)
        for z, w in ((low, 1), (low, -1), (high, -1), (high, 1)):
            joints.v.append(bearing(a, wall(z) + 0.004, z) - side * w)
        joints.face(k, k + 1, k + 2, k + 3)
joints.build("板缝", shade)

# 窗：外框上下各出一道檐，中间一根横档
frames, panes = Part(), Part()
for front, rows in zip(WINDOWS, SASHES):
    for middle in rows:
        low, high = middle - 0.27, middle + 0.27
        upright(panes, front, -0.18, 0.18, low, high, -0.2, 0.025, wall)
        for left, right in ((-0.30, -0.17), (0.17, 0.30)):
            upright(frames, front, left, right, low - 0.13, high + 0.13, -0.2, 0.045, wall)
        for z0, z1 in ((high, high + 0.13), (low - 0.13, low)):
            upright(frames, front, -0.30, 0.30, z0, z1, -0.2, 0.045, wall)
        upright(frames, front, -0.17, 0.17, middle - 0.02, middle + 0.02, -0.2, 0.035, wall)
        upright(frames, front, -0.36, 0.36, high + 0.13, high + 0.18, -0.2, 0.08, wall)
        upright(frames, front, -0.35, 0.35, low - 0.18, low - 0.13, -0.2, 0.075, wall)
frames.build("窗框与窗檐", trim)
panes.build("窗", pane_dark)

# 门：两侧立柱，上有带三角楣的檐板，刻着 1864
LEAF = 0.447
portal, door = Part(), Part()
for left, right in ((-0.62, -LEAF), (LEAF, 0.62)):
    pane(portal, DOOR, left, right, 0.24, 2.42, 2.1, 2.44)
pane(portal, DOOR, -0.62, 0.62, 2.38, 2.54, 2.1, 2.44)
plate(portal, DOOR, [(-0.73, 2.53), (0.73, 2.53), (0.76, 2.65), (0, 2.79), (-0.76, 2.65)], 2.1, 2.55)
portal.build("门框与檐板", trim)
pane(door, DOOR, -LEAF, LEAF, 0.50, 2.40, 2.1, 2.256)
pane(door, DOOR, -0.52, 0.52, 0.0, 0.47, 2.0, 2.42)
door.build("门", red)
notice, latch = Part(), Part()
pane(notice, DOOR, -0.22, 0.14, 1.72, 2.02, 2.25, 2.262)
notice.build("门上的告示", trim)
pane(latch, DOOR, -0.42, -0.30, 1.28, 1.36, 2.25, 2.29)
pane(latch, DOOR, -LEAF, LEAF, 0.47, 0.50, 2.2, 2.275)
latch.build("门闩与门槛", iron)

letters = Part()
for middle in (290.0, 243.6):
    for text, z in (("SIMPSON & CO", 1.97), ("PIMLICO LONDON", 1.76), ("1864", 1.66)):
        for i, letter in enumerate(text):
            if letter != " ":
                a = middle - 0.85 * (i - (len(text) - 1) / 2)
                upright(letters, a, -0.011, 0.011, z - 0.03, z + 0.03, -0.02, 0.008, wall)
for i, u in enumerate((-0.10, -0.035, 0.03, 0.095)):
    pane(letters, DOOR, u - 0.015, u + 0.015, 2.60, 2.67, 2.54, 2.556)
letters.build("铸字", ink)

# 红色的锥形裙座与门前两级台阶
plinth = Part()
plinth.shell([(3.10, SUNK), (3.08, 0.0), (2.62, 0.195), (2.30, 0.20)], 72)
pane(plinth, DOOR, -0.80, 0.80, SUNK, 0.185, 2.2, 2.98)
pane(plinth, DOOR, -0.90, 0.90, SUNK, 0.06, 2.2, 3.32)
plinth.build("裙座", red)
apron, kerb = Part(), Part()
apron.shell([(4.32, SUNK), (4.32, 0.0), (3.0, 0.02)], 60)
apron.build("地坪", paving)
chance = np.random.default_rng(1864)
for i in range(44):
    a, r = 360 / 44 * i, 4.38 + chance.uniform(-0.05, 0.05)
    kerb.block(bearing(a, r, 0), outward(a), 0.50, 0.20, SUNK, -0.02 + chance.uniform(-0.05, 0.02))
kerb.build("地坪的边石", lichen)

# 回廊：十二道弧形托架，网格的铺板从下面看得见天
gallery, grating = Part(), Part()
for i in range(12):
    a = POST + 30 * i
    bracket(gallery, a, 1.67, EDGE, FLOOR, 14.24, 0.86, 0.74, 0)
    gallery.tube(bearing(a, EDGE, FLOOR - 0.12), bearing(a, EDGE, RAIL + 0.05), 0.032, 6)
    for z in (FLOOR - 0.14, RAIL + 0.09):
        knob(gallery, a, EDGE, z, 0.05)
    for side in (10, 20):
        plate(gallery, a + side - 90, [(1.62, FLOOR - 0.20), (1.68, FLOOR - 0.20), (1.80, FLOOR - 0.03), (1.62, FLOOR - 0.03)], -0.015, 0.015)
for z in (15.25, 15.66, RAIL):
    for i in range(60):
        gallery.tube(bearing(6 * i, EDGE, z), bearing(6 * (i + 1), EDGE, z), 0.018 if z < RAIL else 0.022, 5, cap=False)
gallery.build("回廊的托架与栏杆", white)
for r in np.linspace(1.74, EDGE - 0.05, 12):
    grating.hoop(r + 0.018, FLOOR, 0.02, 0.036, 48)
grating.hoop(EDGE + 0.02, FLOOR - 0.01, 0.08, 0.03, 72)
grating.build("回廊的铺板", white)

# 灯室下部的护壁与通往回廊的拱门
parapet, hatch = Part(), Part()
polygon(parapet, [(1.73, FLOOR), (1.73, SILL), (0, SILL)], corners(SPREAD_FOOT))
polygon(parapet, [(1.76, SILL - 0.06), (1.77, SILL), (1.70, SILL + 0.01)], corners(SPREAD_FOOT))
parapet.build("灯室的护壁", white)
arch = [(0.36 * np.cos(t), 16.10 + 0.36 * np.sin(t)) for t in np.linspace(0, np.pi, 11)]
plate(hatch, 237, [(-0.36, FLOOR + 0.06), (0.36, FLOOR + 0.06), *arch], 1.55, 1.665)
hatch.build("通往回廊的拱门", trim)


def bar(node, z):
    """竖杆在高度 z 处的位置：node 为 (组, 侧)。"""
    k, side = node
    foot = bearing(AXIS + 60 * k + side * SPREAD_FOOT, R_FOOT, SILL)
    return foot.lerp(bearing(AXIS + 60 * k + side * SPREAD_TOP, R_TOP, HEAD), (z - SILL) / (HEAD - SILL))


nodes = [(k, side) for k in range(6) for side in (-1, 1)]
cage = Part()
for node, after in zip(nodes, [*nodes[1:], nodes[0]]):
    cage.tube(bar(node, SILL), bar(node, HEAD), 0.028, 6, cap=False)
    for z in (SILL + 0.02, *TRANSOMS, HEAD - 0.02):
        cage.tube(bar(node, z), bar(after, z), 0.022, 5, cap=False)
    # 擦玻璃时攀扶的把手
    spot = bar(node, TRANSOMS[1])
    out = Vector((spot.x, spot.y, 0)).normalized() * 0.09
    for p, q in ((spot + Vector((0, 0, 0.09)), out), (spot - Vector((0, 0, 0.09)), out)):
        cage.tube(p, p + q, 0.011, 4)
    cage.tube(spot + out + Vector((0, 0, 0.09)), spot + out - Vector((0, 0, 0.09)), 0.011, 4)
cage.build("灯室的窗棂", white)

screens, inside = Part(), Part()
count = 20
for r, part in ((1.60, screens), (1.585, inside)):
    k = len(part.v)
    for i in range(count + 1):
        a = DARK[0] + (DARK[1] - DARK[0]) * i / count
        part.v.extend((bearing(a, r, SILL), bearing(a, r - 0.02, HEAD)))
    for i in range(count):
        q = (k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2)
        part.face(*(q if part is screens else q[::-1]))
screens.build("遮光板", screen)
inside.shell([(1.58, SILL + 0.004), (1.58, SILL + 0.02), (0, SILL + 0.02)], 24)
inside.build("灯室的内壁", lining)
ceiling = Part()
ceiling.shell([(0, HEAD), (1.62, HEAD), (1.62, HEAD + 0.02), (0, HEAD + 0.02)], 24)
ceiling.build("灯室的顶棚", iron)
stand, optic = Part(), Part()
stand.shell([(0.24, SILL), (0.24, SILL + 0.10), (0.13, SILL + 0.14), (0.13, 17.46), (0.24, 17.52), (0.24, 17.58), (0, 17.58)], 16)
stand.shell([(0.24, 18.06), (0.24, 18.12), (0.08, 18.22), (0, 18.22)], 16)
stand.build("灯具的支座", iron)
optic.shell([(0.21, 17.58), (0.235, 17.70), (0.235, 17.94), (0.21, 18.06)], 20)
optic.build("透镜", lens)

# 屋顶：十二面的锥顶，檐口刷白
soffit, roof = Part(), Part()
polygon(soffit, [(R_TOP - 0.03, HEAD - 0.03), (1.80, HEAD + 0.02), (EAVES, HEAD + 0.05), (EAVES, HEAD + 0.13)], corners(SPREAD_TOP))
soffit.build("檐口", white)
polygon(roof, [(EAVES, HEAD + 0.13), (EAVES + 0.02, HEAD + 0.15), (0.28, NECK), (0.24, NECK + 0.03)], corners(SPREAD_TOP))
for a in corners(SPREAD_TOP)[:-1]:
    roof.tube(bearing(a, EAVES, HEAD + 0.17), bearing(a, 0.27, NECK + 0.02), 0.024, 5)
roof.shell([(0.24, NECK - 0.05), (0.225, NECK + 0.20)], 20)
roof.build("屋顶", lead)
ring = Part()
ring.shell([(0.22, NECK + 0.17), (0.31, NECK + 0.20), (0.32, NECK + 0.25), (0, NECK + 0.26)], 24)
BALL, RADIUS = 20.88, 0.31
back = bearing(LEE, 1, 0)
hollow = [back * 0.505 + Vector((0, 0, BALL + 0.03)) + Vector((back.y, -back.x, 0)) * u + Vector((0, 0, w)) for u, w in ((-0.165, -0.19), (0.165, -0.19), (0.165, 0.19), (-0.165, 0.19))]
k = len(ring.v)
ring.v.extend(hollow)
ring.face(k + 3, k + 2, k + 1, k)
ring.build("通风球的出风口与黑圈", cap)
ball = Part()
ball.shell([(RADIUS * float(np.sin(t)), BALL + 0.02 - 0.34 * float(np.cos(t))) for t in np.linspace(0, np.pi, 11)], 24)
plate(ball, LEE, [(-0.20, BALL - 0.20), (0.20, BALL - 0.20), (0.20, BALL + 0.26), (-0.20, BALL + 0.26)], 0.10, 0.50)
ball.build("通风球", white)
vane = Part()
TOP = 21.38
plate(vane, LEE - 90, [(-0.42, TOP), (-0.30, TOP - 0.05), (0.35, TOP - 0.02), (0.62, TOP - 0.09), (0.55, TOP), (0.62, TOP + 0.09), (0.35, TOP + 0.03), (-0.30, TOP + 0.05)], -0.014, 0.014)
vane.tube((0, 0, 21.2), (0, 0, TOP), 0.014, 5)
vane.build("风标", red)

rod = Part()
rod.tube(bearing(ROD, 0.84, 19.82), bearing(ROD, 0.86, 21.62), 0.013, 5)
for z in (20.44, 20.62):
    rod.tube(bearing(ROD, 0.85, 20.95), bearing(ROD, 0.22, z), 0.009, 4)
rod.build("避雷针", steel)

# 回廊登上屋檐的直梯，外面有护笼
climb = Part()
ladder(climb, bearing(LADDER, 1.97, FLOOR), bearing(LADDER, 1.97, 19.45), outward(LADDER - 90), 0.19, 14)
for z in (17.65, 18.38, 19.15):
    arc = [bearing(LADDER, 1.97, z) + outward(LADDER) * 0.70 * float(np.sin(t)) + outward(LADDER - 90) * 0.32 * float(np.cos(t)) for t in np.linspace(0, np.pi, 11)]
    for p, q in zip(arc, arc[1:]):
        climb.tube(p, q, 0.018, 4, cap=False)
climb.tube(bearing(LADDER, 2.67, 17.65), bearing(LADDER, 2.67, 19.15), 0.018, 4)
for side in (-0.19, 0.19):
    climb.tube(bearing(LADDER, 1.97, 19.10) + outward(LADDER - 90) * side, bearing(LADDER, 1.80, 19.10) + outward(LADDER - 90) * side, 0.018, 4)
climb.build("爬梯", rust)

# 塔东的小屋与水箱，由 1 m 点云量得
def cabin(part, west, east, south, north, low, eave, ridge):
    middle = (south + north) / 2
    k = len(part.v)
    for x in (west, east):
        part.v.extend(Vector((x, y, z)) for y, z in ((south, low), (north, low), (north, eave), (middle, ridge), (south, eave)))
    part.face(*reversed(range(k, k + 5)))
    part.face(*range(k + 5, k + 10))
    for i in range(5):
        j = (i + 1) % 5
        part.face(k + i, k + j, k + j + 5, k + i + 5)


hut, tiles, openings = Part(), Part(), Part()
cabin(hut, 8.15, 11.75, -2.70, 0.95, SUNK, 2.45, 3.02)
hut.build("小屋", white)
for side in (1, -1):
    k = len(tiles.v)
    edge = [Vector((x, -0.88 + side * v, z)) for x in (7.85, 12.0) for v, z in ((0, 3.15), (2.15, 2.43), (2.15, 2.36), (0, 3.06))]
    tiles.v.extend(edge)
    for face in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 2, 1, 0), (4, 5, 6, 7)):
        tiles.face(*(k + n for n in (face if side < 0 else face[::-1])))
tiles.build("小屋的屋顶", sheet)
# 坡底的棚屋，由点云量得：人字顶的一间，南面接一间单坡的
shed = Part()
cabin(shed, -17.8, -12.3, -27.6, -23.9, -9.0, -5.5, -4.8)
k = len(shed.v)
shed.v.extend(Vector((x, y, z)) for x in (-17.8, -12.3) for y, z in ((-30.0, -9.0), (-27.5, -9.0), (-27.5, -5.55), (-30.0, -6.0)))
for side in ((0, 1, 2, 3), (7, 6, 5, 4), (1, 0, 4, 5), (2, 1, 5, 6), (3, 2, 6, 7), (0, 3, 7, 4)):
    shed.face(*(k + n for n in reversed(side)))
shed.build("坡底的棚屋", white)
openings.block(Vector((10.9, -2.70, 0)), outward(180), 0.80, 0.06, 1.15, 1.95)
openings.build("小屋的窗", pane_dark)
tank = Part()
tank.shell([(1.74, SUNK), (1.74, 2.05), (1.80, 2.05), (1.80, 2.13), (0, 2.40)], 40)
for i in range(len(tank.v)):
    tank.v[i] = tank.v[i] + Vector((17.3, -5.4, 0))
tank.build("水箱", render)

# 牌子与沿石阶下山的扶手，立杆照实测的坡面
sign, face = Part(), Part()
ENDS = Vector((-4.50, -2.51, 0)), Vector((-4.06, -3.33, 0))
for foot in ENDS:
    sign.tube(foot + Vector((0, 0, SUNK)), foot + Vector((0, 0, 1.95)), 0.05, 6)
TRAIL = [(-3.7, -3.5, 0.05), (-5.0, -5.3, -0.25), (-6.8, -7.6, -0.76), (-8.6, -9.9, -1.49), (-10.3, -12.2, -2.20), (-12.0, -14.6, -3.27), (-13.8, -16.9, -4.57), (-15.6, -19.2, -5.55), (-17.3, -21.5, -7.30)]
for p, q in zip(TRAIL, TRAIL[1:]):
    p, q = Vector(p), Vector(q)
    for spot in (p, q) if q.x < -17 else (p,):
        sign.tube(spot - Vector((0, 0, 0.7)), spot + Vector((0, 0, 0.95)), 0.05, 6)
    sign.tube(p + Vector((0, 0, 0.92)), q + Vector((0, 0, 0.92)), 0.045, 6)
sign.build("牌子的立柱与扶手", white)
middle = (ENDS[0] + ENDS[1]) / 2
face.block(middle, Vector((-0.88, -0.47, 0)), 0.95, 0.05, 1.15, 1.85)
face.build("牌子", screen)

export_model("cape-egmont-lighthouse", "埃格蒙特角灯塔", 21.62)
