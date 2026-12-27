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


def railing(part, radius, low, high, posts, bars, thick=0.018, sides=48):
    """回廊的栏杆：bars 为横杆的高度，另加顶上的一根。"""
    for i in range(posts):
        a = 360 / posts * i
        part.tube(bearing(a, radius, low), bearing(a, radius, high), thick, 5)
    for z in (*bars, high):
        for i in range(sides):
            a, b = 360 / sides * i, 360 / sides * (i + 1)
            part.tube(bearing(a, radius, z), bearing(b, radius, z), thick, 5, cap=False)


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
