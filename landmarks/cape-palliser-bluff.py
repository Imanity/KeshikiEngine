"""帕利瑟角灯塔所在的山头：由 1 m 的地表高程体素化，按航空影像与坡度上色；塔脚的平台与上山的长木阶梯也在这里。
原点为灯塔的塔轴，高度由海平面量起。"""

from math import cos, pi, sin

import numpy as np
from landmark_blender import Part, export_model, material, point
from lighthouse import prism
from mathutils import Vector
from rock import Rock, bedded, blocks, blur, inside, largest_only, measured, paint, ragged, refine, sample, simplify

DEEP, STEP, TRIANGLES = 1.0, 0.6, 34_000

# 画出的范围，逆时针；以外归地形。shore.py 的 --under 用的是往里收 4 m 的一圈
HILL = [(40, -78), (52, -46), (62, -33), (82, -31), (98, -24), (108, 5), (107, 45), (102, 75), (97, 98), (-28, 98), (-42, 70), (-54, 40), (-60, 10), (-70, -30), (-72, -60), (-66, -86), (-30, -92)]
HILL = np.array(HILL, float)
# 边缘几米沉到地面以下，与地形相接
LAPPED = 8

GROUND = 63.95
# 影像比高程向西南偏出这么多，米
SHIFT = (0.4, 0.6)
# 塔脚的混凝土平台，逆时针
APRON = [(3.0, -4.4), (8.2, 10.4), (5.3, 14.5), (-4.5, 0.8), (-3.4, -2.6), (-0.5, -3.9)]
# 平台两侧的铁管栏杆，东侧的到阶梯口为止
FENCES = [[(3.0, -4.4), (7.7, 9.0)], [(6.7, 12.6), (5.3, 14.5), (-4.5, 0.8), (-3.4, -2.6)]]
# 阶梯由平台直下山脚，258 级；宽度与级数之外，高低沿地面走
STAIR, STEPS, WIDTH = [(8.4, 9.7), (75.4, -23.3)], 258, 0.92
# 麻兰的丛数与每丛的叶数；取景多在阶梯上下，因而种在它两旁
FLAX = (480, 9)
# 塔西到海边的岩脊与海边的岩堆，坡缓而无土；影像里与枯草颜色相近，照片中都是岩石
SPURS = [[(8, 16), (3, 30), (-20, 34), (-38, 22), (-52, 4), (-66, -20), (-70, -50), (-52, -50), (-40, -24), (-18, -6), (-4, 0)], [(-28, -68), (-46, -62), (-62, -70), (-62, -89), (-30, -90)]]

STRATA = (0.55, 0.35, 0.76)

ROCK = [
    ("长满地衣的岩面", (0.176, 0.171, 0.150)),
    ("灰岩面", (0.125, 0.121, 0.105)),
    ("深灰岩面", (0.095, 0.091, 0.080)),
    ("暗色岩缝", (0.052, 0.050, 0.044)),
    ("碎石坡", (0.056, 0.055, 0.052)),
    ("枯黄的草", (0.144, 0.115, 0.049)),
    ("草", (0.097, 0.097, 0.039)),
    ("灌丛", (0.052, 0.064, 0.027)),
]
LICHEN, GRAY, DARK, CRACK, SCREE, DRY, GRASS, BUSH = range(8)

(sx, sy, survey), (cx, cy, color) = measured("cape-palliser-bluff")
smoothed = blur(survey, 3)
slope = blur(np.hypot(*np.gradient(smoothed, sy, sx)).astype("f4"), 2)

# 阶梯的走线与高低：沿线取地面再平均，每级落差相等
start, end = np.array(STAIR)
run = float(np.hypot(*(end - start)))
ahead = (end - start) / run
aside = np.array([-ahead[1], ahead[0]])
along = np.linspace(0, run, 300)
descent = sample(sx, sy, smoothed, *(start + along[:, None] * ahead).T) + 0.28
descent = np.convolve(np.pad(descent, 9, "edge"), np.full(19, 1 / 19), "valid")
descent[along < 4] = np.interp(along[along < 4], (0, 4), (GROUND, descent[along >= 4][0]))
descent = np.minimum.accumulate(descent)


def on_stair(east, north):
    """离阶梯起点多远、偏出中线多少。"""
    offset = np.stack([east - start[0], north - start[1]], -1)
    return offset @ ahead, offset @ aside


