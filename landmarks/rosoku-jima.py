"""隐岐蜡烛岛：柱身上宽下窄，高程网格画不出，取两张剪影所夹的体积；岩脚与西面的岩脊用 1 m 高程。"""

import json
from math import cos, radians, sin
from pathlib import Path

import numpy as np
from landmark_blender import export_model
from rock import Rock, bedded, blocks, blur, inside, largest_only, measured, paint, ragged, simplify

STEP = 0.1
# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.4
TRIANGLES = 50_000
# 高程中低于此的是岩脚与岩脊；再高的属于柱身，由剪影决定
LOW = 2.2

PALETTE = [
    ("灰白的岩面", (0.225, 0.203, 0.168)),
    ("风化的岩面", (0.150, 0.133, 0.107)),
    ("岩层间的暗缝", (0.075, 0.066, 0.053)),
    ("浪湿的基部", (0.062, 0.054, 0.042)),
]
# 两张照片的相机，由太阳、海平线、尖顶与高程求得：位置、方位角、俯仰角、滚转角、焦距；以及柱身在画面上的左右两端。
# 登记文件中的是成形以后再与轮廓对齐的，略有不同
SIGHTS = {
    "sea": ((80.43, -21.36, 1.17), 284.3, 5.66, 0, 1575, (440, 575)),
    "hill": ((45.29, -274.93, 114.28), -9.64, -19.38, 0.71, 4237, (610, 712)),
}


def within(name, points):
    """各点离照片中剪影的边缘多远，米，以内为正。"""
    at, azimuth, altitude, roll, focal, (left, right) = SIGHTS[name]
    photo = json.loads((Path(__file__).parent / "photos/rosoku-jima.json").read_text("utf-8"))["photos"][name]
    a, b, c = (radians(angle) for angle in (azimuth, altitude, roll))
    ahead = np.array((sin(a) * cos(b), cos(a) * cos(b), sin(b)))
    aside = np.array((cos(a), -sin(a), 0))
    above = np.cross(aside, ahead)
    out = points - np.array(at)
    depth, u, v = (out @ axis for axis in (ahead, aside * cos(c) + above * sin(c), above * cos(c) - aside * sin(c)))
    width, height = photo["size"]
    edge = np.array(photo["outline"][0], float)
    # 岩脚与岩脊另有高程，这里只留柱身；底下延长，柱脚才不会收成一条边
    kept = (edge[:, 0] > left) & (edge[:, 0] < right)
    first = np.flatnonzero(kept & ~np.roll(kept, 1))[0]
    column = np.roll(edge, -first, axis=0)[np.roll(kept, -first)]
    column = np.vstack([column, (column[-1][0], height), (column[0][0], height)])
    return inside(column, width / 2 + u / depth * focal, height / 2 - v / depth * focal) * depth / focal


def pillar(points):
    """两张剪影所夹的体积。按高程，柱身的长轴是西北—东南向，那两角饱满，另外两角磨圆；越近顶端越细，磨得越少。"""
    south, east = within("sea", points), within("hill", points)
    full = np.clip(0.5 - (points[..., 0] - 0.3) * (points[..., 1] + 1.2) / 3, 0, 1)
    corner = np.interp(points[..., 2], (0, 15, 17.5, 18.8), (1, 1, 0.5, 0.06)) * (2.3 - 1.6 * full)
    return corner - np.hypot(np.maximum(corner - south, 0), np.maximum(corner - east, 0)) + np.clip(np.minimum(south, east) - corner, 0, 2)


def flame(points):
    """顶上的细尖：南北厚约 0.5 m，东西宽约 0.8 m，向上收窄。"""
    up = points[..., 2]
    slim = np.interp(up, (18, 18.8, 19.4, 20.5), (1.7, 1.05, 0.95, 0.75))
    across, along = (points[..., 0] - 0.25) / (0.4 * slim), (points[..., 1] - 0.12) / (0.27 * slim)
    return np.minimum((1 - np.hypot(across, along)) * 0.27 * slim, np.minimum(20.55 - up, up - 17))


def layered(p):
    """近乎水平的岩层，又被竖直的节理切成碎块。"""
    bent = p + 0.18 * ragged(p, (2.5, 2.5, 4), 2, seed=1)[..., None] * np.array((1, 0.7, 0.35), "f4")
    beds = bedded(bent, (0.06, 0.05, 1), 0.9, 6, seed=4)
    big, seam = blocks(bent, (1.7, 1.7, 0.75), seed=3)
    small, slit = blocks(bent, (0.75, 0.75, 0.42), seed=9)
    # 裂缝窄而深，岩块的面保持平整
    cracked = 0.34 * np.clip(1 - seam / 0.2, 0, 1) ** 0.6 + 0.2 * np.clip(1 - slit / 0.24, 0, 1) ** 0.6
    shape = 0.12 * beds + 0.18 * big + 0.14 * small - 0.9 * cracked + 0.15
    # 尖顶只有半米粗，几乎不加起伏；水下看不见，留得光滑
    return shape * np.interp(p[..., 2], (-0.9, -0.4, 17.5, 18.8), (0, 1, 1, 0.15))


(x, y, height), _ = measured("rosoku-jima")
east, north = np.meshgrid(x, y)
ground = np.where(height > 0, height * 1.25, DEEP - 1.5)
# 南面的岩脚在高程中偏低，按海面那张的剪影补高
ground = np.maximum(ground, 1.45 - 1.6 * np.hypot((east - 0.2) / 2.6, (north + 6.8) / 3.1) ** 2)
# 柱身的上部向北、向东伸出，高程在那里量到的是上面的岩体，下面其实是海
ground = np.where((height > LOW) & ((north > 0.5) | (east > 2.5)), DEEP - 1.5, np.minimum(ground, LOW))
rock = Rock((-26, -12, DEEP), (7, 9, 21.5), STEP)
rock.raise_heights(x, y, ground)
near = (np.abs(rock.points[..., 0]) < 6) & (np.abs(rock.points[..., 1] + 1) < 7) 
rock.field[near] = np.maximum(rock.field[near], pillar(rock.points[near].astype("f8")))
rock.settle()
rock.field = np.maximum(rock.field, flame(rock.points))
rock.roughen(layered, 1)
points, triangles = rock.surface()
points, triangles, normals = simplify(points, largest_only(points, triangles), TRIANGLES)

middle = points[triangles].mean(1)
up = middle[:, 2]
upward = normals[triangles].mean(1)[:, 2]
patchy = ragged(middle, (0.8, 0.8, 0.35), 3, seed=23)
beds = bedded(middle, (0.06, 0.05, 1), 0.9, 6, seed=4)
tone = 0.6 * patchy + 0.7 * beds + 0.3 * upward
kinds = np.select([up < 0.3 + 0.3 * patchy, tone < -0.3, tone < 0.08], [3, 2, 1], 0)
paint(points, triangles, normals, kinds, PALETTE)
print(f"· 隐岐蜡烛岛：{len(triangles)} 个三角形，最高 {points[:, 2].max():.2f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("rosoku-jima", "隐岐蜡烛岛", points[:, 2].max())
