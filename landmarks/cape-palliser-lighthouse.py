"""帕利瑟角灯塔：没有找到设计图，各部的尺寸与方位由七张照片联合求得。原点在塔轴与平台的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, blanked, bracket, facets, knob, ladder, lattice, loop, plate, sweep, upright

SUNK = -0.8
# 四列窗正对四方，门在北面那一列的下方；每列上下各一扇
WINDOWS, SASHES = (1, 90, 180, 270), (5.21, 8.68)
DOOR = 1.5
# 混凝土裙座顶与各色带的边界，自下而上：红、白、红，再上为白
SKIRT = 2.63
BANDS = (SKIRT, 4.37, 7.86, 10.17)
FLOOR, RAIL, EDGE = 11.33, 12.33, 2.575
# 灯室十二边，两排三角格，上下两圈结点在 NODE，中间一圈错开半格
LANTERN, NODE = 1.47, 15
LEVELS = (13.06, 14.19, 15.32)
WALK, RIM = 13.14, 1.98
# 朝陆地的一侧以白板遮住，取上下两圈与中间一圈的首末结点
BLANKED = LEVELS, 30, (NODE + 270, NODE + 390), (NODE + 285, NODE + 405)
LADDER, PANEL, BEACON, ROD = 51, 24, 184, 101
# 通风球上的风标随风转动，按 2011 年照片中的方向
LEE = 242

white = material("白漆", (0.78, 0.78, 0.76))
concrete = material("裙座的白漆", (0.74, 0.74, 0.72))
seam = material("白漆上的板缝", (0.66, 0.66, 0.635))
trim = material("窗框的白漆", (0.70, 0.70, 0.68))
lining = material("内壁的白漆", (0.68, 0.68, 0.66))
red = material("红漆", (0.56, 0.028, 0.026))
crimson = material("红漆上的板缝", (0.40, 0.022, 0.02))
glass = material("窗上的毛玻璃", (0.20, 0.215, 0.21))
steel = material("灯室的深绿漆钢架", (0.035, 0.05, 0.045))
copper = material("圆顶的深褐漆", (0.055, 0.05, 0.043))
verdigris = material("生绿锈的铁环", (0.06, 0.14, 0.115))
lens = material("透镜", (0.42, 0.50, 0.42))
bronze = material("透镜的铜框", (0.10, 0.085, 0.05))
rust = material("褪色的爬梯", (0.36, 0.33, 0.28))
cells = material("太阳能板", (0.018, 0.022, 0.045))
lamp = material("备用灯的灯罩", (0.60, 0.62, 0.62))
dark = material("暗处", (0.03, 0.032, 0.03))


def wall(z):
    """塔身外缘：由裙座收到上红带的顶，再以直筒接上回廊与灯室的座。"""
    return float(np.interp(z, (SKIRT, 10.17, FLOOR, WALK), (2.195, 1.755, 1.68, 1.63)))


# 塔身各段，按色带分开
heights = [*BANDS, WALK]
bands = {"塔身的红带": (red, (0, 2)), "塔身": (white, (1, 3))}
for name, (paint, spans) in bands.items():
    part = Part()
    for n in spans:
        low, high = heights[n], heights[n + 1]
        part.shell([(wall(z), z) for z in np.linspace(low, high, 3).tolist()], 72)
    part.build(name, paint)

# 塔身底部的一圈凸缘与各层铸铁板的横缝；竖缝逐层对齐
joints, scars = Part(), Part()
for z in (3.03, 2.91):
    scars.hoop(wall(z) + 0.014, z, 0.028, 0.03, 72)
for z in (6.12, 9.59):
    (joints if z < BANDS[2] else scars).hoop(wall(z) + 0.004, z, 0.018, 0.05, 72)
for i in range(8):
    a = 33 + 45 * i
    for n, (low, high) in enumerate(zip(BANDS, BANDS[1:])):
        part = scars if n % 2 == 0 else joints
        side = outward(a - 90) * 0.007
        k = len(part.v)
        for z, w in ((low, 1), (low, -1), (high, -1), (high, 1)):
            part.v.append(bearing(a, wall(z) + 0.004, z) - side * w)
        part.face(k, k + 1, k + 2, k + 3)
joints.build("白带的板缝", seam)
scars.build("红带的板缝与凸缘", crimson)

# 混凝土裙座：门洞两侧以外是整圈，门洞上方另补一段
HALF, LINTEL, LEAF, DEPTH = 0.50, 2.17, 0.457, 2.0
PROFILE = [(2.66, 0.03), (2.51, 2.33), (2.47, 2.47), (2.38, 2.56), (2.19, SKIRT)]
skirt = Part()
gap = np.degrees(np.arcsin(HALF / 2.6))
ring = [(1.9, SUNK), (2.68, SUNK), *PROFILE, (1.9, SKIRT)]
sweep(skirt, ring, DOOR + gap, DOOR + 360 - gap, 68)
above = float(np.interp(LINTEL, (0.03, 2.33), (2.66, 2.51)))
sweep(skirt, [(1.9, LINTEL), (above, LINTEL), *PROFILE[1:], (1.9, SKIRT)], DOOR - gap, DOOR + gap, 6)
# 门洞的侧壁平行，两只上角是斜的
for side in (-1, 1):
    corner = [(side * (HALF + 0.02), LINTEL + 0.01), (side * (HALF - 0.13), LINTEL + 0.01), (side * (HALF + 0.02), LINTEL - 0.12)]
    plate(skirt, DOOR, corner if side > 0 else corner[::-1], DEPTH, 2.505)
    plate(skirt, DOOR, [(min(side * LEAF, side * 0.56), 0.0), (max(side * LEAF, side * 0.56), 0.0), (max(side * LEAF, side * 0.56), LINTEL + 0.01), (min(side * LEAF, side * 0.56), LINTEL + 0.01)], DEPTH - 0.05, DEPTH + 0.02)
plate(skirt, DOOR, [(-0.56, 2.07), (0.56, 2.07), (0.56, LINTEL + 0.02), (-0.56, LINTEL + 0.02)], DEPTH - 0.05, DEPTH + 0.02)
skirt.build("混凝土裙座", concrete)
splash = Part()
splash.shell([(3.0, SUNK), (3.0, 0.0), (2.80, 0.035), (2.60, 0.05), (1.8, 0.055)], 60)
splash.build("裙座的脚缘", concrete)
doors, notice = Part(), Part()
for left, right in ((-LEAF, -0.008), (0.008, LEAF)):
    plate(doors, DOOR, [(left, 0.07), (right, 0.07), (right, 2.07), (left, 2.07)], DEPTH - 0.05, DEPTH)
doors.build("门", red)
plate(notice, DOOR, [(-0.43, 1.12), (-0.09, 1.12), (-0.09, 1.38), (-0.43, 1.38)], DEPTH, DEPTH + 0.008)
plate(notice, DOOR, [(-0.43, 1.45), (0.0, 1.45), (0.0, 1.64), (-0.43, 1.64)], DEPTH, DEPTH + 0.008)
notice.build("门上的告示", trim)
latch = Part()
plate(latch, DOOR, [(-0.01, 2.0), (0.01, 2.0), (0.01, 0.07), (-0.01, 0.07)][::-1], DEPTH - 0.04, DEPTH - 0.004)
for z in (1.02, 1.40):
    plate(latch, DOOR, [(-0.07, z - 0.04), (0.11, z - 0.04), (0.11, z + 0.04), (-0.07, z + 0.04)], DEPTH, DEPTH + 0.04)
latch.build("门缝与门闩", dark)

frames, panes = Part(), Part()
for front in WINDOWS:
    for middle in SASHES:
        low, high = middle - 0.42, middle + 0.42
        upright(panes, front, -0.19, 0.19, low, high, -0.2, 0.025, wall)
        for left, right in ((-0.255, -0.185), (0.185, 0.255)):
            upright(frames, front, left, right, low - 0.07, high + 0.07, -0.2, 0.05, wall)
        for z0, z1 in ((high, high + 0.07), (low - 0.07, low)):
            upright(frames, front, -0.255, 0.255, z0, z1, -0.2, 0.05, wall)
        # 窗上挡水的檐
        upright(frames, front, -0.33, 0.33, high + 0.09, high + 0.115, -0.2, 0.13, wall)
frames.build("窗框与窗檐", trim)
panes.build("窗", glass)

# 回廊：十六道托架，托架与立柱同位
gallery, grating = Part(), Part()
POSTS, FIRST = 16, 12.2
for i in range(POSTS):
    a = FIRST + 360 / POSTS * i
    bracket(gallery, a, 1.76, EDGE, FLOOR, 10.27, 0.80, 0.95, 0.14)
    gallery.tube(bearing(a, EDGE, FLOOR - 0.13), bearing(a, EDGE, RAIL + 0.04), 0.028, 6)
    for z in (FLOOR - 0.16, RAIL + 0.07):
        knob(gallery, a, EDGE, z, 0.045)
    for j in range(1, 7):
        b = a + 360 / POSTS * j / 7
        gallery.tube(bearing(b, EDGE, FLOOR + 0.12), bearing(b, EDGE, RAIL), 0.010, 4, cap=False)
for z, thick in ((FLOOR + 0.12, 0.016), (RAIL, 0.022)):
    for i in range(64):
        gallery.tube(bearing(5.625 * i, EDGE, z), bearing(5.625 * (i + 1), EDGE, z), thick, 5, cap=False)
gallery.build("回廊的托架与栏杆", white)
# 镂空的格板，从下面看得见天
for r in np.linspace(1.76, EDGE - 0.05, 13):
    grating.hoop(r + 0.018, FLOOR, 0.02, 0.036, 48)
grating.hoop(EDGE + 0.02, FLOOR - 0.01, 0.085, 0.03, 64)
grating.build("回廊的格板", white)

# 灯室外供擦玻璃时站立的一圈格板，由二十道斜撑托着
walk = Part()
for r in np.linspace(1.66, RIM - 0.06, 6):
    walk.hoop(r + 0.018, WALK, 0.02, 0.034, 48)
walk.hoop(RIM, WALK + 0.01, 0.075, 0.03, 64)
for i in range(20):
    a = 16.5 + 18 * i
    plate(walk, a - 90, [(1.60, WALK - 0.72), (1.66, WALK - 0.72), (1.74, WALK - 0.36), (RIM - 0.03, WALK - 0.05), (1.60, WALK - 0.02)][::1], -0.014, 0.014)
walk.shell([(1.63, WALK - 0.02), (1.56, WALK), (0, WALK)], 48)
walk.build("灯室外的格板", white)
# 通往回廊的小门
hatch, slit = Part(), Part()
plate(slit, 3.5, [(-0.37, FLOOR + 0.03), (0.37, FLOOR + 0.03), (0.37, 12.93), (-0.37, 12.93)], 1.56, 1.655)
slit.build("小门的门缝", seam)
plate(hatch, 3.5, [(-0.34, FLOOR + 0.05), (0.34, FLOOR + 0.05), (0.34, 12.90), (-0.34, 12.90)], 1.56, 1.675)
hatch.build("通往回廊的小门", trim)

cage = Part()
lattice(cage, LANTERN, LEVELS, 12, 0.020, NODE)
for z, turn in zip(LEVELS, (0, 15, 0)):
    for i in range(12):
        a = NODE + turn + 30 * i
        cage.tube(bearing(a, LANTERN, z), bearing(a + 30, LANTERN, z), 0.024, 6, cap=False)
# 中间一圈外面的扶手
for i in range(12):
    a = NODE + 15 + 30 * i
    cage.tube(bearing(a, LANTERN + 0.13, LEVELS[1]), bearing(a + 30, LANTERN + 0.13, LEVELS[1]), 0.012, 5, cap=False)
    cage.tube(bearing(a, LANTERN, LEVELS[1]), bearing(a, LANTERN + 0.13, LEVELS[1]), 0.012, 4)
cage.build("灯室的钢架", steel)

shades, inside = Part(), Part()
blanked(shades, *BLANKED, LANTERN - 0.02, LANTERN)
shades.build("遮光板", white)
# 被灯照亮的内壁：遮光板的背面与地面
blanked(inside, *BLANKED, LANTERN - 0.04, LANTERN - 0.022)
inside.shell([(1.42, WALK + 0.002), (1.42, WALK + 0.02), (0, WALK + 0.02)], 24)
inside.build("灯室的内壁", lining)
SPRING = 15.36
ceiling = Part()
ceiling.shell([(0, SPRING - 0.02), (1.46, SPRING - 0.02), (1.46, SPRING), (0, SPRING)], 24)
ceiling.build("灯室的顶棚", dark)

# 透镜：1897 年的二等透镜，由铜框分成几面
optic, ribs = Part(), Part()
barrel = [(0.40, 0.12), (0.62, 0.42), (0.72, 0.80), (0.72, 1.20), (0.62, 1.55), (0.40, 1.85), (0, 1.88)]
optic.shell([(r, WALK + z) for r, z in barrel], 24)
optic.build("透镜", lens)
for i in range(9):
    for (r0, z0), (r1, z1) in zip(barrel, barrel[1:-1]):
        ribs.tube(bearing(40 * i, r0 + 0.01, WALK + z0), bearing(40 * i, r1 + 0.01, WALK + z1), 0.02, 4, cap=False)
ribs.shell([(0.45, WALK + 0.02), (0.45, WALK + 0.12), (0, WALK + 0.12)], 24)
for r, z in barrel[1:5]:
    ribs.hoop(r + 0.015, WALK + z, 0.03, 0.03, 24)
ribs.build("透镜的铜框", bronze)

# 圆顶：檐口十二边，内侧刷白
soffit = Part()
facets(soffit, [(LANTERN, SPRING - 0.05), (1.56, SPRING - 0.02), (1.565, SPRING + 0.02)], 12, NODE)
soffit.build("檐口的白边", white)
dome = Part()
facets(dome, [(1.565, SPRING + 0.02), (1.59, SPRING + 0.03), (1.59, SPRING + 0.08), (1.43, SPRING + 0.14)], 12, NODE)
CROWN = [(1.43, 0.13), (1.38, 0.28), (1.28, 0.50), (1.13, 0.71), (0.90, 0.91), (0.62, 1.05), (0.33, 1.12), (0.13, 1.13), (0.12, 1.42), (0, 1.42)]
dome.shell([(r, SPRING + z) for r, z in CROWN], 48)
dome.build("圆顶", copper)
hoops = Part()
for i in range(12):
    loop(hoops, 30 * i, 1.22, SPRING + 0.60, 0.075)
for z, r, sides in ((0.90, 0.92, (-8, 8)), (1.06, 0.60, (0, 90, 180, 270))):
    for side in sides:
        loop(hoops, LADDER + side, r, SPRING + z, 0.075)
rod = bearing(ROD, 0.67, SPRING + 1.0)
tip = bearing(ROD, 0.67, 18.02)
hoops.tube(rod, tip, 0.014, 5)
for side in (-1, 1):
    hoops.tube(tip, tip + outward(0) * 0.10 * side + bearing(0, 0, 0.20), 0.008, 4)
hoops.tube(bearing(ROD, 0.67, 17.45), bearing(ROD, 0.18, 16.65), 0.011, 4)
hoops.build("圆顶上的铁环与避雷针", verdigris)
BALL = 17.17
cowl = Part()
cowl.shell([(0, BALL - 0.24), (0.13, BALL - 0.20), (0.21, BALL - 0.10), (0.235, BALL), (0.21, BALL + 0.11), (0.13, BALL + 0.20), (0, BALL + 0.24)], 20)
plate(cowl, LEE, [(-0.12, BALL - 0.12), (0.12, BALL - 0.12), (0.12, BALL + 0.12), (-0.12, BALL + 0.12)], 0.12, 0.33)
cowl.build("通风球", white)
vane = Part()
plate(vane, LEE - 90, [(-0.10, BALL + 0.24), (0.50, BALL + 0.24), (0.50, BALL + 0.28), (-0.10, BALL + 0.28)], -0.025, 0.025)
plate(vane, LEE - 90, [(0.36, BALL + 0.16), (0.74, BALL + 0.12), (0.74, BALL + 0.38), (0.36, BALL + 0.32)], -0.012, 0.012)
vane.build("风标", red)

# 由回廊登上圆顶的直梯
steps = Part()
ladder(steps, bearing(LADDER, 2.16, FLOOR + 0.02), bearing(LADDER, 1.62, SPRING + 0.12), outward(LADDER - 90), 0.16, 14)
steps.build("爬梯", rust)
fittings = Part()
fittings.tube(bearing(BEACON, EDGE + 0.08, FLOOR), bearing(BEACON, EDGE + 0.08, RAIL + 0.08), 0.05, 8)
knob(fittings, BEACON, EDGE + 0.08, RAIL + 0.10, 0.10)
# 由回廊沿塔身外侧绕下来的电缆，跨过裙座的顶再贴着墙落地
cable = [bearing(100 + 4 * t, wall(z) + 0.03, z) for t, z in zip(np.linspace(0, 1, 7), np.linspace(10.2, 3.2, 7))]
cable += [bearing(104, 2.54, 2.42), bearing(104, 2.69, 0.0)]
for p, q in zip(cable, cable[1:]):
    fittings.tube(p, q, 0.016, 4, cap=False)
fittings.build("灯架与电缆", white)
beacon = Part()
k = len(beacon.v)
beacon.shell([(0.10, RAIL + 0.16), (0.15, RAIL + 0.24), (0.15, RAIL + 0.46), (0.08, RAIL + 0.60), (0, RAIL + 0.63)], 10)
for v in range(k, len(beacon.v)):
    beacon.v[v] = beacon.v[v] + bearing(BEACON, EDGE + 0.08, 0)
beacon.build("备用灯", lamp)
solar = Part()
for lift in (0, 0.03):
    for u, r, z in ((-0.33, 1.98, 0.10), (0.33, 1.98, 0.10), (0.33, 1.76, 0.36), (-0.33, 1.76, 0.36)):
        solar.v.append(bearing(PANEL, r + lift * 0.8, WALK + z + lift * 0.6) + outward(PANEL - 90) * u)
solar.face(3, 2, 1, 0)
solar.face(4, 5, 6, 7)
for i in range(4):
    j = (i + 1) % 4
    solar.face(i, j, j + 4, i + 4)
solar.build("太阳能板", cells)
crate = Part()
crate.block(bearing(166, 2.20, 0), outward(166), 0.46, 0.36, FLOOR - 0.36, FLOOR - 0.12)
crate.build("回廊下的箱子", dark)

export_model("cape-palliser-lighthouse", "帕利瑟角灯塔", 18.22)
