"""悉尼歌剧院 · Tamatamatori · CC BY 4.0。米制模型，以台基附近的局部坐标基准为原点。"""

from itertools import pairwise
from math import cos, pi, sin

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()


# s 沿各厅屋脊向海，t 向左，h 自前庭量起。公布的球面半径为 75.2 m。
# 每组依次是帆尖(s,h)、后脊(s,h)、支座(s,t,h)。支座和小帆高度为实拍估计值。
CONCERT = [
    (-40.5, 38, -3, 31.4, -23, 17, 10.5),
    (40.9, 65, -3, 31.4, 21.3, 24.5, 10.5),
    (58.3, 50.8, 29, 42, 43, 28, 13.3),
    (82.5, 41, 51.5, 36.5, 62.7, 24, 18),
]
OPERA = [
    (-17, 32, 13, 31.6, -5, 14, 10.5),
    (48.2, 58.4, 13, 31.6, 33.8, 20, 10.5),
    (62.2, 45.5, 39, 39, 50.6, 22.6, 13.3),
    (81, 36.4, 57, 32, 65, 19.6, 16.5),
]
DINING = [(-79, 25.2, -51.5, 21, -63, 14.6, 8.5), (-35.3, 25.2, -51.5, 21, -44, 10.7, 10.5)]
roof, edge, infill, glazing, deck, stone, details = [Part() for _ in range(7)]


def patch(part, points, outward, smooth=False):
    a, b, c = points[:3]
    ids = list(range(len(part.v), len(part.v) + len(points)))
    part.v.extend(points)
    if (b - a).cross(c - a).dot(outward) < 0:
        ids.reverse()
    part.face(*ids, smooth=smooth)


def strip(part, a, b, normal):
    for (u, v), (p, q) in pairwise(zip(a, b)):
        patch(part, [u, p, q, v], normal)


def triangulate(part, n, surface, normal):
    # 共用球面上的顶点以保留连续法线。逐行缩短到支座，避免退化四边形。
    rows = []
    for i in range(n + 1):
        row = []
        for j in range(n - i + 1):
            row.append(len(part.v))
            part.v.append(surface(i, j))
        rows.append(row)

    def triangle(a, b, c):
        p, q, r = part.v[a], part.v[b], part.v[c]
        if (q - p).cross(r - p).dot(normal(p)) < 0:
            b, c = c, b
        part.face(a, b, c, smooth=True)

    for a, b in pairwise(rows):
        for j in range(len(b)):
            triangle(a[j], a[j + 1], b[j])
            if j + 1 < len(b):
                triangle(a[j + 1], b[j + 1], b[j])


up = Vector((0, 0, 1))


def pivot(offset, slope):
    along = Vector((1, slope, 0)).normalized()
    left = up.cross(along)

    def xyz(s, t, h):
        return Vector((0, offset, h)) + along * s + left * t

    return xyz, along, left


def shell(xyz, along, left, side, spec):
    s, h, b, k, x, y, z = spec
    p, r, e = xyz(s, 0, h), xyz(b, 0, k), xyz(x, side * y, z)
    # 三个控制点张成的圆有两个候选球心，取位于屋脊另一侧的一个。
    u, v = p - r, e - r
    w = u.cross(v)
    center = r + (v.cross(w) * u.length_squared + w.cross(u) * v.length_squared) / (2 * w.length_squared)
    depth = (75.2**2 - (center - r).length_squared) ** 0.5
    normal = left * side
    center += w.normalized() * (-depth if w.dot(normal) > 0 else depth)
    axis = center - normal * (center - r).dot(normal)

    def arc(o, a, b, t):
        return o + (a.lerp(b, t) - o).normalized() * (a - o).length

    def ridge(t):
        return arc(axis, r, p, t)

    def at(t, f):
        return arc(center, ridge(t), e, f)

    n = 22 if h > 50 else 16 if h > 30 else 12
    triangulate(roof, n, lambda i, j: at(j / (n - i) if i < n else 0, i / n), lambda pt: pt - center)
    # 帆尖至支座的拱口有可见的混凝土厚边，接缝细筋只留在 Blender。
    front = [at(1, i / n) for i in range(n + 1)]
    lip = [q - (q - center).normalized() * 0.72 for q in front]
    forward = along * (1 if s > b else -1)
    strip(edge, front, lip, forward)
    for j in range(1, n):
        seam = [at(j / n, i / 10) for i in range(11)]
        for a, c in pairwise(seam):
            details.tube(a, c, 0.038, 4, False)
    return at, lip


def curtains(top, base, outward):
    strip(glazing, top, base, outward)
    for a, b in zip(top, base):
        details.tube(a, b, 0.095, 5, False)
    for t in (0.4, 0.72):
        for a, b in pairwise([p.lerp(q, t) for p, q in zip(top, base)]):
            details.tube(a, b, 0.065, 4, False)


def side_sail(previous, at, heel, outward, reverse):
    # 扇形侧帆从脊底张到两支座之间的窗楣。

    def start(t):
        if reverse:
            return previous(0, t)
        return previous(1, t) + (heel - previous(1, 0)) * (1 - t)

    def flank(t, f):
        l, r = start(f), at(0, f)
        crown = (l - r).length * 0.115
        return l.lerp(r, t) + (up + outward * 0.54) * (crown * 4 * t * (1 - t))

    m = 12
    triangulate(roof, m, lambda j, l: flank(l / (m - j) if j < m else 0, 1 - j / m), lambda pt: outward + up)
    rail = [flank(l / m, 1) for l in range(m + 1)]
    wall = [q - outward * 0.8 - up * 0.58 for q in rail]
    strip(edge, rail, wall, outward)
    curtains(wall, [Vector((q.x, q.y, 7.5)) for q in wall], outward)
    for l in range(1, 6):
        for a0, b0 in pairwise([flank(l / 6, j / 7) for j in range(8)]):
            details.tube(a0, b0, 0.05, 4, False)


