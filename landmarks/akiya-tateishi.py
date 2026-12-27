"""秋谷立石：海中的立石，以及湾对面的礁盘、小丘与那棵伞形的松树。

立石由五张照片的轮廓凿出，1 m 高程会把直立的岩壁抹成锥形；礁盘与小丘取自国土地理院的 1 m 高程。
"""

import numpy as np
from landmark_blender import Part, export_model, material
from rock import Rock, blocks, inside, largest_only, measured, paint, ragged, simplify
from torii import box, trunk

# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.8

# 由东面看去，立石上半的草丛：[向右, 海拔]，米。向右为 (0.297, 0.955)
ACROSS = np.array((0.297, 0.955), "f4")
GRASS = np.array(
    [(0.3, 9.9), (1.3, 10.1), (2.7, 9.9), (3.5, 9.0), (3.6, 8.0), (3.6, 7.1), (2.8, 7.7), (2.4, 7.9), (1.8, 7.5)]
    + [(1.4, 7.0), (0.8, 6.7), (0.4, 7.1), (0.1, 7.2), (0.5, 8.2)]
)
# 岩顶向东北伸出的灌木：[东, 北, 海拔] 与半径，米
SCRUB = [
    ((0.7, 0.3, 11.5), (0.8, 0.8, 0.5)),
    ((1.1, 1.0, 11.2), (0.8, 0.8, 0.5)),
    ((1.3, 1.6, 10.8), (0.6, 0.6, 0.45)),
]

# 岩洞与裂缝：粗细（半径，米）与途经的各点，位置由照片反查得到，深度为估计
HOLLOWS = [
    # 东面斜着的主裂缝
    (0.17, [(6.0, 1.0, 4.6), (6.1, 0.8, 3.7), (6.1, 0.1, 2.95), (6.1, -0.5, 2.7), (6.2, -1.3, 2.15), (6.0, -2.2, 2.0)]),
    # 由草丛下沿通到南侧的一道
    (0.13, [(5.0, 0.4, 6.4), (5.4, -0.6, 5.6), (5.3, -1.5, 5.3), (4.9, -2.6, 4.4), (4.6, -3.6, 3.9)]),
    # 南面岩脚被浪掏空的一处
    (0.55, [(2.2, -5.3, 1.1), (3.4, -5.1, 1.0), (4.3, -4.7, 0.9)]),
]

# 小丘上的矮松与灌木，位置取自航空照片，高度取自照片的天际线
BUSHES = [
    ((-83.5, 73.0, 7.0), (4.5, 3.4, 1.9)),
    ((-86.0, 62.0, 5.6), (2.4, 3.2, 1.3)),
    ((-80.0, 61.0, 6.2), (3.0, 1.8, 1.0)),
    ((-73.5, 62.8, 6.8), (3.2, 2.2, 1.6)),
    ((-69.5, 65.0, 7.6), (3.4, 3.0, 2.6)),
    ((-69.0, 69.3, 9.6), (3.2, 2.6, 4.6)),
    ((-67.5, 72.5, 8.4), (3.4, 2.8, 3.4)),
    ((-63.5, 74.5, 9.0), (3.0, 2.6, 4.2)),
    ((-61.5, 77.8, 7.2), (2.6, 2.4, 2.8)),
    ((-60.0, 80.2, 5.6), (2.2, 1.8, 2.0)),
]

