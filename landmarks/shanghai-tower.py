"""上海中心大厦 · Tamatamatori · CC BY 4.0。"""

from itertools import pairwise

import bpy
from mathutils import Vector

from landmark_blender import Part, angles, export_model, material, point
from shanghai_profile import BELTS, HEIGHT, PLAN, roof, transform

N = len(PLAN)
LIP = N - 2


def node(i, z, offset=0):
    q = PLAN[i % N] * transform(z)
    p = q + offset * q / abs(q)
    return Vector((p.real, p.imag, z))


def strip(part, points, closed=True, smooth=False):
    start = len(part.v)
    n = len(points)
    for a, b in points:
        part.v.extend((a, b))
    for i in range(n if closed else n - 1):
        j, k = start + 2 * i, start + 2 * ((i + 1) % n)
        part.face(j, k, k + 1, j + 1, smooth=smooth)


def collar(part, z, height, width):
    # 外挑水平翼缘有独立的顶面、斜面，应用统一着色后仍能读出阴影。
    for (a, r), (b, s) in pairwise([(z, 0.03), (z + height * 0.35, width), (z + height, 0.03)]):
        strip(part, [(node(i, a, r), node(i, b, s)) for i in range(N)], smooth=True)


def facade(glass, trim, dark):
    wall, spine, fins, belts, lines = (Part() for _ in range(5))
    # 连续的旋转幕墙，凹槽的两面保留硬边。顶端单独建鳍片与内部屋面。
    levels = [0, 8, 19, 27, 37.95] + [z for c in BELTS for z in (c - 31, c - 5, c, c + 5)] + [557, 574, 588]
    for a, b in pairwise(levels):
        strip(wall, [(node(i, a), node(i, b)) for i in range(LIP + 1)], False, True)
        strip(spine, [(node(i, a), node(i, b)) for i in range(LIP, N + 1)], False)
        for i in (0, LIP):
            spine.tube(node(i, max(0.1, a)), node(i, b), 0.46, 6, False)
        for i in range(0, LIP, 2):
            strip(fins, [(node(i, a, d), node(i, b, d)) for d in (0, 0.29)], False)
    floor = len(wall.v)
    wall.v.extend(node(i, 0) for i in range(N))
    wall.face(*reversed(range(floor, floor + N)))
    for z in BELTS:
        strip(belts, [(node(i, z - 4.9, 0.18), node(i, z + 4.9, 0.18)) for i in range(N)], smooth=True)
        for offset in (-5.6, 4.65):
            collar(lines, z + offset, 1.05, 0.71)
    for lo, hi in pairwise([0, *BELTS, 555]):
        for j in range(1, round((hi - lo) / 4.6)):
            z = lo + (hi - lo) * j / round((hi - lo) / 4.6)
            if lo + 6 < z < hi - 6:
                # 细横梃隔一根竖梃取点，开口两侧及槽底仍需保留。
                indices = [*range(0, LIP + 1, 2), N - 1]
                strip(lines, [(node(i, z, 0.21), node(i, z + 0.23, 0.21)) for i in indices], smooth=True)
    wall.build("01 · 旋转收分的外层幕墙", glass)
    spine.build("02 · V 形凹槽及边梁", trim)
    fins.build("03 · 螺旋竖梃", trim)
    belts.build("04 · 避难与设备层环带", dark)
    lines.build("05 · 各层横梃及悬挑翼缘", trim)


def crown(glass, trim, dark):
    louvers, wall, rim, structure, deck = (Part() for _ in range(5))
    for i in range(LIP):
        if 3 <= i % 32 <= 27:
            strip(louvers, [(node(j, 558, 0.26), node(j, 571, 0.26)) for j in (i, i + 1)], False)
            louvers.tube(node(i, 558, 0.4), node(i, 571, 0.4), 0.24, 4, False)
    for z in (557.8, 564, 570.8, 579, 587.5):
        collar(rim, z, 0.86, 0.49)
    # 塔冠端部沿周向逐渐降低，折返的槽口只接至低侧，保留开口。
    for k in range(6):

        def rib(i, step=k):
            a, b = 588, roof(i) - 0.7
            return node(i, a + (b - a) * step / 6)

        strip(wall, [(rib(i), rib(i, k + 1)) for i in range(LIP + 1)], False, True)
        for i in range(0, LIP + 1, 2):
            structure.tube(rib(i), rib(i, k + 1), 0.205, 5, False)
        if k:
            strip(rim, [(rib(i), rib(i) + Vector((0, 0, 0.31))) for i in range(LIP + 1)], False)
    strip(wall, [(node(i, 588), node(i, 599.2)) for i in range(LIP, N + 1)], False)
    strip(rim, [(node(i, roof(i) - 0.7), node(i, roof(i))) for i in range(LIP + 1)], False)
    strip(rim, [(node(i, roof(i)), node(i, roof(i) - 0.35, -1.1)) for i in range(LIP + 1)], False)
    for i in range(0, LIP + 1, 4):
        end = node(i, roof(i) - 0.4, -0.9)
        structure.tube(node(i, 588, -4.1), end, 0.33, 5)
    # 按斜切塔冠的内凹收水面与中央机房简化，保持顶部有纵深。
    deck.shell([(20.7, 584), (20.7, 589), (6.4, 586.4), (6.4, 588.8)], 64)
    for a in angles(32):
        structure.tube(point(6.4, a, 586.5), point(20.7, a, 589), 0.135, 5)
    louvers.build("06 · 塔冠百叶与开孔", dark)
    wall.build("07 · 斜切玻璃鳍片", glass)
    rim.build("08 · 冠顶压条与横梁", trim)
    structure.build("09 · 塔冠支撑桁架", trim)
    deck.build("10 · 集水屋面", dark)


def lobby(trim, dark):
    feet, base = Part(), Part()
    for i in range(0, LIP, 3):
        feet.tube(node(i, 0.16, 0.3), node(i, 19, 0.3), 0.58, 7)
    for z in (0, 7.5, 18.5, 37.5):
        collar(base, z, 1.1, 1.25)
    base.build("11 · 首层与空中大堂檐口", dark)
    feet.build("12 · 入口框架", trim)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    glass = material("蓝灰玻璃", (0.128, 0.27, 0.385))
    trim = material("银色铝合金", (0.47, 0.60, 0.68))
    dark = material("深色金属", (0.052, 0.105, 0.158))
    facade(glass, trim, dark)
    crown(glass, trim, dark)
    lobby(trim, dark)
    export_model("shanghai-tower", "Shanghai Tower", HEIGHT)
