"""雷因格角灯塔：各处尺寸由四张照片联合求解，并以激光点云的标高约束。原点在塔轴与地面的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, blanked, catwalk, facets, ladder, lattice, loop, pane, plate, prism, railing

SUNK = -1.2
# 八道扶壁立在八角的角上，这里给出其中一道的方位；墙面在两道扶壁之间
FIN = 16.5
FACES = [FIN + 22.5 + 45 * i for i in range(8)]
WALL = 1.95
# 扶壁外缘：离轴的距离、高度
EDGE = [(3.255, SUNK), (3.255, 0.353), (3.05, 0.505), (2.732, 0.806), (2.50, 1.109), (2.34, 1.413), (2.225, 1.718), (2.149, 2.023), (2.107, 2.329), (2.087, 2.70)]
EDGE += [(2.087, 3.60), (2.116, 4.471), (2.168, 4.936), (2.233, 5.082), (2.362, 5.239), (2.541, 5.383), (2.76, 5.46), (3.05, 5.505), (3.05, 5.665)]
DECK = 5.88
# 灯室十六边，斜格每层的结点错开半格；檐口下的一圈结点在此方位
LANTERN, NODE = 1.933, -5.4
LEVELS = (6.18, 7.02, 8.006, 9.164)
# 东南一侧以白板遮住，取檐口下的结点
BLANKED = LEVELS, 22.5, (NODE + 22.5 * 4.5, NODE + 22.5 * 7.5), (NODE + 22.5 * 5, NODE + 22.5 * 7)
# 由回廊登上圆顶的直梯
LADDER = 141

white = material("白漆", (0.78, 0.78, 0.76))
door = material("门与窗框的白漆", (0.62, 0.62, 0.59))
lining = material("内壁的白漆", (0.68, 0.68, 0.66))
red = material("塔脚的红漆", (0.42, 0.028, 0.03))
steel = material("深色钢管", (0.055, 0.055, 0.05))
galvanized = material("镀锌钢管", (0.30, 0.29, 0.26))
copper = material("氧化的铜皮", (0.066, 0.052, 0.046))
glass = material("窗玻璃", (0.03, 0.035, 0.04))
cells = material("太阳能板", (0.018, 0.022, 0.045))
frame = material("太阳能板的边框", (0.50, 0.50, 0.49))
sign = material("说明牌", (0.42, 0.44, 0.47))
lens = material("透镜", (0.55, 0.62, 0.60))
paving = material("石板地面", (0.36, 0.32, 0.25))
stones = [material("墙石", (0.185, 0.163, 0.135)), material("浅色的墙石", (0.24, 0.213, 0.178)), material("深色的墙石", (0.14, 0.123, 0.102))]
post = material("路标的立柱", (0.10, 0.10, 0.095))
yellow = material("路标的黄漆", (0.62, 0.33, 0.02))


def octagon(apothem):
    return apothem / np.cos(np.pi / 8)


def wall(part, front, holes):
    """一面墙，holes 自下而上给出 (左, 右, 底, 顶)。"""
    half, z = WALL * np.tan(np.pi / 8), SUNK
    for left, right, low, high in holes:
        if low > z:
            pane(part, front, -half, half, z, low, 1.6, WALL)
        pane(part, front, -half, left, low, high, 1.6, WALL)
        pane(part, front, right, half, low, high, 1.6, WALL)
        z = high
    pane(part, front, -half, half, z, 5.7, 1.6, WALL)


def window(front, low, high):
    """两列四行的窗。"""
    pane(panes, front, -0.238, 0.238, low, high, 1.80, 1.89)
    for u in (-0.226, 0, 0.226):
        pane(bars, front, u - 0.012, u + 0.012, low, high, 1.885, 1.905)
    for z in np.linspace(low + 0.012, high - 0.012, 5):
        pane(bars, front, -0.238, 0.238, z - 0.012, z + 0.012, 1.885, 1.903)
    pane(bars, front, -0.27, 0.27, low - 0.05, low, 1.88, 1.98)


walls, panes, bars, doors = Part(), Part(), Part(), Part()
UPPER, LOWER = (-0.238, 0.238, 3.62, 5.075), (-0.238, 0.238, 1.045, 2.486)
DOOR = (-0.458, 0.495, 0.10, 2.21)
for i, front in enumerate(FACES):
    # 四面有上窗，西南面另有门，北面只有下窗
    holes = [DOOR, UPPER] if i == 4 else [UPPER] if i % 2 == 0 else [LOWER] if i == 7 else []
    wall(walls, front, holes)
    if UPPER in holes:
        window(front, *UPPER[2:])
    if LOWER in holes:
        window(front, *LOWER[2:])
    plate(walls, front + 22.5 + 90, [(1.5, SUNK), *EDGE, (1.5, 5.665)], -0.146, 0.146)
entrance = FACES[4]
pane(doors, entrance, *DOOR, 1.80, 1.90)
walls.build("塔身与扶壁", white)
panes.build("窗", glass)

deck = Part()
facets(deck, [(0, 5.655), (3.12, 5.655), (3.12, DECK), (0, DECK)], 8, FIN)
facets(deck, [(2.34, DECK), (2.16, 6.03), (1.99, 6.17), (0, 6.17)], 16, NODE + 11.25)
deck.build("回廊与灯室的座", white)

foot = Part()
facets(foot, [(octagon(WALL + 0.17), SUNK), (octagon(WALL + 0.17), 0.10), (0, 0.10)], 8, FIN)
for i in range(8):
    plate(foot, FIN + 45 * i + 90, [(1.5, SUNK), (3.42, SUNK), (3.42, 0.103), (1.5, 0.103)], -0.30, 0.30)
foot.build("塔脚的红边", red)

# 灯室
cage = Part()
lattice(cage, LANTERN, LEVELS, 16, 0.024, NODE + 11.25)
for z in LEVELS[:3]:
    railing(cage, LANTERN, z, z, 0, (), 0.022, 16)
railing(cage, 2.11, 8.0, 8.0, 0, (), 0.016, 16)
for i in range(16):
    cage.tube(bearing(NODE + 11.25 + 22.5 * i, LANTERN, 8.0), bearing(NODE + 11.25 + 22.5 * i, 2.11, 8.0), 0.012, 4)
catwalk(cage, 1.98, 2.20, 7.03, 80, 16, 0.02)
cage.build("灯室的斜格与走道", steel)

eaves = Part()
facets(eaves, [(1.865, 9.13), (2.10, 9.19), (2.105, 9.275), (1.89, 9.385)], 16, NODE)
eaves.build("檐口", white)


boards, inside = Part(), Part()
blanked(boards, *BLANKED, 1.895, 1.915)
boards.build("遮光板", white)
# 被灯照亮的内壁：遮光板的背面与地面
blanked(inside, *BLANKED, 1.875, 1.893)
facets(inside, [(1.90, 6.172), (1.90, 6.185), (0, 6.185)], 16, NODE + 11.25)
inside.build("灯室的内壁", lining)

# 换过几次的灯：如今只是中央立柱上的一盏小灯
stand = Part()
stand.shell([(0.16, 6.18), (0.16, 6.24), (0.06, 6.26), (0.06, 7.10), (0.14, 7.12), (0.14, 7.18), (0, 7.18)], 12)
stand.build("灯座", galvanized)
optic = Part()
optic.shell([(0.11, 7.18), (0.13, 7.22), (0.13, 7.46), (0.09, 7.52), (0, 7.54)], 16)
optic.build("透镜", lens)

dome = Part()
dome.shell([(1.865, 9.13), (1.865, 9.37), (1.886, 9.37), (1.858, 9.559), (1.774, 9.785), (1.662, 10.011), (1.465, 10.266), (1.212, 10.521), (0.875, 10.759), (0.593, 10.872), (0.537, 10.918), (0.397, 11.076), (0.312, 11.229), (0.284, 11.303)], 48)
dome.shell([(0.284, 11.30), (0.40, 11.345), (0.40, 11.365), (0.33, 11.40), (0.33, 11.42)], 24)
dome.shell([(0.31, 11.41), (0.358, 11.511), (0.383, 11.62), (0.383, 11.709), (0.345, 11.90), (0.232, 12.035), (0.09, 12.09), (0.03, 12.10), (0.03, 12.28)], 24)


for i in range(8):
    loop(dome, FIN + 22.5 + 45 * i, 1.64, 10.04)
for r, z in ((1.795, 9.74), (1.42, 10.31), (1.12, 10.59)):
    loop(dome, LADDER - 8, r, z)
# 通风罩与风标随风转动，按 2009 年照片中的方向
LEE = 270
plate(dome, LEE + 90, [(0.30, 11.46), (0.57, 11.44), (0.66, 11.83), (0.25, 11.93)], -0.17, 0.17)
dome.tube(bearing(LEE, 0.50, 12.10), bearing(LEE + 180, 0.20, 12.22), 0.016, 5)
plate(dome, LEE + 90, [(0.16, 12.00), (0.53, 11.95), (0.45, 12.09), (0.56, 12.22), (0.18, 12.15)], -0.01, 0.01)
dome.tube(bearing(LEE + 180, 0.16, 12.21), bearing(LEE + 180, 0.33, 12.23), 0.035, 6)
dome.build("圆顶、通风球与风标", copper)

rails = Part()
corners = [bearing(FIN + 45 * i, 2.86, 0) for i in range(8)]
south = outward(FACES[3])
across = outward(FACES[3] - 90)


def at(spot, z):
    spot = spot.copy()
    spot.z = z
    return spot


# 南面让出爬梯的开口
gate = [south * 2.86 * np.cos(np.pi / 8) + across * u for u in (0.30, -0.30)]
for spot in (*corners, *gate):
    rails.tube(at(spot, DECK), at(spot, 7.0), 0.025, 6)
sides = [(corners[i], corners[(i + 1) % 8]) for i in range(8) if i != 3]
for start, end in (*sides, (corners[3], gate[1]), (gate[0], corners[4])):
    for z in (6.67, 7.0):
        rails.tube(at(start, z), at(end, z), 0.019, 5, cap=False)


# 塔外的爬梯靠在回廊的边上，下端离墙一米多，以横木撑开
ladder(rails, at(south * 3.43, 3.36), at(south * 2.86, 6.35), across, 0.15, 12)
for u in (-0.15, 0.15):
    hoop = [(2.86, 6.30), (2.84, 6.86), (2.72, 6.97), (2.59, 6.88), (2.56, DECK)]
    points = [at(south * r + across * u, z) for r, z in hoop]
    for p, q in zip(points, points[1:]):
        rails.tube(p, q, 0.018, 5)
    rails.tube(at(south * 1.90 + across * u, 3.31), at(south * 3.45 + across * u, 3.33), 0.024, 6)
rails.tube(at(south * 3.45 - across * 0.30, 3.35), at(south * 3.45 + across * 0.30, 3.35), 0.045, 6)
ladder(rails, at(outward(LADDER) * 2.17, DECK), at(outward(LADDER) * 2.15, 9.25), outward(LADDER - 90), 0.17, 11)
# 太阳能板的支架
north = FACES[7]
for u in (-0.72, 0.72):
    aside = outward(north - 90) * u
    rails.tube(bearing(north, 1.90, 4.66) + aside, bearing(north, 3.60, 4.66) + aside, 0.03, 5)
    rails.tube(bearing(north, 1.90, 4.42) + aside, bearing(north, 3.30, 5.30) + aside, 0.022, 5)
rails.tube(bearing(north, 3.45, 4.62) + outward(north - 90) * -1.1, bearing(north, 3.45, 4.62) + outward(north - 90) * 1.1, 0.03, 5)
rails.tube(bearing(74, 1.80, 9.80), bearing(74, 1.70, 10.95), 0.013, 5)
rails.tube(bearing(74, 1.62, 10.05), bearing(74, 1.80, 10.02), 0.012, 4)
rails.build("栏杆、爬梯与支架", galvanized)

solar, rims, backs = Part(), Part(), Part()


def panel(front, upper, lower, left, right, columns, rows):
    """斜置的太阳能板，upper 与 lower 为上下两边离轴的距离与高度。"""
    normal_r, normal_z = upper[1] - lower[1], lower[0] - upper[0]
    size = np.hypot(normal_r, normal_z)
    for part, inset, lift, thick in ((rims, 0, 0, 0.035), (solar, 0.025, 0.004, 0.02), (backs, 0.025, -0.02, 0.018)):
        for c in range(columns):
            for r in range(rows):
                u0, u1 = (left + (right - left) * (c + e) / columns for e in (0, 1))
                t0, t1 = r / rows, (r + 1) / rows
                u0, u1, t0, t1 = u0 + inset, u1 - inset, t0 + inset * rows / 3, t1 - inset * rows / 3
                k = len(part.v)
                for sink in (lift, lift - thick):
                    for u, t in ((u0, t0), (u1, t0), (u1, t1), (u0, t1)):
                        ahead = lower[0] + (upper[0] - lower[0]) * t + sink * normal_r / size
                        z = lower[1] + (upper[1] - lower[1]) * t + sink * normal_z / size
                        part.v.append(bearing(front, ahead, z) + outward(front - 90) * u)
                part.face(k, k + 1, k + 2, k + 3)
                part.face(k + 7, k + 6, k + 5, k + 4)
                for i in range(4):
                    j = (i + 1) % 4
                    part.face(k + j, k + i, k + i + 4, k + j + 4)


panel(north, (2.90, 6.20), (3.62, 4.67), -1.22, 1.22, 2, 3)
for turn in (-57, -12, 12, 57):
    panel(north + turn, (2.02, 7.30), (2.28, 7.07), -0.45, 0.45, 1, 1)
solar.build("太阳能板", cells)
rims.build("太阳能板的边框", frame)
backs.build("太阳能板的背面", material("太阳能板的背面", (0.16, 0.115, 0.085)))

# 回廊西北角的备用灯
spare = Part()
spare.tube(bearing(321.7, 2.75, DECK), bearing(321.7, 3.27, 6.26), 0.05, 6)
spare.shell([(0.11, 6.26), (0.11, 6.36), (0.09, 6.40), (0.085, 6.72), (0.04, 6.90), (0, 6.94)], 12)
for k in range(len(spare.v) - 72, len(spare.v)):
    spare.v[k] = spare.v[k] + bearing(321.7, 3.27, 0)
spare.build("备用灯", door)

pane(bars, entrance, -0.60, 0.60, 2.373, 2.966, 1.94, 1.962)
bars.build("窗框", door)
doors.build("塔门", door)
plaque = Part()
pane(plaque, entrance, -0.55, 0.55, 2.41, 2.93, 1.955, 1.968)
pane(plaque, entrance, -0.20, 0.10, 1.36, 1.62, 1.895, 1.908)
plaque.build("说明牌", sign)

# 石板铺的观景台：朝西北略微低下去，四周有一道矮石墙。位置取自点云，东侧的墙是后来加的，由 2026 年的照片得出
EAST = [(4.1, -4.2), (4.8, -2.4), (5.1, -0.5), (4.8, 1.7), (4.1, 4.4), (2.7, 8.0), (1.3, 11.5), (-0.3, 14.6)]
WEST = [(-2.3, 17.4), (-4.6, 19.0), (-7.4, 19.5), (-10.0, 19.2), (-12.2, 17.9), (-14.4, 16.2), (-15.9, 14.2), (-15.6, 12.7), (-13.2, 10.0), (-10.2, 4.3), (-7.7, -1.0), (-6.2, -5.0), (-5.6, -7.4)]


def ground(east, north):
    return -0.015 + 0.0066 * east - 0.0105 * north


floor = Part()
rim = [outward(90) * e + outward(0) * n for e, n in [*EAST, *WEST, (-2.0, -7.4), (2.0, -6.6)]]
# 实际北端低 0.2 m；地形按塔脚的海拔抬平，石板也随之画平，略高一点才不被草地盖住
prism(floor, rim, -0.9, 0.05)
floor.build("观景台", paving)

chance = np.random.default_rng(34)
courses = [Part() for _ in stones]
route = np.array([*EAST, *WEST])
steps = np.hypot(*np.diff(route, axis=0).T)
along = np.concatenate([[0], np.cumsum(steps)])
turned = along[len(EAST) - 1]
for course in range(3):
    s = chance.uniform(0, 0.3)
    while s < along[-1]:
        # 东侧的墙矮一层
        long, tall = chance.uniform(0.30, 0.56), 0.225 if s > turned else 0.165
        middle = np.array([np.interp(s, along, route[:, k]) for k in range(2)])
        i = min(np.searchsorted(along, s, "right") - 1, len(steps) - 1)
        ahead = (route[i + 1] - route[i]) / steps[i]
        aside = np.array([-ahead[1], ahead[0]])
        low = ground(*middle) + course * tall - (0.35 if course == 0 else 0.02)
        high = ground(*middle) + (course + 1) * tall + chance.uniform(-0.03, 0.03 + 0.09 * (course == 2))
        part = courses[chance.choice(3, p=(0.5, 0.25, 0.25))]
        k = len(part.v)
        for z in (low, high):
            for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                spot = middle + ahead * (u * long / 2 + chance.uniform(-0.05, 0.05)) + aside * (w * (0.25 - 0.02 * course) + chance.uniform(-0.05, 0.05))
                corner = outward(90) * spot[0] + outward(0) * spot[1]
                corner.z = z + chance.uniform(-0.03, 0.03)
                part.v.append(corner)
        part.face(k + 3, k + 2, k + 1, k)
        part.face(k + 4, k + 5, k + 6, k + 7)
        for i in range(4):
            j = (i + 1) % 4
            part.face(k + i, k + j, k + j + 4, k + i + 4)
        s += long * 0.92
for part, tone in zip(courses, stones):
    part.build("石墙 · " + tone.name, tone)

# 路标：木牌朝向各地，方位按大圆算得，高低取自照片
SIGNPOST = outward(90) * -7.7 + outward(0) * 12.5
SIGNPOST.z = ground(SIGNPOST.x, SIGNPOST.y)
column = Part()
column.block(SIGNPOST, (0.8, 0.6), 0.14, 0.14, SIGNPOST.z - 0.5, SIGNPOST.z + 3.9)
column.build("路标的立柱", post)
arms = Part()
PLACES = [(0, 3.72, 1.0), (31, 3.50, 1.0), (46, 3.18, 1.08), (2, 2.86, 1.08), (180, 3.52, 0.85), (342, 2.74, 0.75), (257, 2.52, 0.85), (331, 2.62, 0.8), (187, 2.30, 0.75)]
for toward, z, long in PLACES:
    outline = [(0.08, z - 0.11), (long - 0.22, z - 0.11), (long, z - 0.05), (long, z + 0.05), (long - 0.22, z + 0.11), (0.08, z + 0.11)]
    k = len(arms.v)
    plate(arms, toward + 90, outline, -0.015, 0.015)
    for i in range(k, len(arms.v)):
        arms.v[i] = arms.v[i] + SIGNPOST
arms.build("路标的牌子", yellow)

export_model("cape-reinga-lighthouse", "雷因格角灯塔", 12.28)
