"""怀帕帕角灯塔：没有找到设计图，标高以 1 m 点云为准，其余由六张照片联合求得。原点在塔轴与塔脚地坪的交点。"""

from math import cos, pi, radians, sin, sqrt

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, blanked, facets, ladder, lattice, loop, pane, plate, polygon, upright
from mathutils import Vector

SUNK = -1.2
# 塔身六面，朝 0°、60°……；门在 60° 一面，太阳能板在 0° 一面，对着海的是 120° 至 240°
CORNER, DOOR, SUN, HATCH = 30, 60, 0, 120
ACROSS = cos(pi / 6)
LEDGE, SKIRT, PLINTH = 0.84, 3.15, 3.42
DECK, FASCIA, EDGE = 6.575, 6.33, 3.58
RAIL, POSTS = 7.71, 3.49
BELT, EAVES, ROOF = 8.31, 8.80, 9.10
SILL, MIDDLE, HEAD = 9.27, 10.26, 11.30
CAGE, GUTTER = 1.50, 11.43
APEX = 12.66
TOP = 13.74

white = material("白漆", (0.78, 0.78, 0.76))
shade = material("白漆上的板缝", (0.60, 0.60, 0.575))
trim = material("窗框与门框的白漆", (0.73, 0.73, 0.71))
red = material("红漆", (0.50, 0.022, 0.024))
paving = material("塔脚的水泥", (0.30, 0.27, 0.215))
glass = material("窗玻璃", (0.045, 0.055, 0.065))
screen = material("灯室的遮光板", (0.70, 0.71, 0.70))
lining = material("灯室的内壁", (0.50, 0.50, 0.48))
patina = material("铜绿的圆顶", (0.085, 0.125, 0.095))
frame = material("灯室的斜格", (0.075, 0.115, 0.095))
iron = material("铁环与避雷针", (0.05, 0.055, 0.05))
rust = material("锈迹", (0.40, 0.17, 0.05))
climb = material("生锈的爬梯", (0.36, 0.25, 0.14))
cells = material("太阳能板", (0.012, 0.016, 0.050))
lens = material("灯器", (0.42, 0.50, 0.44))


def corner(z):
    """塔身的角到轴心的距离，收分是一条直线。"""
    return 3.213 - 0.130 * z


def wall(z):
    """塔壁到轴心的距离。"""
    return corner(z) * ACROSS


def room(z):
    """回廊上小室的墙面到轴心的距离，腰线以下略为外张。"""
    return (2.05 if z > BELT else 2.08 + 0.10 * (BELT - z)) * ACROSS


def spot(front, u, z, out=0.0):
    """塔壁上的一点：u 为正对着看时偏右多少，out 为高出墙面多少。"""
    return bearing(front, wall(z) + out, z) + bearing(front - 90, u, 0)


def patch(part, front, left, right, low, high, out=0.0):
    """塔壁上的一块四边形，left 与 right 各为 (下, 上) 两端的偏右。"""
    k = len(part.v)
    part.v.extend((spot(front, left[0], low, out), spot(front, right[0], low, out), spot(front, right[1], high, out), spot(front, left[1], high, out)))
    part.face(k, k + 1, k + 2, k + 3)


def half(z):
    return corner(z) / 2


# 塔身：门洞所在的一面分成几块，其余五面是整块
LEAF, LINTEL = 0.36, 2.745
tower = Part()
polygon(tower, [(corner(LEDGE), LEDGE), (corner(FASCIA), FASCIA), (corner(DECK), DECK)], [CORNER + 360 - 60 * i for i in range(6)])
patch(tower, DOOR, (-half(LINTEL), -half(DECK)), (half(LINTEL), half(DECK)), LINTEL, DECK)
patch(tower, DOOR, (-half(LEDGE), -half(LINTEL)), (-LEAF, -LEAF), LEDGE, LINTEL)
patch(tower, DOOR, (LEAF, LEAF), (half(LEDGE), half(LINTEL)), LEDGE, LINTEL)
tower.build("塔身", white)

# 竖拼的墙板，角上各有一块宽板
seams = Part()
BOARD, LINE = 0.30, 0.005
for i in range(6):
    front = 60 * i
    for side in (-1, 1):
        low, high = side * (half(LEDGE) - BOARD), side * (half(FASCIA) - BOARD)
        patch(seams, front, (low - 0.008, high - 0.008), (low + 0.008, high + 0.008), LEDGE, FASCIA, 0.004)
    for u in np.arange(-1.05, 1.06, 0.15):
        # 竖缝到角板的斜边为止
        high = min(FASCIA, (3.213 / 2 - BOARD - abs(u)) / 0.065)
        low = 2.9 if front == DOOR and abs(u) < 0.55 else LEDGE
        if high > low + 0.1:
            patch(seams, front, (u - LINE, u - LINE), (u + LINE, u + LINE), low, high, 0.003)
