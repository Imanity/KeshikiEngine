"""分裂苹果岩：浅海里劈成两半的圆石，与它脚下的石堆。原点在两瓣之间，海拔的零点为平均海面。

两瓣各为一个圆背（绕中心的半径，每隔几度一个）与一张微弯的劈面，取两者之内；数值由十张照片的轮廓与
1 m 点云一并求得，存在 measured 中。四周的石头逐块取自 0.1 m 航空影像，高度取自点云。
"""

import numpy as np
from landmark_blender import Part, export_model, material
from rock import MEASURED, Rock, blocks, largest_only, paint, ragged, refine, sample, simplify

# 底面沉到低潮的水面以下
DEEP = -2.6
# 两瓣底下没有照片，落在石堆上为止
UNDER = {"A": 0.6, "B": 0.95}

# 大石：[东, 北]，长、宽的一半，长轴的方位角，顶面的海拔；末一项越大越方
LARGE = [
    # 朝海一侧两块圆顶的大石，外侧各连着低一层的一块
    ((10.5, -6.5), (3.9, 2.5), 8, 2.62, 2.6),
    ((12.6, -5.9), (3.3, 2.2), 152, 0.85, 2.6),
    ((10.5, 3.0), (2.9, 1.7), 38, 2.05, 2.8),
    ((8.4, 0.1), (2.2, 1.2), 16, 2.0, 3.2),
    ((11.2, 1.6), (2.4, 1.9), 40, 1.25, 2.6),
    # 东端脚下的白石块，与旁边的两块
    ((4.05, 0.6), (1.2, 0.72), 176, 2.92, 4.5),
    ((2.95, 1.2), (0.55, 0.5), 160, 2.2, 3),
    ((5.85, 1.0), (1.95, 0.95), 176, 1.72, 3.4),
    ((5.2, 4.3), (1.7, 1.15), 170, 1.72, 3.2),
    ((3.9, 2.8), (0.95, 0.8), 100, 1.3, 3),
    ((3.7, 5.2), (0.65, 0.5), 10, 1.5, 3),
    ((6.2, 6.3), (1.0, 0.7), 65, 1.0, 3),
    # 北瓣背后的白石与它外侧的两块
    ((1.55, 6.2), (1.95, 1.4), 172, 2.42, 3.6),
    ((1.5, 4.7), (1.2, 1.0), 120, 2.25, 3),
    ((3.8, 8.9), (1.5, 1.2), 170, 1.15, 3),
    ((-1.9, 6.6), (1.8, 1.1), 72, 1.6, 2.6),
    # 南瓣下面的平石
    ((3.0, -3.0), (2.4, 1.6), 72, 1.36, 3.4),
    ((5.4, -2.7), (1.7, 1.0), 24, 1.05, 2.8),
    ((-2.9, -3.9), (1.9, 0.95), 62, 1.5, 2.8),
    # 西端：骷髅模样的小石，与由两瓣底下伸出来的大石
    ((-7.0, 3.1), (1.45, 1.25), 30, 1.0, 2.2),
    ((-5.9, -1.9), (3.1, 1.75), 162, 1.12, 2.3),
    ((-7.8, -0.4), (1.4, 0.75), 38, 0.82, 2.4),
    ((-4.7, 1.8), (1.6, 1.2), 60, 0.95, 2.6),
    ((-1.2, 0.6), (3.0, 1.4), 72, 0.9, 2.6),
    # 两瓣底下的垫石，从外面看不见
    ((-2.7, 3.1), (2.7, 2.2), 72, 1.6, 4),
    ((-0.2, -0.9), (2.3, 1.5), 72, 1.4, 3),
]
SMALL = [
    ((-17.4, 16.3), (2.0, 1.4), 100, -0.4),
    ((-17.2, 12.8), (2.2, 1.25), 155, -0.5),
    ((-12.0, 15.6), (1.75, 1.7), 45, 0.25),
    ((-14.4, 13.4), (1.3, 0.75), 65, 0.05),
    ((-12.9, 11.4), (1.1, 1.05), 20, -0.3),
    ((-14.3, 10.2), (1.6, 1.2), 150, 0.2),
    ((-16.8, 7.7), (1.8, 1.1), 170, -0.4),
    ((-10.6, 5.6), (1.4, 1.0), 20, 0.32),
    ((-9.5, 3.7), (1.1, 0.75), 45, 0.1),
    ((-7.9, 5.7), (1.2, 0.9), 150, -0.3),
    ((-6.3, 11.3), (1.2, 1.2), 20, -0.1),
    ((-6.6, 9.8), (1.2, 1.0), 130, -0.4),
    ((-3.9, 8.5), (1.6, 1.4), 90, 0.4),
    ((-8.1, 8.0), (1.1, 1.0), 120, -0.35),
    ((-8.6, 9.1), (1.1, 0.8), 80, -0.5),
    ((-10.6, 8.0), (0.9, 0.7), 40, 0.0),
    ((-14.3, 6.3), (1.5, 0.8), 55, -0.1),
    ((-6.3, 7.1), (1.1, 0.8), 160, -0.2),
    ((-12.5, 2.2), (1.3, 1.1), 40, 0.22),
    ((-11.3, 0.5), (2.0, 1.1), 40, 0.5),
    ((-14.5, -0.2), (1.6, 1.3), 130, -0.1),
    ((-9.4, 0.6), (0.85, 0.75), 60, 0.2),
    ((-8.6, 1.8), (1.0, 0.7), 20, 0.5),
    ((-5.3, -5.9), (2.4, 1.5), 100, 0.1),
    ((-6.7, -3.8), (1.5, 0.85), 70, 0.0),
    ((-10.6, -3.6), (1.3, 0.9), 40, -0.3),
    ((-11.7, -10.0), (1.5, 1.2), 90, -0.5),
    ((-21.5, 5.5), (1.9, 1.4), 120, -0.1),
    ((-20.5, 9.7), (1.2, 0.6), 60, -0.5),
    ((0.5, 9.0), (1.6, 1.0), 80, 0.0),
    ((5.6, 11.2), (1.6, 1.0), 100, -0.4),
    ((8.0, 4.3), (1.8, 1.6), 20, 0.3),
    ((8.9, 8.4), (1.5, 1.0), 60, 0.05),
    ((11.0, 7.2), (0.9, 0.8), 60, -0.3),
    ((10.4, 10.8), (1.0, 1.0), 0, -0.4),
    ((8.5, 12.2), (0.9, 0.8), 40, -0.5),
    ((17.6, 7.6), (2.1, 1.6), 42, 0.3),
    ((6.6, -6.4), (1.8, 0.95), 75, 0.35),
    ((0.6, -5.7), (1.2, 0.9), 10, 0.3),
    ((1.2, -7.7), (0.85, 0.7), 100, -0.4),
    ((22.5, -9.0), (3.0, 2.0), 20, -0.35),
]
# 石堆底下连成一片的礁盘：中心，长、宽的一半，长轴的方位角，顶面的海拔
SHELVES = [((-1.0, 3.0), (17.5, 10.0), 105, -0.75), ((-9.0, 23.5), (6.0, 2.2), 78, -0.2), ((-6.0, 20.5), (6.0, 3.0), 60, -0.9)]
# 北瓣顶上的一小丛灌木
SHRUB = [((-3.05, 3.35, 6.42), 0.26), ((-3.3, 3.45, 6.3), 0.24), ((-2.85, 3.5, 6.36), 0.2)]

