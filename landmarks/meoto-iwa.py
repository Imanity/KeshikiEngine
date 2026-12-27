"""二见浦的夫妇岩：岩形由十九张照片的天际线推算，岩上的小鸟居与注连绳的位置由照片联合求解。"""

from math import cos, pi, sin

import numpy as np
from landmark_blender import Part, export_model, material
from mathutils import Vector
from rock import Rock, bedded, blocks, largest_only, measured, paint, ragged, simplify
from torii import beam, loft, trunk

# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.6
# 男岩、离步道最近的女岩与四周的礁石各自的三角形数
HUSBANDS, WIFES, FAR = 27_000, 20_000, 4_000

# 片岩的层面倾向西北
LAYERS = (-0.35, 0.3, 0.89)

# 岩脚的石块：中心的东、北、海拔，半径与长轴的方位（度）。位置取自照片与航空照片，形状为示意
STONES = [
    # 女岩脚下的平台
    (0.4, -14.9, -0.15, 1.9, 1.1, 0.8, 80),
    (3.0, -16.7, -0.25, 1.1, 1.0, 0.75, 0),
    (4.7, -16.6, -0.3, 1.4, 1.1, 0.8, 100),
    (6.4, -15.6, -0.3, 1.8, 1.2, 0.75, 70),
    (7.9, -13.9, -0.35, 1.4, 1.0, 0.75, 40),
    (5.6, -13.6, -0.4, 1.4, 1.2, 0.8, 0),
    # 男岩西南的卵石滩
    (-5.6, -4.6, -0.3, 1.1, 0.8, 0.6, 20),
    (-6.2, -6.2, -0.4, 1.0, 0.8, 0.6, 60),
    (-4.8, -6.4, -0.2, 0.9, 0.7, 0.6, 10),
    (-5.3, -7.8, -0.4, 1.1, 0.8, 0.6, 110),
    (-3.7, -8.2, -0.2, 0.9, 0.7, 0.55, 70),
    (-3.0, -9.0, -0.3, 1.0, 0.7, 0.6, 95),
    (-7.3, -5.0, -0.6, 1.0, 0.8, 0.6, 0),
    # 两岩之间的碎石
    (3.3, -5.5, -0.2, 0.9, 0.7, 0.7, 30),
    (4.4, -4.5, -0.1, 0.8, 0.7, 0.7, 120),
    (5.3, -3.5, -0.2, 0.9, 0.7, 0.7, 60),
    (4.2, -5.5, -0.5, 0.7, 0.6, 0.6, 0),
    (5.3, -4.4, -0.5, 0.7, 0.6, 0.6, 80),
    # 男岩北脚的低礁
    (2.6, 7.8, -0.4, 2.6, 2.3, 0.85, 20),
    # 东面的孤石
    (12.2, -5.5, -0.35, 1.25, 1.0, 0.85, 60),
]

PALETTE = [
    ("片岩", (0.070, 0.074, 0.062)),
    ("片岩的暗面", (0.053, 0.056, 0.048)),
    ("片岩的亮面", (0.090, 0.093, 0.080)),
    ("浪湿的基部", (0.046, 0.039, 0.030)),
    ("潮间的褐藻与牡蛎", (0.086, 0.065, 0.043)),
    ("女岩的灰白岩面", (0.142, 0.141, 0.130)),
    ("岩顶的鸟粪与地衣", (0.180, 0.177, 0.160)),
]


def stones(points):
    """在各石块以内多深，米。"""
    depth = np.full(points.shape[:-1], -9, "f4")
    for east, north, up, long, short, tall, bearing in STONES:
        # 下半直立到底：向内收的话，岩脚会有一个个坑，里面映着海面
        a, b, c = points[..., 0] - east, points[..., 1] - north, np.maximum(points[..., 2] - up, 0)
        s, t = sin(bearing * pi / 180), cos(bearing * pi / 180)
        # 四次方的超椭球，比卵石方正些
        reach = (((a * s + b * t) / long) ** 4 + ((a * t - b * s) / short) ** 4 + (c / tall) ** 4) ** 0.25
        depth = np.maximum(depth, (1 - reach) * min(long, short, tall))
    return depth


def schist(p):
    """片岩的薄层一叶叶翘起，又被节理切成块；岩脚被浪打散，块更大、更零乱。"""
    bent = p + 0.3 * np.stack([ragged(p, (1.6, 1.6, 1.6), 2, seed=40 + axis) for axis in range(3)], -1)
    leaves = np.tanh(3 * bedded(bent, LAYERS, 0.5, 2.6, 2, seed=5))
    big, seam = blocks(bent, (1.5, 1.5, 1.0), seed=3)
    small, slit = blocks(bent, (0.6, 0.6, 0.45), seed=9)
    low = np.clip(1.2 - p[..., 2], 0, 1)
    cracked = 0.16 * np.clip(1 - seam / 0.14, 0, 1) + 0.07 * np.clip(1 - slit / 0.2, 0, 1)
    shape = 0.13 * leaves + (0.12 + 0.06 * low) * big + 0.13 * small - cracked + 0.10 * ragged(p, (2.5, 2.5, 1.5), 2, seed=21) + 0.05
    # 水下的部分看不见，留得光滑，三角形便省给水面以上
    return shape * np.clip((p[..., 2] + 0.8) / 0.4, 0, 1)