seams.build("墙板的缝", shade)

# 塔脚：护板、红色的基座与门前两级台阶
skirt, plinth, apron = Part(), Part(), Part()
GAP = 0.42
facets(apron, [(4.05, SUNK), (4.05, -0.03), (3.2, 0.0)], 6, CORNER)
apron.build("塔脚的地坪", paving)
polygon(skirt, [(SKIRT, 0.24), (SKIRT, 0.77), (SKIRT + 0.09, 0.79), (SKIRT + 0.09, LEDGE), (corner(0.92), 0.92)], [CORNER + 360 - 60 * i for i in range(6)])
for left, right in ((-1, -GAP), (GAP, 1)):
    for r, low, high in ((SKIRT, 0.24, 0.79), (SKIRT + 0.09, 0.79, 0.87)):
        pane(skirt, DOOR, *(u * r / 2 if abs(u) == 1 else u for u in (left, right)), low, high, 2.4, r * ACROSS)
skirt.build("墙脚的护板", white)
facets(plinth, [(PLINTH, SUNK), (PLINTH, 0.0), (PLINTH - 0.10, 0.25), (SKIRT - 0.05, 0.27)], 6, CORNER)
pane(plinth, DOOR, -0.90, 0.90, SUNK, 0.42, 2.3, 3.32)
pane(plinth, DOOR, -GAP, GAP, SUNK, 0.69, 2.3, 3.02)
plinth.build("红色的基座与台阶", red)

# 门洞深进墙里，两侧也刷红漆
door, notice = Part(), Part()
pane(door, DOOR, -LEAF, LEAF, 0.66, LINTEL, 2.0, 2.30)
for u in (-LEAF, LEAF):
    k = len(door.v)
    door.v.extend((bearing(DOOR, 2.28, z) + bearing(DOOR - 90, u, 0)) for z in (0.66, LINTEL))
    door.v.extend((spot(DOOR, u, LINTEL), spot(DOOR, u, 0.66)))
    door.face(*(range(k, k + 4) if u > 0 else reversed(range(k, k + 4))))
door.build("门", red)
pane(notice, DOOR, -0.18, 0.20, 2.10, 2.34, 2.29, 2.312)
pane(notice, DOOR, -0.18, 0.12, 1.72, 2.00, 2.29, 2.312)
notice.build("门上的告示", trim)

frames, panes, boxes, dark = Part(), Part(), Part(), Part()
for left, right in ((-0.55, -LEAF), (LEAF, 0.55)):
    upright(frames, DOOR, left, right, LEDGE, LINTEL + 0.15, -0.25, 0.035, wall)
upright(frames, DOOR, -LEAF, LEAF, LINTEL, LINTEL + 0.15, -0.25, 0.035, wall)
upright(frames, DOOR, -0.62, 0.62, LINTEL + 0.15, LINTEL + 0.19, -0.1, 0.07, wall)
# 窗分四格；朝 240° 的一面上下各有一扇
for front, middle in ((DOOR, 5.24), (240, 5.24), (240, 2.93)):
    low, high = middle - 0.27, middle + 0.27
    upright(panes, front, -0.225, 0.225, low, high, -0.2, 0.012, wall)
    for left, right in ((-0.38, -0.225), (0.225, 0.38)):
        upright(frames, front, left, right, low - 0.13, high + 0.14, -0.2, 0.04, wall)
    for z0, z1 in ((high, high + 0.14), (low - 0.13, low)):
        upright(frames, front, -0.225, 0.225, z0, z1, -0.2, 0.04, wall)
    upright(frames, front, -0.015, 0.015, low, high, -0.2, 0.025, wall)
    upright(frames, front, -0.225, 0.225, middle - 0.015, middle + 0.015, -0.2, 0.025, wall)
    upright(frames, front, -0.41, 0.41, high + 0.14, high + 0.17, -0.1, 0.06, wall)
    upright(frames, front, -0.42, 0.42, low - 0.18, low - 0.13, -0.1, 0.09, wall)
for front in (0, 120, 180, 300):
    upright(boxes, front, -0.16, 0.16, 3.44, 3.83, -0.1, 0.09, wall)
    upright(dark, front, -0.13, 0.13, 3.42, 3.445, -0.1, 0.075, wall)
