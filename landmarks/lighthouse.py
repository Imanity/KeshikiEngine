"""灯台共用：灯室、栏杆、砌石的塔身、门廊与绕塔半圈的附属房。方位角自北向东，度；高度从地面算起，米。"""

from math import pi, radians

import numpy as np
from landmark_blender import Part, point


def bearing(degrees, r, z):
    return point(r, radians(90 - degrees), z)


def sweep(part, loop, first, last, n):
    """截面沿方位角 first 到 last 扫过的一段旋转体；loop 为逆时针的 (半径, 高度)，首尾相接。"""
    k, m = len(part.v), len(loop)
    for t in range(n + 1):
        part.v.extend(bearing(last + (first - last) * t / n, r, z) for r, z in loop)
    for t in range(n):
        for p in range(m):
            q = (p + 1) % m
            a, b = k + m * t, k + m * (t + 1)
            part.face(a + p, b + p, b + q, a + q, smooth=loop[p][1] != loop[q][1])
    part.face(*range(k, k + m))
    part.face(*reversed(range(k + m * n, k + m * n + m)))


def prism(part, outline, low, high):
    """俯视为逆时针多边形的柱体。"""
    k, m = len(part.v), len(outline)
    part.v.extend(point(0, 0, z) + outline_point for z in (low, high) for outline_point in outline)
    part.face(*reversed(range(k, k + m)))
    part.face(*range(k + m, k + 2 * m))
    for i in range(m):
        j = (i + 1) % m
        part.face(k + i, k + j, k + j + m, k + i + m)


def plate(part, front, outline, near, far):
    """朝 front 的立板：outline 为正对着看时逆时针的 (右, 高度)，厚度自轴心前方 near 米到 far 米。"""
    k, m = len(part.v), len(outline)
    for ahead in (near, far):
        part.v.extend(bearing(front, ahead, z) + bearing(front - 90, u, 0) for u, z in outline)
    part.face(*reversed(range(k, k + m)))
    part.face(*range(k + m, k + 2 * m))
    for i in range(m):
        j = (i + 1) % m
        part.face(k + i, k + j, k + j + m, k + i + m)


def half_disc(radius, front, ahead, n=36):
    """朝 front 一侧切平的圆，切口在圆心前方 ahead 米处。"""
    away = [bearing(front - 90 - 180 * i / n, radius, 0) for i in range(n + 1)]
    out = bearing(front, ahead, 0)
    return [*away, away[-1] + out, away[0] + out] if ahead else away


def lattice(part, radius, levels, sides, thick, turn=0):
    """灯室的斜格：每层的结点错开半格，斜杆连成菱形。"""
    step = 360 / sides
    for k, (low, high) in enumerate(zip(levels, levels[1:])):
        for i in range(sides):
            foot = bearing(turn + (i + k / 2) * step, radius, low)
            for side in (-0.5, 0.5):
                part.tube(foot, bearing(turn + (i + k / 2 + side) * step, radius, high), thick, 5, cap=False)


def polygon(part, profile, corners):
    """各面平整的多边形旋转体：corners 为各角的方位，由大到小、首尾相接，profile 自下而上给出 (角的半径, 高度)。"""
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        for a, b in zip(corners, corners[1:]):
            face = [bearing(a, r0, z0), bearing(b, r0, z0), bearing(b, r1, z1), bearing(a, r1, z1)]
            face = [c for n, c in enumerate(face) if (c - face[n - 1]).length > 1e-6]
            k = len(part.v)
            part.v.extend(face)
            part.face(*range(k, k + len(face)))


def facets(part, profile, sides, turn):
    """正多边形的旋转体，一角在 turn 方位。"""
    polygon(part, profile, [turn - 360 / sides * i for i in range(sides + 1)])


def pane(part, front, left, right, low, high, near, far):
    """朝 front 的矩形立板，左右自外面正对着看。"""
    plate(part, front, [(left, low), (right, low), (right, high), (left, high)], near, far)