PALETTE = [
    ("灰白的花岗岩", (0.385, 0.36, 0.32)),
    ("风化的花岗岩", (0.315, 0.29, 0.25)),
    ("长黑苔的岩面", (0.088, 0.090, 0.068)),
    ("黄色的地衣", (0.30, 0.195, 0.05)),
    ("半黑的岩面", (0.175, 0.165, 0.135)),
    ("黄褐的岩面", (0.235, 0.185, 0.125)),
    ("岩脚的褐石", (0.125, 0.098, 0.070)),
    ("岩脚的暗褐石", (0.082, 0.064, 0.047)),
    ("锈红的岩面", (0.235, 0.125, 0.065)),
    ("贻贝与藻的黑带", (0.040, 0.038, 0.034)),
]


def half(points, data, name):
    """在一瓣以内多深，米：圆背与劈面中较浅的一个。"""
    offset = points - data["middle" + name]
    away = np.linalg.norm(offset, axis=-1)
    latitude = np.degrees(np.arcsin(np.clip(offset[..., 2] / np.maximum(away, 1e-6), -1, 1)))
    bearing = np.degrees(np.arctan2(offset[..., 0], offset[..., 1])) % 360
    radius = data["r" + name].astype("f4") / 100
    back = sample(np.arange(0, 361, 7.5), np.linspace(-90, 90, 37), radius, bearing, latitude) - away
    origin, along, up, outward = data["face" + name]
    s, t, n = ((points - origin) @ axis for axis in (along, up, outward))
    s, t = np.clip(s, -6, 6), np.clip(t, -6, 6)
    bend = sum(k * term for k, term in zip(data["bend" + name], (1, s, t, s * s, s * t, t * t)))
    return np.minimum(np.minimum(back, bend - n), points[..., 2] - UNDER[name])