panes.build("窗", glass)
boxes.build("通气盒", white)
dark.build("通气盒的下口", iron)

# 回廊：铺板之间留缝，光从缝里漏到墙上
deck, gallery, stains = Part(), Part(), Part()
PITCH = 0.133
for i in range(6):
    front = 60 * i
    for u in PITCH * (np.arange(27) - 13):
        inner, outer = max(1.86, (abs(u) + 0.06) * sqrt(3)), EDGE * ACROSS + 0.03
        if outer - inner > 0.05:
            pane(deck, front, u - 0.057, u + 0.057, DECK - 0.07, DECK, inner, outer)
    for r, thick in ((EDGE, 0.06), (2.75, 0.09)):
        pane(gallery, front, -r / 2, r / 2, FASCIA, DECK - 0.071, r * ACROSS - thick, r * ACROSS)
    a = CORNER + 60 * i
    for near, far in ((-0.065, -0.015), (0.015, 0.065)):
        plate(gallery, a + 90, [(2.48, 5.26), (2.55, 5.26), (3.32, FASCIA), (3.14, FASCIA), (2.48, 5.44)], near, far)
    plate(gallery, a + 90, [(2.48, 5.20), (2.58, 5.22), (2.60, 5.32), (2.48, 5.46)], -0.085, 0.085)
    plate(gallery, a + 90, [(2.2, FASCIA - 0.02), (EDGE - 0.02, FASCIA - 0.02), (3.76, FASCIA + 0.13), (3.76, DECK - 0.02), (3.60, DECK + 0.16), (3.50, DECK + 0.28), (3.40, DECK + 0.28), (3.40, DECK - 0.071), (2.2, DECK - 0.071)], -0.07, 0.07)
    gallery.block(bearing(a, POSTS, 0), outward(a), 0.09, 0.09, DECK, RAIL + 0.03)
deck.build("回廊的铺板", white)


def rails(front, left, right):
    """一段栏杆，两端偏右多少。"""
    near = POSTS * ACROSS
    pane(gallery, front, left, right, RAIL - 0.075, RAIL, near - 0.045, near + 0.045)
    pane(gallery, front, left, right, 6.69, 6.76, near - 0.03, near + 0.03)
    count = round((right - left) / 0.166)
    for u in np.linspace(left, right, count + 1)[1:-1]:
        pane(gallery, front, u - 0.022, u + 0.022, 6.76, RAIL - 0.075, near - 0.018, near + 0.018)


for i in range(6):
    if 60 * i == SUN:
        # 太阳能板从栏杆的缺口里伸出来
        rails(SUN, -POSTS / 2, -0.58)
        rails(SUN, 0.90, POSTS / 2)
        for u in (-0.58, 0.90):
            pane(gallery, SUN, u - 0.04, u + 0.04, 6.69, RAIL, POSTS * ACROSS - 0.045, POSTS * ACROSS + 0.045)
    else:
        rails(60 * i, -POSTS / 2, POSTS / 2)
gallery.build("回廊的梁、斜撑与栏杆", white)

# 朝陆地两角的铁件锈了，锈水顺着墙角流下来
for a, low in ((330, LEDGE), (30, 4.4)):
    plate(stains, a + 90, [(EDGE, FASCIA + 0.02), (3.765, FASCIA + 0.14), (3.765, DECK - 0.03), (3.60, DECK + 0.15), (EDGE, DECK + 0.15)], -0.075, 0.075)
    k = len(stains.v)
    for z in (low, 5.2):
        stains.v.extend(bearing(a, corner(z) + 0.012, z) + outward(a - 90) * w for w in (-0.02, 0.02))
    stains.face(k + 1, k, k + 2, k + 3)
stains.build("锈迹", rust)

# 小室：腰线之上由十二只弧形托脚承着檐口
upper, corbels, cornice = Part(), Part(), Part()
facets(upper, [(room(DECK - 0.1) / ACROSS, DECK - 0.1), (2.08, BELT), (2.17, BELT + 0.01), (2.18, BELT + 0.06), (2.10, BELT + 0.09), (2.05, BELT + 0.10), (2.05, EAVES + 0.05)], 6, CORNER)
upper.build("小室", white)
for left, right in ((-0.49, -0.32), (0.32, 0.49)):
    upright(frames, DOOR, left, right, DECK, 8.29, -0.1, 0.03, room)
