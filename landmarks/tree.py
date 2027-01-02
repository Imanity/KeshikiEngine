"""名木共用：把一条条由粗到细的枝做成管子，再在细枝上放羽状的小枝。

小枝的每一片只有四个角，贴图的位置由四角的次序得出（见 src/core/buildings/lone-tree.ts），
叶子何时长出、何时落下由引擎决定。
"""

from math import cos, pi, sin

import numpy as np
from landmark_blender import Part
from rock import MEASURED

# 枝有这么粗时，截面用几边，米
SIDES = ((0.25, 16), (0.1, 10), (0.045, 6), (0.02, 4), (0, 3))


def grown(name):
    """各条枝的 [位置, 粗细]，与各处小枝的 [起点, 朝向, 长度]，米；由照片求得，见各座的说明。"""
    data = np.load(MEASURED / f"{name}.npz")
    cuts = data["start"][1:]
    ways = np.split(data["at"] / 1000, cuts)
    sprigs = data["leaves"].astype(float)
    return (
        list(zip(ways, np.split(data["radius"] / 10000, cuts))),
        list(zip(sprigs[:, :3] / 1000, sprigs[:, 3:6] / 10000, sprigs[:, 6] / 1000)),
    )


def sides_at(radius):
    return next(n for least, n in SIDES if radius >= least)


def frames(way):
    """沿枝条逐节带过去的两个横向，不会忽然扭转。"""
    ahead = np.gradient(way, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    across = np.cross(ahead[0], (0, 1, 0) if abs(ahead[0][1]) < 0.9 else (1, 0, 0))
    for axis in ahead:
        across = across - axis * (across @ axis)
        across /= np.linalg.norm(across)
        yield across, np.cross(axis, across)


def eased(at, heights, values):
    """过各节点的光滑曲线（三次 Hermite）在 at 处的值，两端以外取端点的值。"""
    slopes = np.gradient(values, heights)
    i = np.clip(np.searchsorted(heights, at) - 1, 0, len(heights) - 2)
    span = heights[i + 1] - heights[i]
    t = np.clip((at - heights[i]) / span, 0, 1)
    rest = 1 - t
    ends = rest**2 * (1 + 2 * t) * values[i] + t**2 * (1 + 2 * rest) * values[i + 1]
    return ends + t * rest * span * (rest * slopes[i] - t * slopes[i + 1])


def rooted(way, radii, depth, top=6):
    """树干 top 米以下的一段加密成光滑的曲线，并伸到地面以下 depth 米。"""
    heights = way[:, 2]
    climbing = np.argmax(np.diff(heights, append=-np.inf) <= 0) + 1
    known = heights[:climbing]
    rises = np.array([-depth, 0, 0.12, 0.3, 0.6, 1, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5])
    rises = rises[rises < min(known[-1] - 0.2, top)]
    above = np.argmax(heights > rises[-1] + 0.2)
    low = [eased(rises, known, way[:climbing, k]) for k in (0, 1)]
    return (
        np.concatenate([np.stack([*low, rises], 1), way[above:]]),
        np.concatenate([eased(rises, known, radii[:climbing]), radii[above:]]),
    )


def limb(part, way, radii, spread=None):
    """一条枝。spread(绕枝的角度, 高度) 为树根处放宽到多少倍；枝梢收成一点。"""
    turned = list(frames(way))
    first = 0
    while first < len(way) - 1:
        n = sides_at(radii[first])
        last = first + 1
        while last < len(way) - 1 and sides_at(radii[last]) == n:
            last += 1
        ends = last == len(way) - 1
        k = len(part.v)
        rings = range(first, last if ends else last + 1)
        for i in rings:
            u, v = turned[i]
            for j in range(n):
                a = 2 * pi * j / n
                out = u * cos(a) + v * sin(a)
                wide = spread(out, way[i][2]) if spread else 1
                part.v.append(tuple(way[i] + out * radii[i] * wide))
        for i in range(len(rings) - 1):
            for j in range(n):
                a, b = k + i * n + j, k + i * n + (j + 1) % n
                part.face(a, b, b + n, a + n, smooth=True)
        if ends:
            tip = len(part.v)
            part.v.append(tuple(way[last]))
            base = k + (len(rings) - 1) * n
            for j in range(n):
                part.face(base + j, base + (j + 1) % n, tip, smooth=True)
        first = last


def leaves(part, sprigs, seed):
    """每处三根羽状的小枝，由起点扇形张开，大致平展。每片依次为起点一侧、枝头一侧的四个角。"""
    random = np.random.default_rng(seed)
    for start, heading, length in sprigs:
        side = np.cross(heading, (0, 0, 1))
        side /= np.linalg.norm(side)
        over = np.cross(side, heading)
        for turn, share in ((0, 1), (-0.65, 0.85), (0.65, 0.85)):
            angle = turn + random.normal(0, 0.15)
            rise = random.normal(0, 0.2)
            along = heading * cos(angle) + side * sin(angle) + over * rise
            along /= np.linalg.norm(along)
            flat = np.cross(along, over)
            flat /= np.linalg.norm(flat)
            roll = random.normal(0, 0.5)
            across = flat * cos(roll) + np.cross(flat, along) * sin(roll)
            reach = share * length * random.uniform(0.85, 1.1)
            half = across * reach * 0.42
            k = len(part.v)
            tip = start + along * reach
            part.v.extend(tuple(at) for at in (start - half, tip - half, tip + half, start + half))
            part.face(k, k + 1, k + 2, k + 3)