def blanked(part, levels, step, even, odd, inner, outer):
    """灯室朝陆地一侧的遮光板，随斜格的三角形排布，边缘便与斜杆重合。
    even 与 odd 为双数层、单数层上首末两个结点的方位，levels 与 step 同 lattice。"""
    for k, (low, high) in enumerate(zip(levels, levels[1:])):
        below, above = (odd, even) if k % 2 else (even, odd)
        nodes = [(a, z) for (first, last), z in ((below, low), (above, high)) for a in np.arange(first, last + step / 4, step)]
        nodes.sort()
        for pick in zip(nodes, nodes[1:], nodes[2:]):
            corners = [[bearing(a, r, z) for a, z in pick] for r in (outer, inner)]
            face = corners[0]
            if (face[1] - face[0]).cross(face[2] - face[0]).dot(bearing(pick[0][0], 1, 0)) < 0:
                corners = [side[::-1] for side in corners]
            n = len(part.v)
            part.v.extend(corners[0] + corners[1])
            part.face(n, n + 1, n + 2)
            part.face(n + 5, n + 4, n + 3)
            for s in range(3):
                t = (s + 1) % 3
                part.face(n + t, n + s, n + s + 3, n + t + 3)


def ladder(part, low, high, along, half, rungs):
    """直梯：两根立杆与其间的横档，along 为横档的方向。"""
    for side in (-half, half):
        part.tube(low + along * side, high + along * side, 0.022, 6)
    for t in np.linspace(0.04, 0.97, rungs):
        spot = low.lerp(high, t)
        part.tube(spot - along * half, spot + along * half, 0.012, 5)


def loop(part, azimuth, r, z, half=5 * pi / 180):
    """圆顶上供攀爬与挂绳的铁环，half 为宽的一半。"""
    ends = [bearing(azimuth + side * half * 180 / pi / r, r + out, z + 0.7 * out) for side, out in ((-1, -0.02), (-1, 0.09), (1, 0.09), (1, -0.02))]
    for p, q in zip(ends, ends[1:]):
        part.tube(p, q, 0.012, 4)


def railing(part, radius, low, high, posts, bars, thick=0.018, sides=48):
    """回廊的栏杆：bars 为横杆的高度，另加顶上的一根。"""
    for i in range(posts):
        a = 360 / posts * i
        part.tube(bearing(a, radius, low), bearing(a, radius, high), thick, 5)
    for z in (*bars, high):
        for i in range(sides):
            a, b = 360 / sides * i, 360 / sides * (i + 1)
            part.tube(bearing(a, radius, z), bearing(b, radius, z), thick, 5, cap=False)


def knob(part, azimuth, r, z, size):
    """立柱两端的圆球。"""
    k = len(part.v)
    part.shell([(0, z - size), (0.7 * size, z - 0.7 * size), (size, z), (0.7 * size, z + 0.7 * size), (0, z + size)], 8)
    for v in range(k, len(part.v)):
        part.v[v] = part.v[v] + bearing(azimuth, r, 0)


def bracket(part, azimuth, wall, edge, floor, foot, span, drop, ring):
    """铸铁回廊的托架：上面一道横臂，贴墙一道立杆，其间是圆弧与一只圆圈。
    圆弧由边缘向内收 span 米、向下 drop 米，ring 为圆圈的半径，没有圆圈时为 0。"""
    a = azimuth
    plate(part, a - 90, [(wall - 0.05, floor - 0.07), (edge + 0.02, floor - 0.07), (edge + 0.02, floor - 0.01), (wall - 0.05, floor - 0.01)], -0.035, 0.035)
    plate(part, a - 90, [(wall - 0.05, foot), (wall, foot), (wall, floor - 0.07), (wall - 0.05, floor - 0.07)], -0.035, 0.035)
    arc = [(edge - 0.02 - span * np.sin(t), floor - 0.10 - drop * (1 - np.cos(t))) for t in np.linspace(0, pi / 2, 9)]
    for (r0, z0), (r1, z1) in zip(arc, arc[1:]):
        size = np.hypot(r1 - r0, z1 - z0)
        n_r, n_z = (z1 - z0) / size * 0.028, (r0 - r1) / size * 0.028
        plate(part, a - 90, [(r1 + n_r, z1 + n_z), (r1 - n_r, z1 - n_z), (r0 - n_r, z0 - n_z), (r0 + n_r, z0 + n_z)], -0.03, 0.03)
    if not ring:
        return
    circle = [(wall + ring * (1 + np.cos(t)), floor - 0.079 - ring + ring * np.sin(t)) for t in np.linspace(0, 2 * pi, 13)]
    for (r0, z0), (r1, z1) in zip(circle, circle[1:]):
        part.tube(bearing(a, r0, z0), bearing(a, r1, z1), 0.016, 4, cap=False)