def hall(offset, slope, group):
    xyz, along, left = pivot(offset, slope)
    for side in (-1, 1):
        outward = left * side
        panels = [shell(xyz, along, left, side, spec) for spec in group]
        for i, (spec, (at, lip)) in enumerate(zip(group, panels)):
            # 两端玻璃墙内收，落地处向外折出。中间两峰间留有深色退台。
            direction = along * (-1 if i == 0 else 1)
            end = i in (0, len(group) - 1)
            base = []
            top = []
            bend = []
            for j, q in enumerate(lip):
                t = j / (len(lip) - 1)
                inset = (1 - t) ** 0.55
                a = q - direction * (1.6 + (4 if end else 1) * inset)
                foot = a - up * (a.z - 7.8) + direction * ((5.8 if end else 0) * inset)
                top.append(a)
                base.append(foot)
                bend.append(a.lerp(foot, 0.62) - direction * (2.7 * inset))
            strip(infill, lip, top, -up)
            curtains(top, bend, direction)
            curtains(bend, base, direction)
            if not i:
                continue
            side_sail(panels[i - 1][0], at, xyz(spec[2], 0, spec[3]), outward, i == 1)
    # 门厅北侧的弧形悬挑平台，后两支座分级抬高。
    if len(group) == 4:
        for index in (2, 3):
            x, y, z = group[index][-3:]
            half = y + 0.4
            end = group[-1][0] + 1.5 - (index - 2) * 1.6
            back = x - 1.6
            path = [xyz(back, -half, 0)]
            for j in range(21):
                t = j * pi / 20
                path.append(xyz(end - (half * 0.49) * (1 - sin(t)), -half * cos(t), 0))
            path.append(xyz(back, half, 0))
            lo = 10.25 if index == 2 else group[2][-1] - 0.1
            solid(deck, path, lo, z - 0.55)
            solid(stone, path, z - 0.55, z)


def solid(part, path, low, high):
    bottom = [p + up * low for p in path]
    top = [p + up * high for p in path]
    for row in (bottom[::-1], top):
        k = len(part.v)
        part.v.extend(row)
        part.face(*range(k, k + len(path)))
    for j, p in enumerate(path):
        patch(part, [bottom[j - 1], bottom[j], top[j], top[j - 1]], (p - path[j - 1]).cross(up))


# 台基转角、面海两翼、沿岸开口与前庭大阶梯。独立绘制，不生成海岸线或水面。
plan = [
    (-87, 27),
    (-83, 2),
    (-64.32, 2),
    (-54.88, -57),
    (-51, -54),
    (-49.5, -64),
    (34, -50),
    (50, -55),
    (79, -50),
    (82, -37),
    (82, -25),
    (79, -11),
    (55, -5),
    (55, -1),
    (67, 6),
    (69, 3),
    (85, 13),
    (83, 32),
    (76, 51),
    (65, 65),
    (47, 62),
    (47, 56),
    (29, 53),
    (15, 44),
]
outline = [Vector((x, y, 0)) for x, y in plan]
solid(deck, outline, -3, 7.5)
solid(stone, outline, 7.5, 8.5)
level = [(-64, 30.7), *plan[2:]]
solid(deck, [Vector((x, y, 0)) for x, y in level], 8.5, 10.5)
# 前庭在东南面沿台基长边展开。
for j in range(55):
    t = j / 55
    a, b = -94 + 30 * t, -94 + 30 * (j + 1) / 55
    path = [Vector((x - 0.16 * y, y, 0)) for x, y in [(a, -57), (b, -57), (b, 2), (a, 2)]]
    solid(stone, path, -3, 10.5 * (j + 1) / 55)
for j in [0, 5, 6, 20, 21, 22, 23]:
    a, b = outline[j], outline[(j + 1) % len(outline)]
    d = b - a
    normal = d.cross(up).normalized()
    for i in range(1, int(d.length / 3.3)):
        v = a + d.normalized() * i * 3.3
        details.tube(v, v + up * 7.5, 0.115, 5, False)
    if d.length > 14:
        p = a + d * 0.1 + normal * 0.035
        q = b - d * 0.1 + normal * 0.035
        patch(glazing, [p, q, q + up * 3.5, p + up * 3.5], normal)
        solid(stone, [p, q, q + normal * 2.4, p + normal * 2.4][::-1], 3.6, 4)

hall(9.2, 0.383, CONCERT)
hall(-29.55, -0.027, OPERA)
hall(23.6, 0.171, DINING)

for part, name, rgb in [
    (roof, "Spherical sails", (0.91, 0.865, 0.73)),
    (edge, "Arch rims", (0.74, 0.69, 0.56)),
    (infill, "Vault soffits", (0.29, 0.235, 0.19)),
    (glazing, "Glass curtains", (0.036, 0.071, 0.095)),
    (deck, "Podium and terraces", (0.38, 0.225, 0.155)),
    (stone, "Granite copings and stairs", (0.59, 0.405, 0.28)),
    (details, "Ribs and mullions", (0.53, 0.46, 0.37)),
]:
    part.build(name, material(name, rgb))
export_model("sydney-opera-house", "Sydney Opera House", 65)
