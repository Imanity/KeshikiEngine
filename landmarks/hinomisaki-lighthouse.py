"""出云日御碕灯台：各层标高由灯光会的断面图量取，粗细与细部由照片求出。原点在塔轴与台地地面的交点。"""

from math import cos, radians, sin

import numpy as np
from landmark_blender import Part, export_model, material, outward, point
from lighthouse import backing, bearing, catwalk, masonry, plate, railing, sweep

# 门与附属房朝东略偏南；RIGHT 为面朝大门时的右手
DOOR = 100.6
AHEAD, RIGHT = outward(DOOR), outward(DOOR - 90)
# 灯室朝陆地的六面以白板遮住，其余为玻璃；十六个角中有一个在 204°
DARK = 69, 204
SUNK = -2.6
# 檐托底的腰线、回廊、灯室的底与顶、圆顶上的球
NECK, DECK, SILL, EAVES, BALL = 31.22, 35.05, 37.05, 40.45, 43.38
FOOT_RADIUS, NECK_RADIUS = 4.08, 2.53
# 门一侧自下而上的四扇窗，中心的高度；另一侧只有塔脚一扇
WINDOWS = 8.63, 14.79, 20.92, 27.19
CORBEL_WINDOW = 33.0


def radius_at(z):
    return float(np.interp(z, (0, NECK), (FOOT_RADIUS, NECK_RADIUS)))


def at(right, ahead):
    return RIGHT * right + AHEAD * ahead


white = material("白漆", (0.80, 0.795, 0.77))
stone = material("白漆的粗面石", (0.80, 0.795, 0.77))
worn = material("略旧的粗面石", (0.765, 0.76, 0.735))
seam = material("石缝", (0.40, 0.395, 0.38))
lining = material("灯室的内壁", (0.30, 0.30, 0.29))
steel = material("黑色栏杆", (0.05, 0.05, 0.05))
frame = material("灯室的框", (0.62, 0.62, 0.60))
dark = material("窗洞与门洞", (0.04, 0.045, 0.05))
lens = material("透镜", (0.36, 0.45, 0.36))
rubble = material("石垣", (0.115, 0.108, 0.092))

for part, tone in zip(masonry([0.7, 0.3], radius_at, 0, NECK, 98, 24, 15, 0.02, 2, 0.02), (stone, worn)):
    part.build("塔身 · " + tone.name, tone)
joints = Part()
backing(joints, radius_at, SUNK, NECK, 0.02)
joints.build("塔身的石缝", seam)

# 檐托：S 形的十六道支托立在一段直筒外，上面是两道线脚
crown = Part()
crown.shell([(2.5, NECK), (2.635, NECK + 0.02), (2.635, NECK + 0.42), (2.52, NECK + 0.46), (2.52, 33.55), (2.80, 33.55), (2.80, 33.86), (3.10, 33.86), (3.12, 33.92), (3.12, 34.40), (3.08, 34.44), (3.08, 34.48), (3.21, 34.50), (3.235, 34.56), (3.235, DECK - 0.06), (3.20, DECK), (0, DECK)], 64)
S_CURVE = [(2.585, 31.64), (2.585, 32.15), (2.615, 32.47), (2.66, 32.77), (2.73, 33.02), (2.80, 33.26), (2.88, 33.52), (2.94, 33.72), (2.96, 33.87)]
for i in range(16):
    middle = DOOR + 22.5 * (i + 0.5)
    sweep(crown, [(2.45, 31.64), *S_CURVE, (2.45, 33.87)], middle - 4.4, middle + 4.4, 1)
crown.build("檐托", white)

rail = Part()
railing(rail, 3.06, DECK, DECK + 1.10, 88, (DECK + 0.10, DECK + 0.98), 0.013, 48)
rail.build("回廊栏杆", steel)

drum = Part()
drum.shell([(1.97, DECK), (1.97, SILL - 0.12), (2.14, SILL - 0.07), (2.14, SILL), (0, SILL)], 48)
sweep(drum, [(1.80, SILL), (1.845, SILL), (1.845, EAVES), (1.80, EAVES)], *DARK, 6)
drum.build("灯笼座与遮光板", white)
frames = Part()
corners = [DARK[1] + 22.5 * i for i in range(16)]
for a in corners:
    frames.tube(bearing(a, 1.85, SILL), bearing(a, 1.85, EAVES), 0.028, 5)