upright(frames, DOOR, -0.32, 0.32, 8.20, 8.29, -0.1, 0.03, room)
upright(frames, DOOR, -0.32, 0.32, DECK, 8.20, -0.1, 0.006, room)
frames.build("窗框与门框", trim)
for i in range(12):
    arc = [(2.22 - 0.36 * cos(t), BELT + 0.10 + 0.30 * sin(t)) for t in np.linspace(0, pi / 2, 7)]
    plate(corbels, 15 + 30 * i + 90, [(1.78, BELT + 0.10), *arc, (2.31, BELT + 0.40), (2.31, EAVES), (1.78, EAVES)], -0.045, 0.045)
corbels.build("檐下的托脚", white)
facets(cornice, [(1.7, EAVES), (2.36, EAVES), (2.36, 9.035), (2.455, 9.035), (2.455, ROOF), (1.60, SILL - 0.03), (1.56, SILL), (0, SILL)], 12, 15)
# 直梯顶上的一块翻板
pane(cornice, HATCH, -0.38, 0.38, 8.88, 9.07, 2.1, 2.50)
cornice.build("檐口与屋面", white)
steps = Part()
for r in (2.02, 2.38):
    pane(steps, HATCH, 0.02, 0.07, DECK, 9.0, r - 0.045, r + 0.045)
for z in np.arange(DECK + 0.23, 8.95, 0.228):
    pane(steps, HATCH, 0.03, 0.06, z - 0.02, z + 0.02, 2.02, 2.38)
steps.build("木梯", white)

# 三块太阳能板斜靠在回廊外，撑杆上端钉在檐口
HIGH, LOW = Vector((0, 2.66, 8.50)), Vector((0, 3.16, 6.75))
down = (LOW - HIGH).normalized()
away = Vector((0, -down.z, down.y))
if away.y < 0:
    away = -away


def slab(part, left, right, first, last, near, far):
    """斜面上的一块板：左右为正对着看时的偏右，first 到 last 为自上缘往下多少米。"""
    k = len(part.v)
    for depth in (near, far):
        part.v.extend(HIGH + down * s + away * depth - Vector((u, 0, 0)) for u, s in ((left, last), (right, last), (right, first), (left, first)))
    part.face(*reversed(range(k, k + 4)))
    part.face(*range(k + 4, k + 8))
    for i in range(4):
        j = (i + 1) % 4
        part.face(k + i, k + j, k + j + 4, k + i + 4)


panels, struts = Part(), Part()
SPAN = (LOW - HIGH).length
for i in range(3):
    first = SPAN / 3 * i
    slab(struts, -0.49, 0.68, first, first + SPAN / 3 - 0.02, -0.04, 0.0)
    slab(panels, -0.46, 0.65, first + 0.03, first + SPAN / 3 - 0.05, 0.0, 0.004)
panels.build("太阳能板", cells)
for u in (-0.28, 0.50):
    for p, q in ((Vector((-u, 2.40, 8.99)), HIGH + down * 0.1 - away * 0.07 - Vector((u, 0, 0))), (HIGH + down * 0.1 - away * 0.07 - Vector((u, 0, 0)), LOW - away * 0.07 - Vector((u, 0, 0)))):
        struts.tube(p, q, 0.035, 5)
    struts.tube(LOW - away * 0.07 - Vector((u, 0, 0)), Vector((-u, 3.02, DECK)), 0.035, 5)
struts.build("太阳能板的框与撑杆", trim)

# 灯室：斜杆连成菱形，朝陆地的一侧从里面遮住
cage, blanks, backs, grips = Part(), Part(), Part(), Part()
LEVELS = (SILL, MIDDLE, HEAD)
lattice(cage, CAGE, LEVELS, 12, 0.017, 15)
for i in range(12):
    a = 30 * i
    cage.tube(bearing(a, CAGE, MIDDLE), bearing(a + 30, CAGE, MIDDLE), 0.016, 5, cap=False)
    cage.tube(bearing(a, CAGE + 0.11, MIDDLE - 0.05), bearing(a + 30, CAGE + 0.11, MIDDLE - 0.05), 0.012, 4, cap=False)
    if i % 2 == 0:
        for z in (MIDDLE - 0.05, MIDDLE - 0.17):
            cage.tube(bearing(a, CAGE, z + 0.04), bearing(a, CAGE + 0.11, z), 0.010, 4)
        cage.tube(bearing(a, CAGE + 0.11, MIDDLE - 0.05), bearing(a, CAGE + 0.11, MIDDLE - 0.17), 0.010, 4)