def stone(points, middle, size, bearing, top, square=2.6):
    """在一块石头以内多深，米：略方的椭球，中心在石脚以上三成多的高处，再以几个平面削出棱角。"""
    a = np.radians(bearing)
    east, north = points[..., 0] - middle[0], points[..., 1] - middle[1]
    foot = -1.3
    level = foot + 0.35 * (top - foot)
    # 半高以下直落到底，石头才不会悬在水里
    unit = np.stack(
        [(east * np.sin(a) + north * np.cos(a)) / size[0], (east * np.cos(a) - north * np.sin(a)) / size[1], np.maximum(points[..., 2] - level, 0) / (top - level)],
        -1,
    ).astype("f4")
    reach = (np.abs(unit) ** square).sum(-1) ** (1 / square)
    chance = np.random.default_rng([int(10 * abs(middle[0])), int(10 * abs(middle[1]))])
    for _ in range(9):
        facet = chance.normal(0, 1, 3) * (1, 1, 0.8)
        facet[2] = abs(facet[2])
        facet /= np.linalg.norm(facet)
        reach = np.maximum(reach, unit @ facet.astype("f4") / chance.uniform(0.84, 1.02))
    return (1 - reach) * min(size[1], top - level)


def pile(points, stones):
    return np.max([stone(points, *each) for each in stones], axis=0)


def pitted(points):
    """石堆的岩面：被浪磨圆，又蚀出坑窝。"""
    return 0.24 * ragged(points, (1.2, 1.2, 0.8), 3, seed=4) + 0.07 * ragged(points, (0.4, 0.4, 0.35), 2, seed=9)


def heap(points):
    """礁盘上散着拳头到半米大的碎石。"""
    out, gap = blocks(points, (1.1, 1.0, 0.8), seed=3)
    return 0.28 * out - 0.35 * np.clip(0.12 - gap, 0, 0.12) / 0.12


def cracks(points):
    """北瓣西端两道剥落的层理：在其上多高，米；别处为大数。"""
    east, north, up = np.moveaxis(points, -1, 0)
    wander = 0.14 * ragged(points, (0.8, 0.8, 0.8), 2, seed=23)
    away = 9.0 * ((east > -2.5) | (north < 0.2))
    return [up - level + bow * (north - middle) ** 2 - wander + away for level, bow, middle in ((3.9, 0.06, 3.4), (2.35, -0.05, 2.6))]


def grainy(points):
    """两瓣的岩面：粗粒的花岗岩；层理以上比以下凸出几厘米。"""
    skin = 0.08 * ragged(points, (1.1, 1.1, 0.9), 3, seed=14) + 0.05 * ragged(points, (0.3, 0.3, 0.26), 2, seed=19)
    for edge in cracks(points):
        skin -= 0.055 * np.exp(np.minimum(edge, 0) / 0.4) * (edge < 0)
    return skin


data = np.load(MEASURED / "split-apple-rock.npz")
apple = Rock((-7.4, -4.6, 0.4), (4.2, 7.2, 7.1), 0.075)
apple.field = np.maximum(half(apple.points, data, "A"), half(apple.points, data, "B")).astype("f4")
apple.settle(0.6)
apple.roughen(grainy, 0.5)

group = Rock((-10, -11.5, DEEP), (15.5, 11, 3.4), 0.11)
group.field = pile(group.points, LARGE).astype("f4")
# 骷髅石：宽肩上顶着一个前倾的圆头，朝岸的一面有两个浅窝
for middle, size in (((-7.15, 3.15, 1.62), (0.78, 0.86, 0.72)), ((-6.9, 3.0, 0.75), (1.3, 1.25, 0.95))):
    ball = 1 - np.linalg.norm((group.points - np.array(middle, "f4")) / np.array(size, "f4"), axis=-1)
    group.field = np.maximum(group.field, 0.7 * ball)
for middle in ((-7.85, 2.95, 1.62), (-7.7, 3.7, 1.55), (-7.95, 3.3, 1.2)):
    group.field = np.minimum(group.field, np.linalg.norm((group.points - np.array(middle, "f4")) / np.array((1, 1, 0.8), "f4"), axis=-1) - 0.3)
group.settle(1)
group.roughen(pitted, 0.8)

apron = Rock((-24.5, -13, DEEP), (26, 27, 0.9), 0.17)
apron.field = np.maximum(pile(apron.points, SMALL), pile(apron.points, [(*shelf, 5) for shelf in SHELVES])).astype("f4")
apron.settle(1)
apron.roughen(lambda p: pitted(p) + heap(p) * np.clip((-0.35 - p[..., 2]) / 0.2, 0, 1), 0.8)