for z in (SILL + 0.03, 37.87, 39.10):
    for a in corners:
        frames.tube(bearing(a, 1.85, z), bearing(a + 22.5, 1.85, z), 0.028, 5, cap=False)
catwalk(frames, 2.02, 2.30, SILL + 0.02, 72, 16)
for a in corners:
    sweep(frames, [(1.86, 37.85), (2.10, 37.85), (2.10, 37.92), (1.86, 37.92)], a, a + 22.5, 1)
frames.build("灯室的窗框与走道", frame)

inside = Part()
sweep(inside, [(1.76, SILL + 0.02), (1.78, SILL + 0.02), (1.78, EAVES - 0.05), (1.76, EAVES - 0.05)], *DARK, 6)
inside.shell([(1.80, SILL + 0.01), (0, SILL + 0.02)], 16)
inside.shell([(0, EAVES - 0.06), (1.80, EAVES - 0.04)], 16)
inside.build("灯室的内壁", lining)

optic = Part()
optic.shell([(0.55, 37.2), (0.95, 37.7), (1.05, 38.1), (1.05, 39.2), (0.92, 39.7), (0.50, 40.2)], 24)
optic.build("透镜", lens)

dome = Part()
dome.shell([(1.98, EAVES - 0.12), (1.98, EAVES), (1.85, EAVES + 0.04)], 16)
dome.shell(
    [(1.86, EAVES - 0.02), (1.83, 40.54), (1.79, 40.80), (1.71, 41.06), (1.59, 41.28), (1.44, 41.46), (1.24, 41.63), (0.98, 41.78), (0.76, 41.86), (0.70, 41.87), (0.70, 42.03), (0.62, 42.06), (0.60, 42.17), (0.44, 42.25), (0.36, 42.34), (0.33, 42.52)],
    48,
)
dome.build("圆顶", white)
ball = Part()
arc = [radians(-70 + 16 * i) for i in range(11)]
ball.shell([(0.455 * cos(t), BALL - 0.455 + 0.455 * sin(t)) for t in arc], 32)
ball.build("通气的球", white)

vane = Part()
vane.tube((0, 0, BALL), (0, 0, 44.20), 0.022, 6)
for a in (0, 90):
    vane.tube(outward(a) * 0.42 + bearing(0, 0, 43.86), outward(a + 180) * 0.42 + bearing(0, 0, 43.86), 0.014, 5)
vane.tube(bearing(250, 0.42, 44.05), bearing(70, 0.42, 44.05), 0.018, 5)
plate(vane, 340, [(-0.42, 43.97), (-0.20, 44.05), (-0.42, 44.13)], -0.01, 0.01)
vane.build("风向标", steel)

openings, sills = Part(), Part()


def window(toward, radius, middle, width, height, lintel=0.10):
    """塔身上的一扇窗：窗洞略微露出弧面，上下各有一道突出的石条。"""
    openings.block(toward * (radius - 0.10), toward, width, 0.30, middle - height / 2, middle + height / 2)
    for z in (middle - height / 2 - lintel, middle + height / 2):
        sills.block(toward * (radius - 0.08), toward, width + 0.24, 0.34, z, z + lintel)


for z in WINDOWS:
    window(AHEAD, radius_at(z), z, 0.60, 1.50)
window(-AHEAD, radius_at(3.15), 3.15, 0.60, 1.45)
for toward in (AHEAD, -AHEAD):
    window(toward, 2.52, CORBEL_WINDOW, 0.52, 1.05)
window(AHEAD, 1.97, DECK + 0.95, 0.70, 1.80, 0)
sills.build("窗台与窗楣", white)

# 附属房：四角方柱托着女儿墙，墙面退进去；低矮的一段与塔相连
SIDES, BACK, FRONT, TOP = (-4.87, 5.0), 5.70, 11.25, 4.68
WIDTH, DEEP = SIDES[1] - SIDES[0], FRONT - BACK
CENTRE = at(sum(SIDES) / 2, (BACK + FRONT) / 2)
annex = Part()
annex.block(CENTRE, AHEAD, WIDTH - 0.56, DEEP - 0.56, SUNK, 4.10)
annex.block(CENTRE, AHEAD, WIDTH, DEEP, 4.10, TOP)
annex.block(CENTRE, AHEAD, WIDTH, DEEP, SUNK, 0.35)
for right in (SIDES[0] + 0.42, SIDES[1] - 0.42):
    for ahead in (BACK + 0.42, FRONT - 0.42):
        annex.block(at(right, ahead), AHEAD, 0.84, 0.84, 0.35, 4.10)