cage.build("灯室的斜格", frame)
LAND = (-45, 75), (-30, 90)
blanked(blanks, LEVELS, 30, *LAND, CAGE - 0.03, CAGE - 0.024)
blanks.build("遮光板", screen)
blanked(backs, LEVELS, 30, *LAND, CAGE - 0.045, CAGE - 0.035)
backs.shell([(1.40, SILL + 0.005), (1.40, SILL + 0.02), (0, SILL + 0.02)], 24)
backs.build("灯室的内壁", lining)
ceiling = Part()
ceiling.shell([(0, HEAD - 0.28), (1.37, HEAD - 0.28), (1.37, HEAD + 0.02), (0, HEAD + 0.02)], 24)
ceiling.build("灯室的顶棚", iron)

rim, dome = Part(), Part()
facets(rim, [(1.46, HEAD - 0.02), (1.60, HEAD + 0.02), (1.65, HEAD + 0.05), (1.65, GUTTER - 0.01), (1.47, GUTTER + 0.02)], 12, 15)
rim.build("灯室的檐口", white)
BASE = 1.49
dome.shell([(BASE * float(sin(t)), GUTTER + (APEX - GUTTER) * float(cos(t))) for t in np.linspace(pi / 2, 0.12, 13)], 36)
dome.shell([(0.24, APEX - 0.04), (0.215, APEX + 0.04), (0.205, 13.03), (0.0, 13.04)], 20)
dome.build("圆顶", patina)
for i in range(12):
    r = 1.13
    loop(grips, 30 * i, r, GUTTER + (APEX - GUTTER) * sqrt(1 - (r / BASE) ** 2))
for i in range(6):
    r = 0.62
    loop(grips, 15 + 60 * i, r, GUTTER + (APEX - GUTTER) * sqrt(1 - (r / BASE) ** 2))
# 避雷针顶上分成两叉，斜撑到通风球下的颈
ROD = Vector((-0.26, -0.52, 0))
FORK = 13.42
grips.tube(ROD + Vector((0, 0, 12.45)), ROD + Vector((0, 0, FORK)), 0.013, 5)
grips.tube(ROD + Vector((0, 0, 13.0)), ROD * 0.35 + Vector((0, 0, 12.78)), 0.010, 4)
for side in (-1, 1):
    out = outward(136) * side
    grips.tube(ROD + Vector((0, 0, FORK)), ROD + out * 0.11 + Vector((0, 0, FORK + 0.10)), 0.010, 4)
    grips.tube(ROD + out * 0.11 + Vector((0, 0, FORK + 0.10)), ROD + out * 0.14 + Vector((0, 0, TOP)), 0.010, 4)
grips.build("铁环与避雷针", iron)

# 通风球随风转动，照代表照片里刮西风的样子摆
LEE, BALL = 90, 13.22
ball, mouth, vane = Part(), Part(), Part()
ball.shell([(0.235 * float(sin(t)), BALL - 0.20 * float(cos(t))) for t in np.linspace(0, pi, 11)], 24)
plate(ball, LEE, [(-0.17, BALL - 0.17), (0.17, BALL - 0.17), (0.17, BALL + 0.18), (-0.17, BALL + 0.18)], 0.05, 0.34)
ball.build("通风球", white)
pane(mouth, LEE, -0.15, 0.15, BALL - 0.15, BALL + 0.15, 0.33, 0.343)
mouth.build("通风球的出风口", iron)
plate(vane, LEE + 90, [(-0.25, 13.48), (-0.12, 13.44), (0.10, 13.47), (0.36, 13.45), (0.49, 13.42), (0.42, 13.50), (0.49, 13.58), (0.36, 13.55), (0.10, 13.51), (-0.12, 13.54)], -0.012, 0.012)
vane.tube((0, 0, 13.38), (0, 0, 13.48), 0.014, 5)
vane.build("风标", red)
rungs = Part()
ladder(rungs, bearing(31, 2.0, 9.20), bearing(31, 1.67, 11.40), outward(31 - 90), 0.20, 9)
rungs.build("灯室的爬梯", climb)

# 2008 年起改用回廊上朝海一角的灯器
beacon, light = Part(), Part()
beacon.shell([(0.05, DECK), (0.05, 7.36), (0.13, 7.38), (0.13, 7.42), (0, 7.43)], 12)
beacon.shell([(0.0, 7.68), (0.13, 7.68), (0.13, 7.74), (0, 7.76)], 16)
light.shell([(0.11, 7.42), (0.115, 7.55), (0.11, 7.68)], 16)
for part in (beacon, light):
    for i in range(len(part.v)):
        part.v[i] = part.v[i] + bearing(210, 3.03, 0)
beacon.build("灯器的支座", iron)
light.build("灯器", lens)

export_model("waipapa-point-lighthouse", "怀帕帕角灯塔", TOP)
