"""Wharariki 海滩外的 Archway Islands：高度由照片的轮廓与航拍的影子推算，拱洞按照片中的透空处开凿。"""

import numpy as np
from landmark_blender import export_model
from rock import Rock, arch, bedded, blur, largest_only, measured, paint, ragged, sample, simplify

STEP = 0.8
# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -3.0
TRIANGLES = 56_000
# 拱洞的两端与宽、高，米；位置由几张照片中透空处的视线相交而得
ARCHES = [
    ((11.4, -46.0), (-19.5, 5.5), (15.0, 11.0), (14.5, 9.5)),
    ((39.2, -46.0), (-9.0, 31.0), (6.0, 4.6), (13.0, 11.5)),
]
# 西岛东侧斜板下的凹洞，不通；深度为估计
HOLLOW = ((-129.0, 76.0), (-157.0, 91.0), (14.0, 3.0), (17.0, 4.0))
# 岩层的朝向：东岛近乎水平，西岛向东北倾斜约 27 度，照片中由左上斜向右下
LAYERS, WEST_LAYERS = (0.05, 0.03, 1.0), (0.44, 0.24, 1.0)

PALETTE = [
    ("新剥落的岩面", (0.32, 0.28, 0.225)),
    ("浅色岩面", (0.225, 0.202, 0.17)),
    ("灰褐岩面", (0.178, 0.159, 0.134)),
    ("暗色岩面", (0.14, 0.125, 0.106)),
    ("浪湿的基部", (0.062, 0.056, 0.049)),
    ("草坡", (0.050, 0.064, 0.025)),
    ("稀疏的草", (0.110, 0.110, 0.055)),
]


def strata(points):
    """软硬相间的岩层，硬的凸出、软的凹进，−1..1。"""
    west = points[..., 0] < -110
    layers = np.where(west, bedded(points, WEST_LAYERS, 3.2, 45, 2, seed=5), bedded(points, LAYERS, 3.0, 45, 2, seed=3))
    return np.tanh(3 * layers)


def texture(points):
    knobs = ragged(points, (13, 13, 9), 3, seed=11)
    # 细小的起伏也使简化后的三角形大小匀称，色块的边缘才不会出现长刺
    grain = ragged(points, (3.6, 3.6, 2.4), 2, seed=17)
    return 0.55 * strata(points) + 1.1 * knobs + 0.5 * grain


(x, y, height), (cx, cy, color) = measured("wharariki")
height = np.where(height <= 0, DEEP - 3, height)
rock = Rock((x[0] + 1, y[0] + 1, DEEP), (x[-1] - 1, y[-1] - 1, height.max() + 3), STEP)
rock.raise_heights(x, y, height)
for each in [*ARCHES, HOLLOW]:
    rock.carve(arch(*each))
rock.roughen(texture)
points, triangles = rock.surface()
points, triangles, normals = simplify(points, largest_only(points, triangles), TRIANGLES)

middle = points[triangles].mean(1)
up = middle[:, 2]
upward = normals[triangles].mean(1)[:, 2]
# 影像由正上方拍摄，只有朝上的坡面能照它上色；背阴处偏蓝，按照片所见，主峰南坡长满灌丛
green = blur(color[..., 1] - (color[..., 0] + color[..., 2]) / 2, 1)
bright = blur(color.sum(-1) / 3, 1)
greenness, light = (sample(cx, cy, layer, middle[:, 0], middle[:, 1]) for layer in (green, bright))
patchy = ragged(middle, (12, 12, 9), 3, seed=21)
sunny = light > 0.42
south_slope = (middle[:, 0] > -24) & (middle[:, 0] < 26) & (middle[:, 1] < -4) & (up > 33 + 9 * patchy)
bushy = np.where(sunny, greenness > 0.012 + 0.012 * patchy, south_slope & (patchy > -0.35))
# 东岛的尖顶与西岛的头都是裸岩
bare = (up > 64) | ((middle[:, 0] < -145) & (middle[:, 1] < 80) & (up > 50))
growing = bushy & ~bare & (upward > 0.25) & (up > 9)
# 影像中特别亮的是新近剥落、不长藻的砂岩
fresh = np.where(sunny, np.clip((light - 0.62) * 2.2, -0.2, 0.6), -0.1)
tone = 0.32 * strata(middle) + 0.45 * patchy + 0.2 * upward + fresh
kinds = np.select(
    [up < 2.2 + 1.2 * patchy, growing & sunny & (light > 0.6), growing, tone > 0.52, tone > 0.18, tone > -0.16],
    [4, 6, 5, 0, 1, 2],
    3,
)
paint(points, triangles, normals, kinds, PALETTE)
print(f"· Archway Islands：{len(triangles)} 个三角形，最高 {points[:, 2].max():.1f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("wharariki", "Archway Islands", points[:, 2].max())
