"""千贯门：岩体取自航空激光点云，洞门的断面取自点云侧视的空缺，表面的细纹为示意。"""

import numpy as np
from landmark_blender import export_model
from rock import Rock, bedded, blur, largest_only, measured, paint, ragged, sample, simplify

STEP = 0.8
# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -2.5
TRIANGLES = 48_000
# 洞门由东向西穿过南面的窄颈，西口宽、东口窄。东口的断面自南向北依次为 [北, 海拔]，米
GATE = np.array([(-54.0, -6), (-54.6, 6), (-55.0, 14), (-53.0, 21), (-49.5, 24.5), (-45.5, 25), (-42.0, 22.5), (-40.2, 15), (-39.6, 6), (-39.4, -6)])
EAST_MOUTH, WEST_MOUTH = 11.0, -15.0
WEST_WIDER = 1.75
# 东北面的海蚀洞：洞口在两片岩壁之间，深处看不见，深度为估计
CAVE_MOUTH, CAVE_END = np.array([22.0, 47.0]), np.array([28.0, 24.0])
CAVE_WIDTH, CAVE_HEIGHT = 3.4, 16.5

# 岩石裂成一片片斜立的板，照片中自东南望去由左上斜向右下；朝向为目测
PLATES = (0.60, 0.53, 0.60)

PALETTE = [
    ("浅色岩面", (0.27, 0.245, 0.205)),
    ("灰褐岩面", (0.18, 0.163, 0.135)),
    ("暗色岩面", (0.112, 0.103, 0.088)),
    ("浪湿的基部", (0.050, 0.047, 0.042)),
    ("灌丛", (0.050, 0.064, 0.026)),
    ("枯草", (0.150, 0.130, 0.070)),
]


def inside(polygon, u, v):
    """点到多边形边缘的距离，以内为正。"""
    start, end = polygon, np.roll(polygon, -1, axis=0)
    nearest = np.full(u.shape, np.inf, "f4")
    within = np.zeros(u.shape, bool)
    for (x0, y0), (x1, y1) in zip(start, end):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        nearest = np.minimum(nearest, np.hypot(u - x0 - t * dx, v - y0 - t * dy))
        crosses = (y0 > v) != (y1 > v)
        with np.errstate(divide="ignore", invalid="ignore"):
            within ^= crosses & (u < x0 + (v - y0) * dx / dy)
    return np.where(within, nearest, -nearest)


def gate(points):
    east, north, up = np.moveaxis(points, -1, 0)
    west = np.clip((EAST_MOUTH - east) / (EAST_MOUTH - WEST_MOUTH), 0, 1.4)
    wider = 1 + (WEST_WIDER - 1) * west
    depth = inside(GATE, GATE[:, 0].mean() + (north - GATE[:, 0].mean()) / wider, up)
    return np.where(np.abs(east) < 34, depth, -9)


def cave(points):
    along = CAVE_END - CAVE_MOUTH
    reach = np.linalg.norm(along)
    offset = points[..., :2] - CAVE_MOUTH
    t = offset @ along / reach
    aside = (offset[..., 0] * along[1] - offset[..., 1] * along[0]) / reach
    narrower = np.sqrt(np.clip(1 - np.maximum(t, 0) / reach, 0, 1))
    depth = 1 - np.sqrt((aside / CAVE_WIDTH) ** 2 + (np.maximum(points[..., 2], 0) / CAVE_HEIGHT) ** 2) / np.maximum(narrower, 1e-3)
    return np.where((t > -8) & (t < reach), depth * CAVE_WIDTH, -9)


def texture(points):
    plates = bedded(points, PLATES, 2.6, 12, 2, seed=3)
    knobs = ragged(points, (8, 8, 7), 3, seed=11)
    return 0.8 * plates + 0.8 * knobs


(x, y, height), (cx, cy, color) = measured("senganmon")
# 岸边的浪花也有回波，影像中为白色
foam = (sample(cx, cy, color, *np.meshgrid(x, y)).min(-1) > 0.72) & (height < 5)
height = np.where((height <= 0) | foam, DEEP - 2, height)
rock = Rock((x[0] + 2, y[0] + 2, DEEP), (x[-1] - 2, y[-1] - 2, height.max() + 3), STEP)
rock.raise_heights(x, y, height)
rock.carve(gate)
rock.carve(cave)
rock.roughen(texture)
points, triangles = rock.surface()
points, triangles, normals = simplify(points, largest_only(points, triangles), TRIANGLES)

middle = points[triangles].mean(1)
up = middle[:, 2]
upward = normals[triangles].mean(1)[:, 2]
# 影像由正上方拍摄，向阳处的绿意一望即知；背阴处偏蓝，只认近顶的一些
green = blur(color[..., 1] - (color[..., 0] + color[..., 2]) / 2, 1)
bright = blur(color.sum(-1) / 3, 2)
greenness, light = (sample(cx, cy, layer, middle[:, 0], middle[:, 1]) for layer in (green, bright))
patchy = ragged(middle, (9, 9, 9), 2, seed=21)
sunny = light > 0.47
bushy = np.where(sunny, greenness > 0.036 + 0.012 * patchy, (greenness > 0.022) & (patchy > 0.12 + (60 - up) / 45))
growing = bushy & (upward > 0.12) & (up > 10)
tone = 0.8 * bedded(middle, PLATES, 3.4, 16, 2, seed=5) + 0.5 * patchy + 0.35 * upward
kinds = np.select(
    [up < 2.4 + 1.5 * patchy, growing & (light > 0.62), growing, tone > 0.34, tone > -0.12],
    [3, 5, 4, 0, 1],
    2,
)
paint(points, triangles, normals, kinds, PALETTE)
print(f"· 千贯门：{len(triangles)} 个三角形，最高 {points[:, 2].max():.1f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("senganmon", "千贯门", points[:, 2].max())
