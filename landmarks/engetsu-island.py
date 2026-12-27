"""白滨的圆月岛：高度由照片的天际线与两幅航拍的影子推算，圆洞的断面量自十张照片中的透空处。"""

import numpy as np
from landmark_blender import export_model
from rock import Rock, arch, bedded, inside, largest_only, measured, paint, ragged, simplify

STEP = 0.5
# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -2.5
TRIANGLES = 58_000
# 各张照片的误差不一，取其中最小的一个便普遍偏小；按各照片中的差补回：顶上与四周，米
LOW_BY, NARROW_BY = 0.5, 0.5

# 圆洞在东壁处的断面，自南向北依次为 [北, 海拔]；往西每走 1 m，断面北移 0.3 m
HOLE_EAST, HOLE_TURN = 8.0, 0.3
HOLE = np.array(
    [(-5.8, -6), (-5.8, 0), (-6.4, 1.2), (-7.2, 2.8), (-7.6, 4.6), (-7.3, 6.2), (-7.7, 7.8), (-6.9, 9.2), (-4.6, 10.1)]
    + [(-2.0, 10.0), (0.1, 9.1), (1.1, 7.6), (1.8, 6.0), (1.9, 4.6), (1.3, 3.0), (0.3, 1.5), (-0.3, 0.4), (-0.3, -6)]
)
# 岩脚的两处海蚀穴，照片中只见洞口，深度为估计
CAVES = [((-9.5, -59.5), (-12.5, -53.5), (3.4, 1.5), (3.2, 1.5)), ((17.0, 31.6), (12.0, 32.5), (4.5, 2.0), (2.4, 1.0))]

# 航空照片中树冠的范围
CANOPY = [
    np.array([(-15, 30), (-13, 40), (-8, 47), (-4, 53), (3, 56), (9, 56), (14, 51), (14.5, 42), (13, 32), (11, 24), (8, 17), (5, 13), (1, 13), (-4, 18), (-10, 24)], float),
    np.array([(-29, -36), (-26, -26), (-20, -18), (-12, -15), (-5, -12.5), (1, -12), (4, -16), (3, -24), (1, -31), (-2, -40), (-4, -47), (-6, -54), (-12, -55), (-20, -51), (-27, -43)], float),
]

# 鞍部两侧的小树与贴着东壁的灌木：[东, 北, 海拔] 与半径，米；位置由两个方向的照片各自取得，相差不到 1 m
SHRUBS = [
    ((1.5, -15.4, 20.0), (1.8, 1.9, 1.7)),
    ((0.3, -19.8, 20.6), (2.4, 3.0, 2.3)),
    ((9.0, 5.6, 18.4), (1.5, 1.5, 1.4)),
    ((-1.5, -45.0, 7.6), (1.2, 1.4, 1.1)),
    ((0.0, -40.5, 6.8), (1.2, 2.1, 1.0)),
    ((1.6, -36.5, 7.4), (1.2, 2.1, 1.0)),
    ((3.0, -31.0, 8.6), (1.2, 1.8, 0.9)),
    ((2.9, -29.5, 13.2), (1.2, 1.5, 1.1)),
    ((3.8, -25.0, 13.7), (1.1, 1.3, 1.0)),
    ((4.8, -19.8, 12.6), (1.4, 2.4, 1.2)),
    ((6.2, -14.5, 10.4), (1.0, 1.1, 0.9)),
    ((9.0, 14.7, 21.5), (1.4, 1.6, 1.4)),
    ((9.8, 17.2, 18.0), (1.5, 1.6, 1.6)),
    ((11.4, 10.3, 9.2), (1.0, 1.9, 0.8)),
    ((11.4, 14.9, 9.4), (1.2, 1.3, 1.5)),
    ((14.8, 34.0, 17.0), (1.3, 1.5, 1.3)),
    ((15.6, 38.0, 16.8), (1.3, 2.6, 1.4)),
    ((15.9, 42.5, 15.2), (1.4, 2.6, 2.0)),
    ((14.4, 46.2, 16.8), (1.5, 1.8, 1.5)),
    ((13.6, 50.4, 16.0), (1.4, 1.8, 1.6)),
    ((14.8, 54.0, 9.9), (1.1, 1.5, 1.1)),
    ((12.9, 57.4, 12.0), (1.3, 1.5, 1.4)),
]