def split_colors(middle, facing):
    """两瓣：劈面与向阳处灰白，背阴的南面与岩脚长黑苔，地衣一道道沿棱边往下淌。"""
    patchy, fine = ragged(middle, (1.5, 1.5, 1.3), 3, seed=21), ragged(middle, (0.3, 0.3, 0.55), 2, seed=35)
    up, northern = middle[:, 2], half(middle, data, "A") > half(middle, data, "B")
    toward = np.where(northern, facing @ data["faceA"][3], facing @ data["faceB"][3])
    shade = np.clip(-0.15 - facing[:, 1], 0, 0.5) * 2 * (toward < 0.7) * np.clip((6.2 - up) / 1.2, 0, 1)
    wet = np.clip((np.where(northern, 1.5, 2.3) - up) / 0.7, 0, 1)
    dark = np.maximum(shade * np.where(northern, 0.8, 1.05), wet)
    moss = dark + (0.25 + 0.75 * np.minimum(1, 2 * dark)) * (0.6 * patchy + 0.8 * fine)
    streak = ragged(np.column_stack([middle[:, :2], 0.15 * up]), (0.5, 0.5, 0.5), 2, seed=44) + 0.5 * fine
    yellow = (np.abs(toward - 0.5) < 0.3) & (streak > 0.42) & (up > 1.9) & (up < 5.9)
    olive = (shade > 0.15) & (streak > 0.55) & (up < 4.6)
    # 裂缝断断续续
    crack = (np.abs(cracks(middle)[0]) < 0.04) & (ragged(middle, (1.4, 1.4, 1.4), 2, seed=52) > 0.05)
    return np.select([yellow | olive, moss > 0.85, (moss > 0.5) | crack, patchy + 0.8 * fine < -0.25], [3, 2, 4, 1], 0)


def stone_colors(middle, facing):
    """石堆：几块高的顶上被海鸟染白，往下是锈红与黄褐色，常被潮水淹没的部分深褐，间有一圈贻贝与藻。"""
    patchy, fine = ragged(middle, (1.5, 1.5, 1.2), 3, seed=21), ragged(middle, (0.35, 0.35, 0.3), 2, seed=35)
    east, north, up = middle.T
    level = up + 0.35 * patchy + 0.35 * fine
    perched = ((east > 2.4) & ((north > -1.2) | (east > 7)) | (north > 4)) & (facing[:, 2] > -0.1)
    mussels = (np.abs(level - 0.45) < 0.3) & (east > 6.5) & (fine > -0.1)
    rusty = (east > 5) & (patchy > -0.1)
    return np.select([perched & (level > 1.5), perched & (level > 1.3), level > 0.95, mussels], [0, 1, np.where(rusty, 8, 5), 9], np.where(patchy + 0.8 * fine < 0, 7, 6))


for name, rock, count, longest, colors in (("石", group, 11_000, 0.48, stone_colors), ("礁盘", apron, 7_000, 1.3, stone_colors), ("两瓣", apple, 11_000, 0.26, split_colors)):
    points, triangles = rock.surface()
    triangles = largest_only(points, triangles, 60)
    a, b, c = (points[triangles[:, k]] for k in range(3))
    # 底面看不见，不占三角形
    triangles = triangles[~(np.maximum(np.maximum(a[:, 2], b[:, 2]), c[:, 2]) < rock.low[2] + 0.05)]
    points, triangles, normals = simplify(points, triangles, count)
    points, triangles, normals = refine(points, triangles, normals, lambda p, reach=longest: np.where(p[:, 2] > -0.2, reach, 3 * reach))
    kinds = colors(points[triangles].mean(1), normals[triangles].mean(1))
    print(name, len(triangles), "个三角形")
    paint(points, triangles, normals, kinds, [(f"{name} · {title}", rgb) for title, rgb in PALETTE], np.full(len(triangles), 0.93))

shrub = Part()
chance = np.random.default_rng(8)
for (x, y, z), size in SHRUB:
    for _ in range(26):
        spot = np.array((x, y, z)) + chance.normal(0, 0.42, 3) * size
        k = len(shrub.v)
        shrub.v.extend((spot + 0.07 * chance.normal(0, 1, (4, 3)) * (1, 1, 0.5)).tolist())
        if np.linalg.det(np.array(shrub.v[k + 1 : k + 4]) - shrub.v[k]) < 0:
            shrub.v[k + 1], shrub.v[k + 2] = shrub.v[k + 2], shrub.v[k + 1]
        for corners in ((0, 2, 1), (0, 1, 3), (1, 2, 3), (0, 3, 2)):
            shrub.face(*(k + i for i in corners))
shrub.build("岩顶的灌木", material("岩顶的灌木", (0.045, 0.062, 0.022)))

export_model("split-apple-rock", "分裂苹果岩", 6.66)