(x, y, height), _ = measured("meoto-iwa")
east, north = np.meshgrid(x, y)
# 尖的岩头被推算时的平滑削低了，按照片补回
height = height + np.where(height > 5, 0.18 * np.exp(-((east - 0.5) ** 2 + (north + 2.8) ** 2) / 0.8), 0)
couple = (np.abs(east) < 9) & (north < 9)
SOUTH = -11.0


def body_of(chosen, low, high, step, count, extra, rugged=1):
    rock = Rock((*low, DEEP), (*high, height[chosen].max() + 0.6), step)
    rock.raise_heights(x, y, np.where(chosen & (height > 0), height, DEEP - 3))
    if extra:
        rock.field = np.maximum(rock.field, stones(rock.points))
    rock.settle()
    rock.roughen(lambda p: rugged * schist(p), 0.8)
    points, triangles = rock.surface()
    return rock, *simplify(points, largest_only(points, triangles), count)


husband, *one = body_of(couple & (north > SOUTH), (-9.5, SOUTH), (14, 11), 0.09, HUSBANDS, True)
wife, *two = body_of(couple & (north < SOUTH), (-3, -19.5), (11, SOUTH), 0.07, WIFES, True, 0.55)
_, *three = body_of(~couple, (-37, -11), (24.5, 37), 0.25, FAR, False)
points, normals = (np.vstack([body[k] for body in (one, two, three)]) for k in (0, 2))
before = np.cumsum([0, len(one[0]), len(two[0])])
triangles = np.vstack([body[1] + start for body, start in zip((one, two, three), before)])
middle = points[triangles].mean(1)
upward = normals[triangles].mean(1)[:, 2]
patchy = ragged(middle, (1.1, 1.1, 0.8), 3, seed=23)
wide = ragged(middle, (4, 4, 3), 2, seed=31)
pale = (np.hypot(middle[:, 0] - 3.4, middle[:, 1] + 14.2) < 2.3) & (middle[:, 2] > 0.9)
up = middle[:, 2]
streaks = bedded(middle, LAYERS, 0.3, 2.2, 2, seed=7)
tone = 0.7 * streaks + 0.5 * patchy + 0.5 * wide + 0.35 * upward
tide = 0.55 + 0.35 * wide + 0.25 * patchy
kinds = np.select(
    [
        up < 0.05 + 0.3 * patchy,
        (up < tide) & (tone > 0.05),
        up < tide,
        pale & (up > 2.55 + 0.3 * patchy) & (upward > 0.45),
        pale & (tone > 0.2),
        (tone > 0.42) | (pale & (tone > -0.15)),
        tone > 0.02,
    ],
    [3, 4, 3, 6, 5, 2, 0],
    1,
)
paint(points, triangles, normals, kinds, PALETTE)

straw = material("注连绳", (0.365, 0.245, 0.115))
frayed = material("注连绳的穗", (0.270, 0.180, 0.085))
wood = material("鸟居的木", (0.330, 0.310, 0.275))
concrete = material("鸟居的石座", (0.330, 0.325, 0.305))

# 五股并行的绳；股的半径，米
STRANDS, THICK = 5, 0.062
# 男岩与女岩上的绳结，以及绳在两结之间下垂多少
HUSBAND, WIFE, SAG = np.array((-0.91, -5.75, 5.1)), np.array((2.41, -13.56, 2.44)), 1.4


def cord(part, spots, radius=THICK, sides=6):
    """沿各点的一股绳；半径略有起伏，远看便有搓捻的样子。"""
    spots = np.array(spots, float)
    ahead = np.gradient(spots, axis=0)
    rings = []
    for k, (spot, way) in enumerate(zip(spots, ahead)):
        way = way / np.linalg.norm(way)
        aside = np.cross(way, (0, 0, 1))
        aside /= np.linalg.norm(aside)
        above = np.cross(aside, way)
        wide = radius * (1.12 if k % 2 else 0.92)
        rings.append([tuple(spot + wide * (aside * cos(2 * pi * j / sides) + above * sin(2 * pi * j / sides))) for j in range(sides)])
    loft(part, rings, True)