def upright(part, front, left, right, low, high, inner, outer, wall):
    """贴着斜墙的立板：wall 给出各高度的墙面半径，近远从墙面算起。"""
    middle = wall((low + high) / 2)
    k = len(part.v)
    pane(part, front, left, right, low, high, middle + inner, middle + outer)
    for i in range(k, len(part.v)):
        part.v[i] = part.v[i] + bearing(front, wall(part.v[i].z) - middle, 0)


def catwalk(part, inner, outer, z, bars, sides, thick=0.018):
    """灯室外供擦玻璃时站立的格板：两圈边梁与其间的横条，从下面看得穿。"""
    for r in (inner, outer):
        railing(part, r, z, z, 0, (), thick, sides)
    for i in range(bars):
        a = 360 / bars * i
        part.tube(bearing(a, inner, z), bearing(a, outer, z), 0.6 * thick, 4, cap=False)


def masonry(tones, radius_at, low, high, courses, blocks, seed, joint=0.024, sides=3, rough=0):
    """塔身的石块：逐层错缝，每块随意取一种深浅，返回与 tones 等长的各个构件。
    石块之间留出石缝，从中露出垫在后面的一层，见 backing。每块沿弧分 sides 段；粗面石各角随意凸出至多 rough 米。"""
    chance = np.random.default_rng(seed)
    parts = [Part() for _ in tones]
    heights = np.linspace(low, high, courses + 1)
    for c, (z0, z1) in enumerate(zip(heights, heights[1:])):
        # 竖缝大致错开半块，长短略有出入
        joints = (np.arange(blocks) + 0.5 * (c % 2) + chance.uniform(-0.14, 0.14, blocks)) * 360 / blocks
        gap = joint / 2 / radius_at(z0) * 180 / pi
        for i in range(blocks):
            first, last = joints[i] + gap, joints[(i + 1) % blocks] + (360 if i == blocks - 1 else 0) - gap
            part = parts[chance.choice(len(tones), p=tones)]
            k = len(part.v)
            for t in range(sides + 1):
                a = radians(first + (last - first) * t / sides)
                for z in (z0 + joint / 2, z1 - joint / 2):
                    part.v.append(point(radius_at(z) + (chance.uniform(0, rough) if rough else 0), a, z))
            for t in range(sides):
                part.face(k + 2 * t, k + 2 * t + 2, k + 2 * t + 3, k + 2 * t + 1, smooth=True)
    return parts


def backing(part, radius_at, low, high, depth=0.03, n=64):
    """石缝里露出的一层，比石块的表面深 depth。"""
    part.shell([(radius_at(low) - depth, low), (radius_at(high) - depth, high)], n)


def niches(outer, back, reveal, count, profile, inner, base, spring, apex, share, turn=0):
    """檐托间的一圈尖拱龛。profile 给出外缘随高度的半径，inner 为龛底的半径；龛宽占一格的 share。"""
    step = 360 / count
    radii, heights = zip(*profile)

    def outside(z):
        return float(np.interp(z, heights, radii))

    # 尖拱的左半边：竖直到起拱处，再以圆弧收到顶
    half = share * step / 2
    rows = [(half, z) for z in np.linspace(base, spring, 6)]
    rise = apex - spring
    rows += [(half * (1 - (s / 7) ** 2), spring + rise * (s / 7)) for s in range(1, 8)]
    for i in range(count):
        middle = turn + i * step
        for side in (-1, 1):
            for (w0, z0), (w1, z1) in zip(rows, rows[1:]):
                edge = middle + side * step / 2
                a0, a1 = middle + side * w0, middle + side * w1
                front = [bearing(a0, outside(z0), z0), bearing(edge, outside(z0), z0), bearing(edge, outside(z1), z1), bearing(a1, outside(z1), z1)]
                deep = [bearing(a0, inner(z0), z0), bearing(a1, inner(z1), z1)]
                quad(outer, front, side < 0)
                quad(reveal, [front[0], front[3], deep[1], deep[0]], side < 0)
                quad(back, [bearing(middle, inner(z0), z0), deep[0], deep[1], bearing(middle, inner(z1), z1)], side < 0)


def quad(part, corners, ahead):
    """四角按俯视逆时针给出时 ahead 为真，否则翻面；重合的角合并。"""
    kept = [c for n, c in enumerate(corners) if (c - corners[n - 1]).length > 1e-6]
    if len(kept) < 3:
        return
    k = len(part.v)
    part.v.extend(kept)
    order = range(k, k + len(kept))
    part.face(*(order if ahead else reversed(order)), smooth=True)
