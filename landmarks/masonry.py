"""毛石墙：在一个平面上用大小不一的石块铺满，石块之间留出灰缝；拱口另砌一圈拱石。"""

from math import cos, pi, sin

import numpy as np
from landmark_blender import Part
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

# 灰缝的一半，米；石块的边沿高出灰缝面这么多，石心再凸出一些
JOINT, EDGE, CROWN = 0.009, 0.006, 0.011
# 石块的宽约为高的几倍
FLAT = 1.6


class Wall:
    """一面墙：origin 为平面上的原点，right 与 up 张成平面，二者的叉积朝外。"""

    def __init__(self, origin, right, up=(0, 0, 1)):
        self.origin, self.right, self.up = Vector(origin), Vector(right).normalized(), Vector(up).normalized()
        self.out = self.right.cross(self.up)

    def at(self, x, y, out=0.0):
        return self.origin + self.right * x + self.up * y + self.out * out

    def patch(self, part, outline, out=0.0):
        """平面上的一块凸多边形，逆时针。"""
        k = len(part.v)
        part.v.extend(self.at(x, y, out) for x, y in outline)
        part.face(*range(k, k + len(outline)))

    def sheet(self, part, outline, holes=()):
        """整片的灰缝面，holes 处留空。"""
        loops = [[Vector((x, y, 0)) for x, y in loop] for loop in (outline, *holes)]
        flat = [spot for loop in loops for spot in loop]
        k = len(part.v)
        part.v.extend(self.at(spot.x, spot.y) for spot in flat)
        for a, b, c in tessellate_polygon(loops):
            turn = (flat[b] - flat[a]).cross(flat[c] - flat[a]).z
            if abs(turn) > 1e-9:
                part.face(*((k + a, k + b, k + c) if turn > 0 else (k + a, k + c, k + b)))

    def reveal(self, part, hole, depth):
        """洞口四周伸进墙里的侧壁。"""
        k, n = len(part.v), len(hole)
        part.v.extend(self.at(x, y) for x, y in hole)
        part.v.extend(self.at(x, y, -depth) for x, y in hole)
        for i in range(n):
            j = (i + 1) % n
            part.face(k + i, k + j, k + n + j, k + n + i)

    def stone(self, part, outline, crown):
        k, n = len(part.v), len(outline)
        part.v.extend(self.at(x, y, EDGE) for x, y in outline)
        middle = np.mean(outline, axis=0)
        part.v.append(self.at(*middle, EDGE + crown))
        for i in range(n):
            part.face(k + i, k + (i + 1) % n, k + n)


def arch(middle, half, low, spring, n=10):
    """上为半圆、下为直边的洞口，逆时针。"""
    return [(middle - half, low), (middle + half, low)] + [(middle + half * cos(pi * i / n), spring + half * sin(pi * i / n)) for i in range(n + 1)]


def box(left, right, low, high):
    return [(left, low), (right, low), (right, high), (left, high)]


def inside(outline, spots):
    spots = np.atleast_2d(spots)
    within = np.zeros(len(spots), bool)
    for (x0, y0), (x1, y1) in zip(outline, [*outline[1:], outline[0]]):
        if y0 != y1:
            crosses = (y0 > spots[:, 1]) != (y1 > spots[:, 1])
            within ^= crosses & (spots[:, 0] < x0 + (spots[:, 1] - y0) * (x1 - x0) / (y1 - y0))
    return within


def clip(polygon, normal, limit):
    """留下 normal · p ≤ limit 的一侧。"""
    kept = []
    for a, b in zip(polygon, [*polygon[1:], polygon[0]]):
        da, db = a @ normal - limit, b @ normal - limit
        if da <= 0:
            kept.append(a)
        if (da < 0 < db) or (db < 0 < da):
            kept.append(a + (b - a) * da / (da - db))
    return kept


def scatter(rng, outline, holes, size):
    """石块的中心：彼此至少相隔 size（高向按 FLAT 折算），随机投点直到投不进去。"""
    low, high = np.min(outline, axis=0), np.max(outline, axis=0)
    tries = rng.uniform(low, high, (int(60 * np.prod(high - low) * FLAT / size**2), 2))
    tries = tries[inside(outline, tries)]
    for hole in holes:
        tries = tries[~inside(hole, tries)]
    apart = size * rng.uniform(0.75, 1.3, len(tries))
    kept, gaps = np.empty((0, 2)), np.empty(0)
    for spot, gap in zip(tries, apart):
        far = np.hypot(kept[:, 0] - spot[0], (kept[:, 1] - spot[1]) * FLAT)
        if (far > (gap + gaps) / 2).all():
            kept, gaps = np.vstack([kept, spot]), np.append(gaps, gap)
    return kept


def lay(wall, parts, weights, outline, holes=(), size=0.21, seed=0):
    """铺满 outline 中 holes 以外的部分；parts 为几种颜色的石块，weights 为各占多少。"""
    rng = np.random.default_rng(seed)
    seeds = scatter(rng, outline, holes, size)
    ghosts = []
    # 边沿以外放上镜像，两者的中线正是边沿，石块便沿着边沿砌齐
    for loop in (outline, *holes):
        for a, b in zip(loop, [*loop[1:], loop[0]]):
            a, along = np.array(a), np.subtract(b, a)
            reach = np.linalg.norm(along)
            along = along / reach
            across = np.array([-along[1], along[0]])
            t, d = (seeds - a) @ along, (seeds - a) @ across
            near = (abs(d) < size * 1.6) & (t > -0.1) & (t < reach + 0.1)
            ghosts.append(seeds[near] - 2 * d[near, None] * across)
    spots = np.vstack([seeds, *ghosts])
    metric = np.array([1, FLAT**2])
    for index, middle in enumerate(seeds):
        gap = spots - middle
        far = (gap**2) @ metric
        cell = [middle + np.array(c) for c in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for other in np.argsort(far)[1:28]:
            normal = gap[other] * metric
            stretch = np.linalg.norm(normal)
            if stretch < 1e-6:
                continue
            cell = clip(cell, normal / stretch, (middle @ normal + far[other] / 2) / stretch - JOINT)
            if len(cell) < 3:
                break
        if len(cell) < 3:
            continue
        cell = np.array(cell)
        # 内凹的角上，镜像管不到的一点收回墙面以内
        for share in (0.8, 0.6, 0.4):
            outside = ~inside(outline, cell)
            for hole in holes:
                outside |= inside(hole, cell)
            if not outside.any():
                break
            cell[outside] = middle + (cell[outside] - middle) * share
        keep = np.linalg.norm(cell - np.roll(cell, 1, axis=0), axis=1) > 0.012
        if keep.sum() < 3:
            continue
        wall.stone(parts[rng.choice(len(parts), p=weights)], cell[keep], CROWN * rng.uniform(0.5, 1.4))


def ring(wall, parts, weights, middle, half, spring, depth, count, seed=0):
    """拱口上方的一圈拱石。"""
    rng = np.random.default_rng(seed)
    cuts = np.linspace(0, pi, count + 1)
    for a, b in zip(cuts, cuts[1:]):
        outer = half + depth * rng.uniform(0.8, 1.0)
        a, b = a + JOINT / half, b - JOINT / half
        outline = [(middle + r * cos(t), spring + r * sin(t)) for r, t in ((half + JOINT, a), (outer, a), (outer, b), (half + JOINT, b))]
        wall.stone(parts[rng.choice(len(parts), p=weights)], outline, CROWN * rng.uniform(0.4, 1.0))


def parts(count):
    return [Part() for _ in range(count)]
