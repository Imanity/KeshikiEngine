"""神户港塔外观，Tamatamatori，CC BY 4.0。"""

import itertools
from math import cos, hypot, pi, radians, sin, tau

import bpy

from landmark_blender import Part, angles, export_model, material, point

NAME = "kobe-port-tower"
# 本地 Z 向上，第一组钢管从 +X 出发，真北旋转留给应用配方。单位 m。
RINGS = (
    6.85,
    12.33,
    19.33,
    26.12,
    32.18,
    38.31,
    45.70,
    50.99,
    55.24,
    59.00,
    62.66,
    66.38,
    70.63,
    75.79,
    79.44,
    83.04,
    87.05,
    90.67,
    95.12,
)
H = 95.0
TWIST = radians(135)


def radius(z):
    t = z / H
    return hypot(12.5 * (1 - t) + 7.5 * t * cos(TWIST), 7.5 * t * sin(TWIST))


def construct():
    red = material("朱红钢构", (0.68, 0.027, 0.014))
    ivory = material("浅色金属", (0.79, 0.77, 0.68))
    dark = material("窗带", (0.10, 0.16, 0.19))
    steel, rings, braces = Part(), Part(), Part()
    for a in angles(16):
        for direction in [-1, 1]:
            # 两组直杆在塔腰交叉，端点稍内收，避免圆形端盖低于地坪。
            steel.tube(point(12.5, a, 0.06), point(7.5, a + direction * TWIST, H), 0.193, 12)
    for i, z in enumerate(RINGS):
        r = radius(z)
        rings.hoop(r + 0.22, z, 0.36 if i < 14 else 0.43, 0.46, 64)
        if 1 < i < 13:
            for a in angles(16):
                braces.tube(point(2.1, a, z), point(r, a, z), 0.065, 6, False)
                braces.tube(point(2.16, a + pi / 8, z), point(r, a, z), 0.039, 5, False)
    steel.build("01 · 交叉主钢管 2 × 16", red)
    rings.build("02 · 环梁 19", red)
    braces.build("03 · 辐射水平撑", ivory)

    core, truss = Part(), Part()
    core.shell([(2.09, 12), (2.09, 76)], 32)
    for a in angles(10):
        truss.tube(point(2.27, a, 13), point(2.27, a, 76), 0.088, 6)
        for j in range(18):
            z = 13.5 + 3.44 * j
            truss.tube(point(2.27, a, z), point(2.27, a + pi / 5, z + 3.44), 0.055, 5, False)
    for j in range(18):
        truss.hoop(2.34, 13.5 + 3.44 * j, 0.12, 0.15, 20)
    core.build("04 · 电梯筒", ivory)
    truss.build("05 · 筒身斜撑", ivory)

    base, glazing, posts = Part(), Part(), Part()
    base.shell(
        [
            (11.30, 0),
            (11.30, 0.38),
            (10.42, 0.38),
            (10.42, 4.15),
            (9.55, 4.15),
            (9.55, 9.95),
            (8.65, 9.95),
            (8.65, 12.16),
            (7.52, 12.16),
            (7.52, 14.92),
        ],
        32,
    )
    for r, z, h in [(11.35, 4.2, 0.42), (10.35, 6.85, 0.24), (9.48, 12.04, 0.45), (8.48, 14.92, 0.32)]:
        base.hoop(r, z, h, 1.26)
    for r, lo, hi in [(10.49, 0.5, 3.99), (9.62, 7.28, 9.71), (7.62, 12.54, 14.70)]:
        glazing.hoop(r, (lo + hi) / 2, hi - lo, 0.2)
        for a in angles(32):
            posts.tube(point(r, a, lo), point(r, a, hi), 0.116, 6)
    base.build("06 · 入口和基座平台", ivory)

    deck = Part()
    levels = RINGS[13:]
    glazing.shell([(radius(z) - 0.34, z) for z in levels], 48)
    deck.shell([(radius(75.1) - 0.35, 75.1), (radius(75.79) - 0.25, 75.79)], 48)
    for lo, hi in itertools.pairwise(levels):
        deck.hoop(radius(lo) - 0.12, lo + 0.24, 0.57, 0.55)
        for a in angles(32):
            posts.tube(point(radius(lo) - 0.25, a, lo), point(radius(hi) - 0.25, a, hi), 0.086, 6)
    deck.shell(
        [
            (7.65, 95.1),
            (7.65, 95.7),
            (7.18, 95.7),
            (7.18, 98.5),
            (7.51, 98.5),
            (7.51, 98.85),
            (3.37, 98.85),
            (3.37, 100.08),
        ],
        64,
    )
    deck.build("07 · 五层展望台与屋顶", ivory)
    glazing.build("08 · 玻璃外轮廓", dark)
    posts.build("09 · 窗框", ivory)
    crown = Part()
    for a in angles(48):
        crown.tube(point(7.35, a, 98.77), point(7.02, a, 101.28), 0.044, 6)
    for z in [99.0, 101.20]:
        crown.hoop(7.4 if z < 100 else 7.08, z, 0.097, 0.11, 64)
    crown.shell(
        [(0.43, 100.05), (0.43, 101.8), (0.166, 101.8), (0.123, 106.7), (0.068, 106.7), (0.068, 108)], 12
    )
    for a in angles(4):
        crown.tube(point(3.14, a, 100), point(0.08, a, 103), 0.041, 5)
    crown.build("10 · 开放观景廊与避雷针", red)
    sign(ivory)


def sign(mat):
    # 自绘单线字，避免系统字体影响可复现性。
    strokes = {
        "P": ["00095968655404"],  # 下方按 0–6 × 0–9 方格逐点连接
        "O": ["105061685919080110"],
        "R": ["00095968655404", "3460"],
        "T": ["0969", "3930"],
        "F": ["000969", "0454"],
        "K": ["0009", "0369", "2560"],
        "B": ["000959686554045463615000"],
        "E": ["60000969", "0454"],
    }
    letters = Part()
    text = "PORT OF KOBE " * 3
    for j, char in enumerate(text):
        # 从外部观察时，局部正切指向右方。跨港照片中字母 R 朝向镜头附近。
        a = radians(-149.3) + tau * j / len(text)

        def vertex(x, z, angle=a):
            return point(7.35, angle + (int(x) - 3) * 0.018, 95.95 + int(z) * 0.239)

        for line in strokes.get(char, []):
            pts = [vertex(x, z) for x, z in zip(line[::2], line[1::2])]
            for start, end in itertools.pairwise(pts):
                letters.tube(start, end, 0.104, 6)
    letters.build("11 · 屋顶字标", mat)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    construct()
    export_model(NAME, "Kobe Port Tower", 108)