def ground_at(east, north):
    level = sample(sx, sy, survey, east, north)
    level = np.where((inside(np.array(APRON), east, north) > -0.4) | (np.hypot(east, north) < 3.6), GROUND - 0.12, level)
    down, off = on_stair(east, north)
    under = (down > -0.5) & (down < run + 0.5) & (np.abs(off) < 1.3)
    level = np.where(under, np.minimum(level, np.interp(down, along, descent) - 0.42), level)
    border = inside(HILL, east, north)
    level = level - 2.6 * np.clip(1 - border / LAPPED, 0, 1)
    return np.where(border > 0, level, DEEP - 2)


def looks(points):
    """影像中的颜色：明暗、偏暖的程度、偏绿的程度，0–1。"""
    red, green, blue = np.moveaxis(sample(cx, cy, color, points[..., 0] - SHIFT[0], points[..., 1] - SHIFT[1]), -1, 0)
    return (red + green + blue) / 3, red - blue, green - (red + blue) / 2


def rocky(points):
    """像岩石的程度，0–1：陡处是岩壁；缓处看影像，灰的是岩石，黄绿的是草木。"""
    bright, warm, leafy = looks(points)
    steep = np.clip((sample(sx, sy, slope, points[..., 0], points[..., 1]) - 0.92) / 0.4, 0, 1)
    gray = np.clip((0.045 - warm) / 0.03, 0, 1) * np.clip((0.026 - leafy) / 0.01, 0, 1) * (bright > 0.55)
    spur = np.max([inside(np.array(ring, float), points[..., 0], points[..., 1]) for ring in SPURS], 0)
    # 岩脊上起伏不大，只给一半
    return np.maximum(np.maximum(steep, gray), 0.6 * np.clip(spur / 4, 0, 1) * np.clip((bright - 0.64) / 0.06, 0, 1))


def calm(points):
    """平台与阶梯四周不加起伏，免得岩石戳穿路面。"""
    east, north = points[..., 0], points[..., 1]
    down, off = on_stair(east, north)
    path = np.hypot(np.abs(off), np.clip(-down, 0, None) + np.clip(down - run, 0, None)) - 1.2
    away = np.minimum(np.minimum(np.hypot(east, north) - 4, path), -inside(np.array(APRON), east, north) - 0.5)
    return np.clip(away / 2.5, 0, 1)


def layers(points):
    """陡倾的岩层，硬层突出成棱。"""
    return np.tanh(5 * bedded(points, STRATA, 3.4, 22, 3, seed=5))


x, y = np.arange(HILL[:, 0].min() - 2, HILL[:, 0].max() + 2, STEP), np.arange(HILL[:, 1].min() - 2, HILL[:, 1].max() + 2, STEP)
plan = np.stack(np.meshgrid(x, y), -1)
ground = ground_at(plan[..., 0], plan[..., 1]).astype("f4")
# 各处起伏的幅度只随平面位置变，先在平面上算好
quiet = (calm(plan) * (inside(HILL, plan[..., 0], plan[..., 1]) > 0)).astype("f4")
bareness = rocky(plan).astype("f4")


def crags(points):
    """岩壁的起伏：成层、成块，块与块之间有裂缝。"""
    out, crack = blocks(points, (6, 6, 8), seed=9)
    fine, _ = blocks(points, (2.6, 2.6, 3.4), seed=29)
    return 0.9 * layers(points) + 1.0 * out + 0.6 * fine - 0.9 * np.clip(1 - crack / 0.12, 0, 1) + 0.9 * ragged(points, (6, 6, 6), 3, seed=17)


def texture(points):
    calmed, share = (sample(x, y, grid, points[:, 0], points[:, 1]) for grid in (quiet, bareness))
    rough = np.zeros(len(points), "f4")
    turf, bare = (calmed > 0) & (share < 0.99), (calmed > 0) & (share > 0.01)
    rough[turf] = 0.7 * (1 - share[turf]) * ragged(points[turf], (3.2, 3.2, 3.2), 2, seed=41)
    rough[bare] += share[bare] * crags(points[bare])
    return calmed * rough