annex.block(at(0.45, (radius_at(0) + BACK) / 2 - 0.6), AHEAD, 4.9, BACK - radius_at(0) + 1.8, SUNK, 3.62)
annex.block(at(0.45, (radius_at(0) + BACK) / 2 - 0.6), AHEAD, 5.06, BACK - radius_at(0) + 1.8, 3.62, 3.78)
FACE = FRONT - 0.28
# 门框、门楣与踏步
for right in (-0.78, 1.08):
    annex.block(at(right, FACE), AHEAD, 0.24, 0.24, 0.35, 3.62)
annex.block(at(0.15, FACE), AHEAD, 2.30, 0.36, 3.62, 3.80)
for n in range(4):
    annex.block(at(0.15, FACE + 0.55 + 0.15 * (3 - n)), AHEAD, 2.6, 1.1 + 0.3 * (3 - n), SUNK, 0.26 * (n + 1))
for right in (-2.48, 2.85):
    annex.block(at(right, FACE), AHEAD, 1.3, 0.16, 1.66, 1.80)
    annex.block(at(right, FACE), AHEAD, 1.3, 0.20, 3.55, 3.67)
# 两侧各有一道假门
for right, side in ((SIDES[0] + 0.28, -RIGHT), (SIDES[1] - 0.28, RIGHT)):
    for low, high, width, shift in ((0.35, 3.46, 0.10, -0.55), (0.35, 3.46, 0.10, 0.55), (3.46, 3.58, 1.2, 0)):
        annex.block(at(right, 8.45 + shift), side, width, 0.12, low, high)
    openings.block(at(right, 8.55), side, 0.34, 0.06, 2.65, 2.95)
annex.build("附属房", white)
openings.block(at(0.15, FACE), AHEAD, 1.42, 0.06, 1.04, 3.54)
for right in (-2.48, 2.85):
    openings.block(at(right, FACE), AHEAD, 1.0, 0.06, 1.85, 2.95)
openings.build("窗洞与门洞", dark)
bars = Part()
bars.block(at(0.15, FACE + 0.04), AHEAD, 1.42, 0.06, 2.92, 3.02)
bars.block(at(0.15, FACE + 0.04), AHEAD, 0.05, 0.06, 1.04, 3.54)
for right in (-2.48, 2.85):
    bars.block(at(right, FACE + 0.04), AHEAD, 0.05, 0.06, 1.85, 2.95)
bars.build("门窗的棂", white)

# 台地四周的院墙：航空照片上的各个转角与墙顶的高度；南面露出原来的石垣
YARD = [(30.0, -21.2, 0.6), (-2.2, -14.7, 1.15), (-12.3, -4.8, 1.15), (-10.3, 10.2, 1.15), (2.8, 16.0, 1.15), (22.0, 12.8, 0.4), (20.1, -1.0, 0.5)]


def run(part, start, end, thick=0.62):
    """一段院墙，顶面随两端的高度倾斜；两端各伸出少许，在转角处相接。"""
    a, b = (outward(0) * north + outward(90) * east for east, north, _ in (start, end))
    along = (b - a).normalized() * thick / 2
    side = outward(90) * -along.y + outward(0) * along.x
    k = len(part.v)
    for foot, top in ((a - along * 0.4, start[2]), (b + along * 0.4, end[2])):
        part.v.extend(foot + edge + point(0, 0, z) for edge in (-side, side) for z in (SUNK, top))
    for loop in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)):
        part.face(*(k + n for n in loop))


yard, old = Part(), Part()
for n, (start, end) in enumerate(zip(YARD, YARD[1:])):
    run(yard if n else old, start, end)
yard.build("院墙", white)
old.build("石垣", rubble)

export_model("hinomisaki-lighthouse", "出云日御碕灯台", 44.20)