# 松树的根部，与由东南看去的树形：各层枝叶的 [向右, 离地] 与半宽、半高，米。向右为 (0.441, 0.897)
PINE, PINE_ACROSS = (-83.0, 62.6, 5.6), np.array((0.441, 0.897))
CROWN = [
    ((-1.6, 10.6), (3.6, 1.2)),
    ((-4.4, 9.3), (3.2, 0.9)),
    ((1.4, 10.0), (3.0, 0.9)),
    ((2.4, 7.4), (3.3, 0.8)),
    ((4.4, 7.7), (1.9, 0.55)),
    ((-2.2, 4.4), (3.0, 0.55)),
    ((-4.6, 4.1), (1.8, 0.45)),
    ((-2.8, 2.7), (1.0, 0.35)),
]
STEM = [(0, -0.6, 0.34), (0.05, 1.5, 0.27), (0, 3.4, 0.24), (-0.8, 5.9, 0.21), (-1.9, 8.4, 0.17), (-1.6, 10.6, 0.08)]
BOUGHS = [
    [(0, 3.4, 0.13), (-1.6, 3.9, 0.10), (-4.6, 4.2, 0.05)],
    [(-0.6, 5.3, 0.14), (1.0, 6.4, 0.11), (4.3, 7.6, 0.05)],
    [(-1.5, 7.6, 0.13), (-3.2, 8.7, 0.09), (-5.8, 9.2, 0.04)],
    [(-1.7, 8.2, 0.11), (0.0, 9.4, 0.08), (2.6, 10.0, 0.04)],
]

PALETTE = [
    ("黄褐的岩面", (0.236, 0.152, 0.080)),
    ("风化的岩面", (0.202, 0.131, 0.071)),
    ("岩缝与背阴的岩面", (0.112, 0.078, 0.047)),
    ("浪湿的岩脚", (0.062, 0.050, 0.038)),
    ("草丛", (0.056, 0.076, 0.022)),
    ("灌木", (0.062, 0.060, 0.032)),
]
SHORE_PALETTE = [
    ("礁盘", (0.176, 0.118, 0.070)),
    ("礁盘的暗处", (0.112, 0.078, 0.050)),
    ("水线以下的礁盘", (0.066, 0.054, 0.040)),
    ("坡上的枯草", (0.140, 0.122, 0.058)),
]
NEEDLES = [("松针", (0.030, 0.046, 0.018)), ("向阳的松针", (0.058, 0.080, 0.028))]


def lumps(points, spots):
    """各团枝叶以内多深，米。"""
    return np.max([(1 - np.linalg.norm((points - at) / np.array(size, "f4"), axis=-1)) * min(size) for at, size in spots], axis=0)


def grassy(points):
    """在立石的草丛以内多深，米；草丛只长在东面与北面的上半。"""
    front = inside(GRASS, points[..., :2] @ ACROSS, points[..., 2])
    behind = np.minimum(np.minimum(points[..., 1] - 0.9, points[..., 2] - 7.4), 10.6 - points[..., 2])
    return np.minimum(np.maximum(front, behind), points[..., 0] - 0.6)


def hew(rock, count, seed):
    """以平面削去棱角：岩面上随意取 count 处，各沿略偏的切面削一刀，碎裂的岩石才有平整的棱面。"""
    chance = np.random.default_rng(seed)
    slope = np.stack(np.gradient(rock.field, rock.step), -1)
    skin = np.argwhere((np.abs(rock.field) < rock.step / 2) & (rock.points[..., 2] > 0.8))
    before = rock.field.copy()
    reach = int(3.2 / rock.step)
    for spot in skin[chance.choice(len(skin), count, replace=False)]:
        near = tuple(slice(max(0, k - reach), k + reach + 1) for k in spot)
        around = tuple(slice(max(0, k - 4), k + 5) for k in spot)
        outward = -slope[around].reshape(-1, 3).mean(0)
        outward = outward / np.linalg.norm(outward) + chance.normal(0, 0.16, 3)
        outward /= np.linalg.norm(outward)
        plane = (rock.points[tuple(spot)] - rock.points[near]) @ outward - chance.uniform(0.05, 0.3)
        # 削得太深的地方不是棱角，是旁边凸出的另一块
        deep = before[near] - plane > 0.75
        rock.field[near] = np.where(deep, rock.field[near], np.minimum(rock.field[near], plane))


def hollows(points):
    """各点在岩洞与裂缝中多深，米。"""
    depth = np.full(points.shape[:-1], -9, "f4")
    for radius, spots in HOLLOWS:
        for start, end in zip(np.array(spots, "f4"), np.array(spots[1:], "f4")):
            along, offset = end - start, points - start
            t = np.clip(offset @ along / (along @ along), 0, 1)
            depth = np.maximum(depth, radius - np.linalg.norm(offset - t[..., None] * along, axis=-1))
    return depth


