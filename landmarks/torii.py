"""鸟居共用的构件。x 沿笠木，y 朝正面，z 向上；原点在两根主柱正中的水面。"""

from math import cos, sin, tau

import numpy as np
from mathutils import Vector


def loft(part, rings, smooth=False):
    """依次相连的截面，各圈点数相同，两端封口。绕向自行判断，面一律朝外。"""
    k, n = len(part.v), len(rings[0])
    part.v.extend(Vector(p) for ring in rings for p in ring)
    faces = [
        (k + n * t + i, k + n * t + (i + 1) % n, k + n * (t + 1) + (i + 1) % n, k + n * (t + 1) + i)
        for t in range(len(rings) - 1)
        for i in range(n)
    ]
    last = k + n * (len(rings) - 1)
    ends = [tuple(range(k + n - 1, k - 1, -1)), tuple(range(last, last + n))]
    # 六倍的有向体积为负，说明各面朝内
    volume = sum(
        part.v[face[0]].dot(part.v[a].cross(part.v[b])) for face in faces + ends for a, b in zip(face[1:], face[2:])
    )
    for face in faces:
        part.face(*(face if volume > 0 else reversed(face)), smooth=smooth)
    for face in ends:
        part.face(*(face if volume > 0 else reversed(face)))


def box(part, x, y, z):
    """与坐标轴平行的方块，各轴给出起止。"""
    loft(part, [[(a, y[0], z[0]), (a, y[1], z[0]), (a, y[1], z[1]), (a, y[0], z[1])] for a in x])


def trunk(part, rings, n=32):
    """弯曲的圆木：自下而上给出 (x, y, z, 半径)。"""
    loft(part, [[(x + r * cos(tau * i / n), y + r * sin(tau * i / n), z) for i in range(n)] for x, y, z, r in rings], True)


def cord(part, spots, radius, sides=6):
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
        rings.append([tuple(spot + wide * (aside * cos(tau * j / sides) + above * sin(tau * j / sides))) for j in range(sides)])
    loft(part, rings, True)


def beam(part, section, stations=(-1, 1)):
    """沿 x 的梁：section(t) 给出 t 处的截面，t 从 −1 到 1。两端的斜切写在截面的 x 中。"""
    loft(part, [section(t) for t in stations])


def bowed(middle, end, power):
    """两端上翘的曲线：正中的标高、端头的标高与弯曲集中在两端的程度。"""
    return lambda t: middle + (end - middle) * abs(t) ** power


def cap(part, x, y, z, half, thick, rise):
    """袖柱顶上的方檐：檐下的标高、半宽、檐厚与攒尖的高度。"""
    square = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    levels = [(half, z), (half, z + thick), (0.02, z + thick + rise)]
    loft(part, [[(x + u * r, y + w * r, level) for u, w in square] for r, level in levels])
