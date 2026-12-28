"""纳盖特角灯塔：各处尺寸由五张照片联合求解，并以激光点云的标高约束。原点在塔轴与地面的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, blanked, facets, ladder, loop, pane, plate, prism, railing

SUNK = -1.6
# 附属小屋自塔身伸向西北，屋脊的走向
AXIS = 300.7
# 灯室十六边，斜格每层的结点错开半格；座上与中间一圈结点在 NODE，走道与檐口下的在 NODE + STEP / 2
LANTERN, NODE, STEP = 1.965, 0.5, 22.5
LEVELS = (3.68, 4.575, 5.587, 6.80)
# 朝陆地的一侧以白板遮住：偶数层、奇数层首末两个结点
SHADED = (NODE + 11 * STEP, NODE + 16 * STEP), (NODE + 10.5 * STEP, NODE + 16.5 * STEP)
# 由塔沿登上圆顶的直梯
LADDER = 37.7

white = material("白漆", (0.78, 0.78, 0.76))
trim = material("檐口与窗框的白漆", (0.70, 0.70, 0.67))
lining = material("内壁的白漆", (0.68, 0.68, 0.66))
iron = material("白铁皮屋顶", (0.72, 0.71, 0.68))
steel = material("深色钢管", (0.055, 0.06, 0.05))
grating = material("走道的格板", (0.17, 0.175, 0.16))
copper = material("生绿锈的铜皮", (0.125, 0.135, 0.11))
bronze = material("深色的铜皮", (0.07, 0.062, 0.052))
lens = material("透镜", (0.42, 0.50, 0.42))
wood = material("旧木梯", (0.34, 0.27, 0.17))
concrete = material("台地的混凝土", (0.33, 0.31, 0.27))
rusted = material("生锈的铁箱", (0.46, 0.41, 0.34))
timber = material("栏杆的木料", (0.13, 0.105, 0.08))
cells = material("太阳能板", (0.018, 0.022, 0.045))


def spot(along, aside, z):
    """小屋的坐标：沿屋脊离塔轴的距离、向东北偏出的距离、高度。"""
    return bearing(AXIS, along, z) + outward(AXIS + 90) * aside


def solid(part, low, high):
    """上下两圈角点对应的柱体，俯视为逆时针。"""
    k, m = len(part.v), len(low)
    part.v.extend([*low, *high])
    part.face(*reversed(range(k, k + m)))
    part.face(*range(k + m, k + 2 * m))
    for i in range(m):
        j = (i + 1) % m
        part.face(k + i, k + j, k + j + m, k + i + m)


def slab(part, near, far, right, left, low, high):
    """与小屋平行的方块，right 与 left 为向东北偏出的距离，right 较小。"""
    around = [(near, right), (near, left), (far, left), (far, right)]
    solid(part, *([spot(a, b, z) for a, b in around] for z in (low, high)))


# 塔身：抹过灰的乱石墙，表面略有起伏
walls = Part()
chance = np.random.default_rng(1870)
rows, columns = np.linspace(0.34, 3.13, 17), 72
for z in rows:
    walls.v.extend(bearing(-360 / columns * i, 2.53 + (chance.normal(0, 0.011) if z < 3 else 0), z) for i in range(columns))
for t in range(len(rows) - 1):
    for i in range(columns):
        j = (i + 1) % columns
        walls.face(t * columns + i, t * columns + j, (t + 1) * columns + j, (t + 1) * columns + i, smooth=True)
walls.shell([(2.63, SUNK), (2.63, 0.27), (2.60, 0.32), (2.50, 0.345)], 64)
walls.shell([(2.50, 3.12), (2.565, 3.145), (2.575, 3.47), (2.55, 3.54), (2.46, 3.58), (LANTERN + 0.03, LEVELS[0]), (0, LEVELS[0])], 64)

# 小屋
WALL, HALF = 9.05, 2.52
slab(walls, 0, WALL, -HALF, HALF, SUNK, 2.40)
slab(walls, 0, WALL + 0.04, -HALF - 0.04, HALF + 0.04, SUNK, 0.32)
# 西北墙正中的扶壁，下宽上窄
solid(walls, [spot(a, b, SUNK) for a, b in ((WALL - 0.1, -0.33), (WALL - 0.1, 0.66), (WALL + 0.42, 0.66), (WALL + 0.42, -0.33))], [spot(a, b, 2.08) for a, b in ((WALL - 0.1, -0.12), (WALL - 0.1, 0.38), (WALL + 0.16, 0.38), (WALL + 0.16, -0.12))])
walls.build("塔身与小屋", white)

eaves = Part()
slab(eaves, 0, 9.32, -2.82, 2.82, 2.34, 2.44)
rim = [spot(0, -2.87, 2.42), spot(9.38, -2.87, 2.42), spot(9.38, 2.87, 2.42), spot(0, 2.87, 2.42)]
for p, q in zip(rim, rim[1:]):
    eaves.tube(p, q, 0.055, 6)
eaves.tube(spot(WALL + 0.06, -1.34, 2.36), spot(WALL + 0.06, -1.34, 0), 0.042, 6)
# 屋檐正中的一只圆形灯具，与塔沿上垂下的旧灯
eaves.tube(spot(9.30, 0.11, 2.50), spot(9.44, 0.11, 2.50), 0.165, 16)
for p, q in zip([(2.50, 3.42), (2.70, 3.50), (2.80, 3.46), (2.82, 3.28)], [(2.70, 3.50), (2.80, 3.46), (2.82, 3.28)]):
    eaves.tube(bearing(295, *p), bearing(295, *q), 0.025, 6)
k = len(eaves.v)
eaves.shell([(0.15, 3.05), (0.03, 3.28)], 12)
for i in range(k, len(eaves.v)):
    eaves.v[i] = eaves.v[i] + bearing(295, 2.82, 0)

# 灯室的檐口
facets(eaves, [(1.94, 6.74), (2.03, 6.765), (2.12, 6.83), (2.165, 6.855), (2.165, 6.875), (1.92, 6.905)], 16, NODE + STEP / 2)
eaves.build("檐口、檐沟与旧灯", trim)

# 四坡顶的西北半边；波纹沿坡面向下，凸凹相间
roof = Part()
RIDGE, HIP, EAVE, END, SIDE = 3.215, 6.5, 2.465, 9.37, 2.86
PITCH = (RIDGE - EAVE) / SIDE


def corrugated(places, foot, top):
    """一面坡：places 为沿檐的位置，foot 与 top 给出每一处檐边与坡顶的点。"""
    for n, (a, b) in enumerate(zip(places, places[1:])):
        lift = (0.012, -0.012) if n % 2 else (-0.012, 0.012)
        k = len(roof.v)
        for at, z in ((foot(a), lift[0]), (foot(b), lift[1]), (top(b), lift[1]), (top(a), lift[0])):
            at.z += z
            roof.v.append(at)
        roof.face(k, k + 1, k + 2, k + 3)


def crest(along):
    return SIDE * min(1, max(0, (END - along) / (END - HIP)))


sides = np.linspace(0, END, 125)
corrugated(sides, lambda a: spot(a, SIDE, EAVE), lambda a: spot(a, SIDE - crest(a), EAVE + PITCH * crest(a)))
corrugated(sides[::-1], lambda a: spot(a, -SIDE, EAVE), lambda a: spot(a, crest(a) - SIDE, EAVE + PITCH * crest(a)))
corrugated(np.linspace(SIDE, -SIDE, 77), lambda b: spot(END, b, EAVE), lambda b: spot(END - (END - HIP) * (1 - abs(b) / SIDE), b, EAVE + PITCH * (SIDE - abs(b))))
top = spot(HIP, 0, RIDGE)
for end in (spot(1.5, 0, RIDGE), spot(END, SIDE, EAVE), spot(END, -SIDE, EAVE)):
    roof.tube(top, end, 0.035, 6)
roof.build("小屋的屋顶", iron)

panel = Part()
corners = [spot(a, b, RIDGE - PITCH * b + 0.06) for a, b in ((3.85, 0.55), (3.85, 1.50), (5.55, 1.50), (5.55, 0.55))]
solid(panel, corners, [c + bearing(0, 0, 0.035) for c in corners])
panel.build("太阳能板", cells)

box = Part()
slab(box, WALL, WALL + 0.52, -1.75, -0.68, SUNK, 1.12)
slab(box, WALL, WALL + 0.56, -1.79, -0.64, 1.12, 1.17)
box.build("墙边的铁箱", rusted)

# 灯室：朝陆地一侧的斜杆随白板一同漆白
cage, pale = Part(), Part()
for k, (low, high) in enumerate(zip(LEVELS, LEVELS[1:])):
    for i in range(16):
        foot = NODE + (i + k / 2) * STEP
        for turn in (-STEP / 2, STEP / 2):
            hidden = (foot + turn / 2 - SHADED[1][0]) % 360 < SHADED[1][1] - SHADED[1][0]
            (pale if hidden else cage).tube(bearing(foot, LANTERN, low), bearing(foot + turn, LANTERN, high), 0.024, 5, cap=False)
HOOKED = 5.53
for i in range(16):
    a, half = NODE + i * STEP, NODE + (i + 0.5) * STEP
    # 供人扶手的一圈钢管以弯钩挂在结点上，走道以托架支在下一圈结点上
    cage.tube(bearing(a, LANTERN, LEVELS[2]), bearing(a, 2.02, 5.47), 0.018, 5)
    cage.tube(bearing(a, 2.02, 5.47), bearing(a, 2.07, HOOKED), 0.018, 5)
    cage.tube(bearing(a, 2.07, HOOKED), bearing(a + STEP, 2.07, HOOKED), 0.016, 5, cap=False)
    cage.tube(bearing(half, LANTERN, 4.55), bearing(half, 2.27, 4.55), 0.02, 5)
    cage.tube(bearing(half, LANTERN, 4.555), bearing(half + STEP, LANTERN, 4.555), 0.022, 5, cap=False)
    cage.tube(bearing(a, LANTERN, LEVELS[2]), bearing(a + STEP, LANTERN, LEVELS[2]), 0.018, 5, cap=False)
# 自檐口垂下的两根落水管
for a in (260, 352):
    for p, q in (((2.05, 6.78), (1.99, 6.58)), ((1.99, 6.58), (2.01, 3.66))):
        cage.tube(bearing(a, *p), bearing(a, *q), 0.02, 6)
cage.build("灯室的斜格与扶手", steel)
pale.build("漆白的斜格", white)
walk = Part()
facets(walk, [(2.03, 4.57), (2.285, 4.57), (2.285, 4.605), (2.03, 4.605), (2.03, 4.57)], 16, NODE + STEP / 2)
walk.build("灯室外的走道", grating)

boards, inside = Part(), Part()
blanked(boards, LEVELS, STEP, *SHADED, 1.92, 1.94)
boards.build("遮光板", white)
# 被灯照亮的内壁：遮光板的背面与地面
blanked(inside, LEVELS, STEP, *SHADED, 1.90, 1.918)
facets(inside, [(1.93, LEVELS[0] + 0.002), (1.93, LEVELS[0] + 0.015), (0, LEVELS[0] + 0.015)], 16, NODE)
inside.build("灯室的内壁", lining)

# 1870 年的大透镜仍在原处，外形取自玻璃后隐约可见的轮廓
optic = Part()
optic.shell([(0.55, 3.72), (0.78, 4.0), (0.93, 4.35), (0.955, 4.75), (0.955, 5.15), (0.90, 5.5), (0.70, 5.95), (0.46, 6.3), (0.40, 6.34), (0, 6.36)], 32)
optic.build("透镜", lens)

dome = Part()
PROFILE = [(1.94, 6.87), (1.935, 7.06), (1.865, 7.33), (1.735, 7.62), (1.545, 7.90), (1.294, 8.145), (0.981, 8.31), (0.585, 8.425)]
dome.shell(PROFILE, 48)
radius, height = zip(*PROFILE)
for i in range(12):
    loop(dome, AXIS - 1.5 + 30 * i, 1.67, 7.72)
for z in (6.94, 7.2, 7.42, 7.86, 8.08):
    loop(dome, LADDER, np.interp(z, height, radius), z)
dome.build("圆顶", copper)

crown = Part()
crown.shell([(0.585, 8.38), (0.585, 8.71), (0.64, 8.76), (0.64, 8.83), (0.54, 8.90), (0.26, 8.965)], 32)
crown.shell([(0.25, 8.94), (0.21, 9.0), (0.21, 9.12), (0.24, 9.14), (0.24, 9.17), (0.205, 9.19), (0.205, 9.31), (0.23, 9.33), (0.235, 9.42), (0.26, 9.55), (0.237, 9.67), (0.15, 9.77), (0.04, 9.80), (0.02, 9.84), (0.05, 9.90), (0, 9.98)], 24)
# 通风罩与风标随风转动，按 2008 与 2022 年照片中的方向
LEE = 205
crown.tube(bearing(LEE, 0.10, 9.56), bearing(LEE, 0.40, 9.56), 0.115, 12)
crown.tube(bearing(LEE, 0.30, 10.03), bearing(LEE + 180, 0.22, 10.03), 0.014, 5)
crown.tube(bearing(0, 0, 9.95), bearing(0, 0, 10.05), 0.014, 5)
plate(crown, LEE + 90, [(0.12, 9.97), (0.38, 9.96), (0.33, 10.03), (0.38, 10.10), (0.12, 10.09)], -0.008, 0.008)
plate(crown, LEE + 90, [(-0.28, 10.03), (-0.20, 9.96), (-0.13, 10.03), (-0.20, 10.10)], -0.008, 0.008)
# 避雷针
ROD = bearing(61, 0.49, 0)
crown.tube(ROD + bearing(0, 0, 8.86), ROD + bearing(0, 0, 10.58), 0.014, 5)
crown.tube(ROD + bearing(0, 0, 9.12), bearing(61, 0.2, 9.2), 0.008, 4)
for side in (-1, 1):
    crown.tube(ROD + bearing(0, 0, 10.42), ROD + outward(30) * 0.11 * side + bearing(0, 0, 10.52), 0.009, 4)
crown.build("通风罩、风标与避雷针", bronze)

steps = Part()
ladder(steps, bearing(LADDER, 2.55, 3.53), bearing(LADDER, 2.075, 6.77), outward(LADDER + 90), 0.17, 12)
steps.build("塔沿的直梯", wood)

# 台地与四周的栏杆，折线取自点云
RAILING = [(-8.5, 9.05), (-11.55, 3.4), (-10.9, 2.55), (-8.5, 0.7), (-4.2, -1.85), (-1.0, -3.6), (0, -3.95), (1.3, -3.6), (2.3, -2.75), (3.0, -1.7), (3.4, -0.5), (3.9, 1.1), (4.5, 3.35), (2.0, 3.9), (0, 4.05), (-1.0, 4.6), (-5.5, 7.3)]
turns = [outward(90) * e + outward(0) * n for e, n in RAILING]
terrace = Part()
prism(terrace, turns, SUNK, 0.04)
terrace.build("台地", concrete)

fence = Part()
for start, end in zip(turns, [*turns[1:], turns[0]]):
    ahead, long = (end - start).normalized(), (end - start).length
    middle = (start + end) / 2
    fence.block(middle, ahead, 0.14, long + 0.05, 1.155, 1.20)
    fence.block(middle, ahead, 0.045, long, 1.07, 1.155)
    fence.block(middle, ahead, 0.045, long, 0.10, 0.19)
    bays = max(1, round(long / 1.4))
    for i in range(bays):
        fence.block(start.lerp(end, i / bays), ahead, 0.10, 0.10, 0, 1.155)
    slats = round(long / 0.145)
    for i in range(1, slats):
        fence.block(start.lerp(end, i / slats) - ahead.cross(bearing(0, 0, 1)) * 0.03, ahead, 0.02, 0.045, 0.10, 1.155)
fence.build("台地的栏杆", timber)

export_model("nugget-point-lighthouse", "纳盖特角灯塔", 10.58)