def scrubby(points):
    """岩尖以北的顶上全是灌木。"""
    return np.minimum(points[..., :2] @ ACROSS - 0.2, points[..., 2] - 10.3)


def texture(points):
    """凝灰岩细密的麻点，草丛则蓬松；水下看不见，不占三角形。"""
    stone = 0.24 * ragged(points, (1.3, 0.8, 1.3), 3, seed=9)
    leaves = 0.05 + 0.7 * ragged(points, (0.75, 0.75, 0.6), 2, seed=31)
    leafy = np.clip(np.maximum(np.maximum(grassy(points), scrubby(points)) / 0.3 + 0.5, lumps(points, SCRUB) / 0.3 + 1), 0, 1)
    return (stone + (leaves - stone) * leafy) * np.clip(points[..., 2] + 1, 0, 1)


def shelving(ground, step, drop):
    """水线以下没有高程，岩脚接着往下：每远 1 m 低 drop 米。"""
    for _ in range(10):
        wide = np.pad(np.minimum(ground, 0), 1, "edge")
        ground = np.maximum(ground, np.max([wide[:-2, 1:-1], wide[2:, 1:-1], wide[1:-1, :-2], wide[1:-1, 2:]], 0) - drop * step)
    return ground


def standing():
    (x, y, height), _ = measured("akiya-tateishi")
    rock = Rock((x[0], y[0], DEEP), (x[-1], y[-1], 13.4), 0.13)
    rock.raise_heights(x, y, shelving(np.where(height > 0, height, DEEP - 2), x[1] - x[0], 3))
    rock.settle()
    # 削去棱角会使岩体瘦一圈，先补上。照片多由东面拍摄，量得准的是南北两侧；岩脚的平台与岩顶不补
    slope = np.stack(np.gradient(rock.field), -1)
    sideways = np.abs(slope[..., 1]) / np.maximum(np.linalg.norm(slope, axis=-1), 1e-6)
    rock.field += (0.15 + 0.4 * sideways) * np.interp(rock.points[..., 2], [0.6, 1.6, 8.5, 11], [0, 1, 1, 0]).astype("f4")
    hew(rock, 230, 5)
    rock.field = np.maximum(rock.field, lumps(rock.points, SCRUB))
    rock.roughen(texture, 1.5)
    rock.carve(hollows)
    points, triangles = rock.surface()
    points, triangles, normals = simplify(points, largest_only(points, triangles), 28_000)
    middle = points[triangles].mean(1)
    patchy, tufts = ragged(middle, (2.4, 1.6, 1.8), 3, seed=21), ragged(middle, (0.7, 0.7, 0.6), 2, seed=35)
    scrub = np.maximum(scrubby(middle) - 0.2, lumps(middle, SCRUB) + 0.2) > 0.2 * tufts
    grass = grassy(middle) > 0.25 * tufts
    kinds = np.select(
        [scrub | (grass & (tufts > 0.12)), grass, middle[:, 2] < 0.95 + 0.35 * patchy, hollows(middle) > -0.05, patchy < -0.18],
        [5, 4, 3, 2, 1],
        0,
    )
    paint(points, triangles, normals, kinds, PALETTE)
    return points, triangles