rock = Rock((x[0], y[0], DEEP), (x[-1], y[-1], ground.max() + 3), STEP)
rock.raise_heights(x, y, ground)
rock.settle(2)
rock.roughen(texture, 2.6)
points, triangles = rock.surface()
triangles = largest_only(points, triangles, 60)
a, b, c = (points[triangles[:, k]] for k in range(3))
middle = (a + b + c) / 3
# 伸进地形以下的立面与底面看不见，不占三角形
hidden = (inside(HILL, middle[:, 0], middle[:, 1]) < 1.6) | (middle[:, 2] < DEEP + 1) | (middle[:, 2] < sample(x, y, ground, middle[:, 0], middle[:, 1]) - 6)
points, triangles, normals = simplify(points, triangles[~hidden], TRIANGLES)


def near_stair(spots):
    """阶梯两旁常在眼前，草木的斑块分得细些。"""
    down, off = on_stair(spots[:, 0], spots[:, 1])
    return np.clip(1.5 + 0.07 * (np.hypot(off, np.clip(-down, 0, None) + np.clip(down - run, 0, None)) - 8), 1.5, 7)


points, triangles, normals = refine(points, triangles, normals, near_stair)

middle, facing = points[triangles].mean(1), normals[triangles].mean(1)
flat = facing[:, 2] / np.linalg.norm(facing, axis=1)
bright, warm, leafy = looks(middle)
patchy, clumps = ragged(middle, (6, 6, 6), 3, seed=21), ragged(middle, (2.4, 2.4, 2.4), 2, seed=33)
tone = 0.5 * layers(middle) + 0.9 * patchy + 0.35 * clumps
bare = (np.clip(1.6 * rocky(middle), 0, 1) + 0.5 * patchy + 0.25 * clumps + 0.5 * (0.72 - flat) > 0.55) | (flat < 0.48)
cliff = np.select([tone < -0.62, tone < -0.18, tone < 0.42], [CRACK, DARK, GRAY], LICHEN)
# 岩壁上的窄台积了土，长着草与麻兰
ledge = bare & (flat > 0.80) & (clumps > 0.05)
# 影像中背阴处发蓝，认不出草木，按坡上常见的灌丛与草画
seen = (warm > -0.02) & (bright > 0.5)
lush = np.where(seen, leafy + 0.05 * (0.66 - bright), 0.036) + 0.018 * clumps + 0.020 * ragged(middle, (1.2, 1.2, 1.2), 2, seed=71)
turf = np.select([lush > 0.038, lush > 0.022], [BUSH, GRASS], DRY)
kinds = np.where(bare & ~ledge, cliff, np.where(ledge, GRASS, turf))
# 阶梯下端两旁踩出的碎石
down, off = on_stair(middle[:, 0], middle[:, 1])
kinds = np.where((down > run - 24) & (off > -1 - 2 * clumps) & (off < 2.6 + 2.5 * clumps) & (flat > 0.5), SCREE, kinds)
paint(points, triangles, normals, kinds, ROCK, np.where(kinds < SCREE, 0.93, 0.6))


def tuft(part, foot, dice):
    """一丛麻兰：剑形的叶子由根部向四面斜伸。每片是扁的三棱锥，从哪一面看都在。"""
    turn = dice.uniform(0, 2 * pi)
    for blade in range(FLAX[1]):
        around = turn + 2 * pi * (blade + dice.uniform(-0.3, 0.3)) / FLAX[1]
        out, side = point(1, around, 0), point(1, around + pi / 2, 0)
        length, lean = dice.uniform(0.9, 1.7), dice.uniform(0.25, 1.25)
        root = foot + 0.12 * out
        tip = root + length * (sin(lean) * out + Vector((0, 0, cos(lean))))
        k = len(part.v)
        part.v.extend([root - 0.09 * side, root + 0.09 * side, root + 0.05 * out + Vector((0, 0, -0.05)), tip])
        part.face(k, k + 1, k + 3)
        part.face(k + 1, k + 2, k + 3)
        part.face(k + 2, k, k + 3)