def around(rock, axis, way, up, widest):
    """自离轴 widest 米处沿水平方向向里，岩面离轴多远。"""
    out = np.arange(widest, 0.2, -0.04)
    spots = np.column_stack([axis[0] + out * way[0], axis[1] + out * way[1], np.full(len(out), up)])
    cell = np.clip(np.rint((spots - rock.low) / rock.step).astype(int), 0, rock.shape - 1)
    solid = rock.field[tuple(cell.T)] > 0
    return out[solid.argmax()] if solid.any() else 0.3


def girdle(part, rock, axis, levels, widest, count):
    """绕岩一圈的绳：levels 为各方位（度）处绳的海拔，绳贴着岩面，跨过凹处。"""
    bearings = np.linspace(0, 2 * pi, count, endpoint=False)
    heights = np.interp(np.degrees(bearings), *zip(*levels), period=360)
    for strand in range(STRANDS):
        up = heights + (strand - (STRANDS - 1) / 2) * THICK * 1.35
        reach = np.array([around(rock, axis, (sin(b), cos(b)), z, widest) for b, z in zip(bearings, up)])
        # 绷紧的绳不会陷进凹处。推算岩形的轮廓已经把绳的厚度算在内，这里不再加
        for _ in range(4):
            reach = np.maximum(reach, (np.roll(reach, 1) + np.roll(reach, -1)) / 2)
        reach -= THICK * 0.8
        spots = np.column_stack([axis[0] + reach * np.sin(bearings), axis[1] + reach * np.cos(bearings), up])
        cord(part, np.vstack([spots, spots[:1]]))


rope, tassel = Part(), Part()
girdle(rope, husband, (0.2, -3.5), [(0, 5.8), (40, 5.85), (90, 5.85), (130, 5.4), (165, 5.5), (185, 5.3), (205, 5.1), (235, 5.3), (270, 5.5), (315, 5.7)], 4, 48)
girdle(rope, wife, (3.4, -14.2), [(0, 2.45), (300, 2.4), (330, 2.4)], 2.4, 32)

span = WIFE - HUSBAND
aside = np.array((-span[1], span[0], 0)) / np.hypot(span[0], span[1])


def hang(t, strand):
    """两岩之间的绳：五股在两端收拢，中间散开成一排。"""
    spread = (strand - (STRANDS - 1) / 2) * (0.03 + 0.10 * min(1, 4 * t * (1 - t) * 1.3))
    return HUSBAND + span * t + aside * spread - np.array((0, 0, 4 * SAG * t * (1 - t)))


for strand in range(STRANDS):
    cord(rope, [hang(t, strand) for t in np.linspace(0, 1, 34)])
    for t in (0.22, 0.36, 0.52, 0.68, 0.85):
        top = hang(t, strand)
        trunk(tassel, [(*(top + (0, 0, down)), wide) for down, wide in ((-0.55, 0.095), (-0.18, 0.06), (0.07, 0.085))], 7)
# 绳结处缠紧的一段
for end, way in ((HUSBAND, hang(0.05, 2) - HUSBAND), (WIFE, hang(0.94, 2) - WIFE)):
    way = way / np.linalg.norm(way)
    cord(rope, [end + way * s for s in (-0.18, -0.05, 0.1, 0.25, 0.4)], 0.17, 9)

# 岩上的小鸟居：两柱的中点、柱脚的海拔与笠木的方向
SPOT, SILL, ALONG = np.array((-0.69, -4.26)), 6.32, np.array((0.60, -0.80))
gate, base = Part(), Part()
for side in (-1, 1):
    trunk(gate, [(side * 0.245, 0, 0, 0.036), (side * 0.215, 0, 0.62, 0.030)], 10)
    loft(base, [[(side * 0.245 + a * half, b * half, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for half, z in ((0.17, -0.5), (0.13, 0.03))])
beam(gate, lambda t: [(0.38 * t, y, z) for y, z in ((-0.05, 0.62), (0.05, 0.62), (0.06, 0.71), (-0.06, 0.71))])
beam(gate, lambda t: [(0.25 * t, y, z) for y, z in ((-0.02, 0.45), (0.02, 0.45), (0.02, 0.50), (-0.02, 0.50))])
for part in (gate, base):
    part.v = [Vector((*(SPOT + ALONG * p.x + np.array((-ALONG[1], ALONG[0])) * p.y), SILL + p.z)) for p in part.v]
rope.build("08 · 注连绳", straw)
tassel.build("09 · 绳穗", frayed)
gate.build("10 · 小鸟居", wood)
base.build("11 · 鸟居的石座", concrete)
top = SILL + 0.71
print(f"· 夫妇岩：岩石 {len(triangles)} 个三角形，男岩高 {points[:, 2].max():.2f} m，鸟居顶 {top:.2f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("meoto-iwa", "二见夫妇岩", max(top, points[:, 2].max()))