def headland():
    """礁盘与小丘。往东并入沙滩，在那里沉到地面以下。"""
    (x, y, height), _ = measured("akiya-tateishi-reef")
    east, north = np.meshgrid(x, y)
    beach = np.clip((east + 54 - 0.25 * np.maximum(north - 60, 0)) / 8, 0, 1) * 4
    # 1 m 高程把礁盘临水的立壁抹成了缓坡，补回来
    ledge = 0.7 * np.clip(height / 0.5, 0, 1) * np.clip((-66 - east) / 6, 0, 1)
    ground = np.where(height > 0, height + ledge - beach, DEEP - 2)
    # 航空照片中没有的两片水面上的假高程
    ground = np.where((north > 95 - 0.4 * (east + 80)) & (east < -62), DEEP - 2, ground)
    rock = Rock((x[0] + 1, y[0] + 1, DEEP), (x[-1] - 1, y[-1] - 1, 16), 0.42)
    rock.raise_heights(x, y, shelving(ground, x[1] - x[0], 0.8))
    rock.settle(3)

    def rough(points):
        slabs, gap = blocks(points, (4, 3, 1.4), seed=14)
        stone = 0.5 * slabs - 0.4 * np.clip(1 - gap / 0.15, 0, 1) + 0.75 * ragged(points, (2.4, 2.4, 1.5), 3, seed=19) + 0.1
        turf = 0.12 * ragged(points, (2, 2, 2), 2, seed=23)
        amount = stone + (turf - stone) * np.clip((points[..., 2] - 2.8) / 1.2, 0, 1)
        return amount * np.clip(points[..., 2] + 1, 0, 1)

    rock.roughen(rough, 3)
    points, triangles = rock.surface()
    points, triangles, normals = simplify(points, largest_only(points, triangles, 400), 17_000)
    middle = points[triangles].mean(1)
    upward = normals[triangles].mean(1)[:, 2]
    patchy = ragged(middle, (5, 5, 3), 3, seed=25)
    kinds = np.select(
        [middle[:, 2] < 0.45 + 0.3 * patchy, (middle[:, 2] > 3.6 + patchy) & (upward > 0.45), upward + patchy < 0.55],
        [2, 3, 1],
        0,
    )
    paint(points, triangles, normals, kinds, [(f"岸上 · {name}", rgb) for name, rgb in SHORE_PALETTE])
    return len(triangles)


def foliage(spots, step, count, floor):
    """一簇簇的枝叶，其间透光；floor 以下的不要。"""
    at, size = (np.array([spot[k] for spot in spots], "f4") for k in (0, 1))
    leaves = Rock((*(at - size).min(0)[:2] - 1, floor), (at + size).max(0) + 1, step)
    leaves.field = lumps(leaves.points, spots)
    leaves.roughen(lambda p: 1.5 * ragged(p, (1.5, 1.5, 0.8), 2, seed=41) - 0.12, 1.2)
    points, triangles, normals = simplify(*leaves.surface(), count)
    upward = normals[triangles].mean(1)[:, 2]
    paint(points, triangles, normals, (upward > 0.35).astype(int), NEEDLES)
    return points[:, 2].max()


def pine():
    """伞形的松树：几层平展的枝叶，树干微曲。"""
    root = np.array(PINE)
    aside, away = np.array((*PINE_ACROSS, 0)), np.array((-PINE_ACROSS[1], PINE_ACROSS[0], 0))
    # 照片都从同一侧拍摄，前后各伸出多远为估计
    depths = np.resize((0.35, -0.3, 0.1, -0.25, 0.2), len(CROWN))
    layers = [
        (root + aside * right + away * depth * wide + (0, 0, up), (wide, wide, tall))
        for ((right, up), (wide, tall)), depth in zip(CROWN, depths)
    ]
    wood = Part()
    for line in [STEM, *BOUGHS]:
        trunk(wood, [(*(root + aside * right + (0, 0, up)), radius) for right, up, radius in line], 9)
    wood.build("松树 · 树干", material("树皮", (0.090, 0.060, 0.042)))
    return foliage(layers, 0.17, 8_000, root[2] + 1.6)


points, triangles = standing()
post = Part()
box(post, (6.4, 6.65), (2.05, 2.3), (0.5, 1.6))
post.build("石桩", material("白石", (0.52, 0.50, 0.46)))
ashore = headland()
foliage(BUSHES, 0.22, 9_000, 3)
top = pine()
print(f"· 秋谷立石：立石 {len(triangles)} 个三角形、最高 {points[:, 2].max():.2f} m，礁盘 {ashore} 个；树顶 {top:.2f} m")
export_model("akiya-tateishi", "秋谷立石", top)