# 层理近乎水平
LAYERS = (0.04, -0.03, 1)

PALETTE = [
    ("浅色岩面", (0.285, 0.262, 0.218)),
    ("灰褐岩面", (0.232, 0.212, 0.176)),
    ("暗色岩面", (0.168, 0.154, 0.131)),
    ("浪湿的基部", (0.115, 0.092, 0.062)),
    ("树冠", (0.046, 0.058, 0.026)),
    ("向阳的树冠", (0.072, 0.082, 0.036)),
    ("枯草与灌木", (0.150, 0.118, 0.066)),
]


def hole(points):
    east, north, up = np.moveaxis(points, -1, 0)
    depth = inside(HOLE, north - (HOLE_EAST - east) * HOLE_TURN, up)
    return np.where((east > -8) & (east < 20), depth, -9)


def wooded(points):
    """在树冠的范围以内多深，米。"""
    return np.maximum(*(inside(edge, points[..., 0], points[..., 1]) for edge in CANOPY))


def shrubs(points):
    """各棵小树以内多深，米。"""
    return np.max([(1 - np.linalg.norm((points - spot) / np.array(size, "f4"), axis=-1)) * min(size) for spot, size in SHRUBS], axis=0)


def texture(points):
    """岩面有近乎水平的层理与风化的凹穴，树冠则成团。"""
    layers = np.tanh(2.5 * bedded(points, LAYERS, 1.8, 25, 2, seed=3))
    hollows = np.minimum(ragged(points, (4.6, 4.6, 2.8), 2, seed=9) + 0.1, 0)
    knobs = ragged(points, (12, 12, 8), 2, seed=11)
    grain = ragged(points, (1.7, 1.7, 1.2), 1, seed=13)
    stone = 0.35 * layers + 2.4 * hollows + 0.7 * knobs + 0.35 * grain + 0.45
    crowns = 0.7 * ragged(points, (4.6, 4.6, 3.6), 1, seed=31) + 0.8 * ragged(points, (2.0, 2.0, 1.7), 1, seed=33)
    leafy = np.clip(wooded(points) / 1.5 + 0.5, 0, 1) * np.clip((points[..., 2] - 12) / 3, 0, 1)
    return stone + (crowns - stone) * np.maximum(leafy, np.clip(shrubs(points) + 1, 0, 1))


(x, y, height), _ = measured("engetsu-island")
height = np.where(height <= 0, DEEP - 3, height + LOW_BY * np.clip((height - 4) / 4, 0, 1))
rock = Rock((x[0] + 1, y[0] + 1, DEEP), (x[-1] - 1, y[-1] - 1, height.max() + 3), STEP)
rock.raise_heights(x, y, height)
rock.field += NARROW_BY
rock.carve(hole)
for each in CAVES:
    rock.carve(arch(*each))
rock.field = np.maximum(rock.field, shrubs(rock.points))
rock.roughen(texture, 4)
points, triangles = rock.surface()
points, triangles, normals = simplify(points, largest_only(points, triangles), TRIANGLES)

middle = points[triangles].mean(1)
east, north, up = middle.T
upward = normals[triangles].mean(1)[:, 2]
patchy = ragged(middle, (6, 6, 4), 3, seed=21)
crown = ((wooded(middle) > 0.6 * patchy) & (up > 13 + 2 * patchy) & (upward > -0.6)) | (shrubs(middle) > -0.7)
# 平缓的岩阶上长着枯草
ledge = ~crown & (up > 7) & (upward > 0.5 + 0.2 * patchy) & (patchy > -0.1)
# 圆洞以上的横梁是颜色较深的砾岩
beam = (north > -13) & (north < 9) & (up > 10.5) & (up < 15.2 + patchy)
tone = 0.35 * np.tanh(2 * bedded(middle, LAYERS, 2.6, 30, 2, seed=5)) + 0.6 * patchy + 0.4 * upward - 0.6 * beam
kinds = np.select(
    [up < 1.5 + 0.8 * patchy, crown & (upward + 0.6 * patchy > 0.75), crown, ledge, tone > 0.08, tone > -0.36],
    [3, 5, 4, 6, 0, 1],
    2,
)
paint(points, triangles, normals, kinds, PALETTE)
print(f"· 圆月岛：{len(triangles)} 个三角形，最高 {points[:, 2].max():.1f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("engetsu-island", "圆月岛", points[:, 2].max())