flax, dice = Part(), np.random.default_rng(7)
spots = dice.uniform((-25, -45), (85, 45), (30_000, 2))
bright, warm, leafy = looks(spots)
level = ground_at(*spots.T)
down, off = on_stair(*spots.T)
clear = (np.abs(off) < 24) & (down > -22) & (down < run + 8) & ((np.abs(off) > 1.5) | (down < 0) | (down > run + 1))
pitch = sample(sx, sy, slope, *spots.T)
grown = (leafy > 0.030) & (bright < 0.74) & (pitch < 1.15) & clear & (inside(np.array(APRON), *spots.T) < -1.2) & (np.hypot(*spots.T) > 5) & (inside(HILL, *spots.T) > 10)
planted = np.empty((0, 2))
for spot, z in zip(spots[grown], level[grown]):
    if len(planted) == FLAX[0]:
        break
    if not len(planted) or np.hypot(*(planted - spot).T).min() > 1.6:
        planted = np.vstack([planted, spot])
        tuft(flax, Vector((*spot, z - 0.2)), dice)
flax.build("麻兰", material("麻兰", (0.118, 0.128, 0.050)))

paving, pipes = Part(), Part()
prism(paving, [Vector((u, v, 0)) for u, v in APRON], GROUND - 0.9, GROUND)
paving.build("平台", material("混凝土", (0.27, 0.262, 0.245)))
for line in FENCES:
    for (u0, v0), (u1, v1) in zip(line, line[1:]):
        count = max(1, round(np.hypot(u1 - u0, v1 - v0) / 2.3))
        for t in np.linspace(0, 1, count + 1).tolist():
            pipes.tube((u0 + t * (u1 - u0), v0 + t * (v1 - v0), GROUND - 0.4), (u0 + t * (u1 - u0), v0 + t * (v1 - v0), GROUND + 1.05), 0.03, 5)
        for z, thick in ((GROUND + 1.05, 0.026), (GROUND + 0.55, 0.008), (GROUND + 0.10, 0.008)):
            pipes.tube((u0, v0, z), (u1, v1, z), thick, 4, cap=False)
pipes.build("平台的栏杆", material("镀锌铁管", (0.30, 0.30, 0.285)))


def on_line(distance, offset, lift=0.0):
    """阶梯上的一点：离起点的水平距离、偏向北侧的距离、高出踏面的高度。"""
    spot = start + distance * ahead + offset * aside
    return Vector((*spot, float(np.interp(distance, along, descent)) + lift))


treads, frame = Part(), Part()
drops = np.linspace(descent[0], descent[-1], STEPS + 1)[1:]
for z in drops:
    distance = float(np.interp(-z, -descent, along))
    treads.block(start + distance * ahead, ahead, 0.27, WIDTH, z - 0.05, z)
treads.build("阶梯的踏板", material("踏板", (0.215, 0.200, 0.175)))
sections = np.arange(0, run + 0.1, run / 48)
for side in (-1, 1):
    edge = side * (WIDTH / 2 + 0.03)
    for near, far in zip(sections, sections[1:]):
        k = len(frame.v)
        for distance in (near, far):
            for lift in (-0.27, 0.06):
                for shift in (-0.03, 0.03):
                    frame.v.append(on_line(distance, edge + shift, lift))
        for quad in ((0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            frame.face(*(k + i for i in quad))
# 扶手只在上山时的左手边，即南侧
posts = np.linspace(0.3, run + 1.2, 31)
for distance in posts:
    spot = on_line(distance, -(WIDTH / 2 + 0.09))
    frame.block(spot[:2], ahead, 0.10, 0.10, spot.z - 1.1, spot.z + 0.92)
for near, far in zip(posts, posts[1:]):
    frame.tube(on_line(near, -(WIDTH / 2 + 0.09), 0.97), on_line(far, -(WIDTH / 2 + 0.09), 0.97), 0.055, 6, cap=False)
    frame.tube(on_line(near, -(WIDTH / 2 + 0.05), 0.48), on_line(far, -(WIDTH / 2 + 0.05), 0.48), 0.04, 4, cap=False)
# 另一侧每隔几米有一道撑脚
for distance in posts[1::3]:
    spot = on_line(distance, WIDTH / 2 + 0.09)
    frame.block(spot[:2], ahead, 0.10, 0.10, spot.z - 1.1, spot.z + 0.2)
frame.build("阶梯的侧板与扶手", material("晒白的木料", (0.30, 0.285, 0.25)))

top = float(max(points[np.unique(triangles), 2].max(), max(v.z for v in flax.v)))
print(f"· 山头：{len(triangles)} 个三角形，麻兰 {len(planted)} 丛，最低 {points[np.unique(triangles), 2].min():.2f}，总高 {top:.2f}")
export_model("cape-palliser-bluff", "帕利瑟角的山头", top)
