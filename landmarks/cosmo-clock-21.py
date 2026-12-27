"""Cosmo Clock 21（横滨摩天轮）外观 · KeshikiEngine · CC BY 4.0。

X 沿轮面朝北，Y 沿轮轴朝西，z = 0 为支腿落地处。尺寸由七张照片与国土地理院的矢量求得。
"""

from itertools import pairwise
from math import cos, pi, radians, sin

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

HUB_Z = 62
CABINS = 60
# 直径 100 m 量在吊舱的转轴上，舱体中心悬在转轴之下
CABIN_R, CABIN_LONG, HANG_R, SAG = 1.3, 1.85, 50, 0.9
# 两片辐条在轮毂处相距 8 m，到外缘收拢为 2.9 m
FLANGE_R, FLANGE_Y, TIP_R, TIP_Y = 2.2, 4.1, 50, 1.5
RIM_R, RIM_Y = 45.27, 2.16
RINGS = (7.3, 12.6, 17.9, 23.2, 28.8, 34.3, 39.8)
NOTCH_R, POINT_R = RINGS[3], RINGS[4]
# 支腿：(x, |y|) 在 z = 58 与 z = 0 处；内侧四条几乎直立，外侧四条向外张开
LEGS = (((1.55, 4.9), (23.6, 3.85)), ((1.5, 6.55), (23.6, 15.6)))
DECKS = (35.5, 22.4, 9.3)
CLOCK_Z, CLOCK_WIDE, CLOCK_HIGH = 49.4, 16, 4.25


def on_wheel(r, k, y):
    """自西面看，第 k 根辐条由正上方起顺时针。"""
    a = radians(6 * k)
    return Vector((-r * sin(a), y, HUB_Z + r * cos(a)))


def plane_y(r):
    return FLANGE_Y + (TIP_Y - FLANGE_Y) * (r - FLANGE_R) / (TIP_R - FLANGE_R)


def leg(which, z, east_west, north_south):
    (x1, y1), (x0, y0) = LEGS[which]
    t = z / 58
    return Vector((north_south * (x0 + (x1 - x0) * t), east_west * (y0 + (y1 - y0) * t), z))


def slab(part, outline, low, high):
    """水平的板：outline 俯视逆时针。"""
    k, n = len(part.v), len(outline)
    for z in (low, high):
        part.v.extend(Vector((x, y, z)) for x, y in outline)
    part.face(*reversed(range(k, k + n)))
    part.face(*range(k + n, k + 2 * n))
    for i in range(n):
        j = (i + 1) % n
        part.face(k + i, k + j, k + j + n, k + i + n)


def upright(part, outline, near, far):
    """竖直的板：outline 为 (x, z)，自 +Y 一侧看逆时针，由 near 伸到 far（far 更靠外）。"""
    k, n = len(part.v), len(outline)
    for y in (near, far):
        part.v.extend(Vector((x, y, z)) for x, z in outline)
    front, back = range(k + n, k + 2 * n), range(k, k + n)
    out = far > near
    part.face(*(front if out else reversed(front)))
    part.face(*(reversed(back) if out else back))
    for i in range(n):
        j = (i + 1) % n
        side = (k + i, k + j, k + j + n, k + i + n)
        part.face(*(side if out else reversed(side)))


def wheel(white, crimson, cable):
    spokes, struts, rim, star, wires, hub = (Part() for _ in range(6))
    for k in range(CABINS):
        for s in (-1, 1):
            spokes.tube(on_wheel(FLANGE_R, k, s * FLANGE_Y), on_wheel(TIP_R, k, s * TIP_Y), 0.13, 6)
            for r in RINGS:
                wires.tube(on_wheel(r, k, s * plane_y(r)), on_wheel(r, k + 1, s * plane_y(r)), 0.05, 4, False)
            # 相邻辐条之间的斜杆，隔格换向
            for i, (a, b) in enumerate(pairwise(RINGS)):
                if a == NOTCH_R:
                    continue
                u, w = (a, b) if (i + k) % 2 else (b, a)
                wires.tube(on_wheel(u, k, s * plane_y(u)), on_wheel(w, k + 1, s * plane_y(w)), 0.045, 4, False)
            u, w = (POINT_R, NOTCH_R) if k % 2 else (NOTCH_R, POINT_R)
            star.tube(on_wheel(u, k, s * plane_y(u)), on_wheel(w, k + 1, s * plane_y(w)), 0.1, 5, False)
            rim.tube(on_wheel(RIM_R, k, s * (plane_y(RIM_R) - 0.1)), on_wheel(RIM_R, k, s * RIM_Y), 0.16, 6)
            for half in (0, 0.5):
                rim.tube(on_wheel(RIM_R, k + half, s * RIM_Y), on_wheel(RIM_R, k + half + 0.5, s * RIM_Y), 0.14, 6, False)
        # 两片辐条之间的横杆与交叉
        for r in (*RINGS[3:], RIM_R, 48):
            struts.tube(on_wheel(r, k, -plane_y(r)), on_wheel(r, k, plane_y(r)), 0.08, 5, False)
        for a, b in pairwise((*RINGS[4:], RIM_R)):
            for s in (-1, 1):
                struts.tube(on_wheel(a, k, -s * plane_y(a)), on_wheel(b, k, s * plane_y(b)), 0.05, 4, False)
    for s in (-1, 1):
        hub.tube((0, s * (FLANGE_Y - 0.3), HUB_Z), (0, s * (FLANGE_Y + 0.3), HUB_Z), FLANGE_R + 0.25, 30)
        hub.tube((0, s * (FLANGE_Y + 0.3), HUB_Z), (0, s * (FLANGE_Y + 1), HUB_Z), 1.5, 20)
    hub.tube((0, -FLANGE_Y, HUB_Z), (0, FLANGE_Y, HUB_Z), 1.35, 20, False)
    spokes.build("辐条", white)
    struts.build("两片辐条之间的横杆", cable)
    wires.build("细拉杆", cable)
    star.build("锯齿环", crimson)
    rim.build("轮圈", crimson)
    hub.build("轮毂", cable)


# 自西面看顺时针：每隔 15 个是一个透明的，其间依次为黄、绿、蓝、藏青、深红、橙
PAINTS = (("黄", 1, 10), ("绿", 11, 20), ("蓝", 21, 29), ("藏青", 31, 40), ("深红", 41, 50), ("橙", 51, 59))


def cabins(paints, white, glass):
    bodies = {name: Part() for name in paints}
    panes, tops = Part(), Part()
    for k in range(CABINS):
        paint = "白" if k % 15 == 0 else next(name for name, first, last in PAINTS if first <= k <= last)
        body, pivot, h = bodies[paint], on_wheel(HANG_R, k, 0), CABIN_LONG / 2
        c = pivot - Vector((0, 0, SAG))
        body.tube(c - Vector((0, h, 0)), c + Vector((0, h, 0)), CABIN_R, 14)
        body.tube(pivot - Vector((0, TIP_Y, 0)), pivot + Vector((0, TIP_Y, 0)), 0.13, 6, False)

        def band(r, low, high, y, n=4, c=c):
            return [c + Vector((r * cos(a), y, r * sin(a))) for a in (radians(low + (high - low) * i / n) for i in range(n + 1))]

        # 两侧弧面与两端的窗；底下半截是涂色的钢板
        for low, high in ((2, 48), (132, 178)):
            start = len(panes.v)
            panes.v.extend(band(CABIN_R + 0.03, low, high, h * 0.86) + band(CABIN_R + 0.03, low, high, -h * 0.86))
            for i in range(4):
                panes.face(start + i, start + i + 1, start + i + 6, start + i + 5)
        for s in (-1, 1):
            start = len(panes.v)
            panes.v.extend(band(CABIN_R * 0.86, 4, 176, s * (h + 0.03), 7))
            ring = range(start, start + 8)
            panes.face(*(reversed(ring) if s > 0 else ring))
        tops.block((c.x, c.y), (1, 0), 1.0, 1.1, c.z + CABIN_R * 0.93, c.z + 1.4)
    for name, part in bodies.items():
        part.build("吊舱 · " + name, paints[name])
    panes.build("吊舱的窗", glass)
    tops.build("吊舱顶上的空调", white)


def frame(steel):
    legs, beams, braces, ladders = Part(), Part(), Part(), Part()
    for s in (-1, 1):
        beams.block((0, s * 6), (1, 0), 3.4, 3, 59.3, 61.3)
        for which in (0, 1):
            for u in (-1, 1):
                nodes = (-1.2, *reversed(DECKS), CLOCK_Z - 1.6, 59.4)
                for i, (a, b) in enumerate(pairwise(nodes)):
                    p, q = leg(which, a, s, u), leg(which, b, s, u)
                    legs.tube(p, q, 0.62 - 0.05 * i, 12)
                    axis = (q - p).normalized()
                    if b < 60:
                        legs.tube(q - axis * 0.25, q + axis * 0.25, 0.8 - 0.05 * i, 12)
            # 正面的桁架：每一层由两腿汇到下层横梁的正中，最下一层交叉
            for z in (*DECKS, CLOCK_Z - 1.6):
                beams.tube(leg(which, z, s, -1), leg(which, z, s, 1), 0.3, 8, False)
                if z < 40:
                    drop = Vector((0, 0, -1.1))
                    beams.tube(leg(which, z, s, -1) + drop, leg(which, z, s, 1) + drop, 0.2, 6, False)
            for high, low in pairwise((CLOCK_Z - 1.6, *DECKS)):
                foot = (leg(which, low, s, -1) + leg(which, low, s, 1)) / 2
                for u in (-1, 1):
                    braces.tube(leg(which, high, s, u), foot, 0.24, 8, False)
            for u in (-1, 1):
                braces.tube(leg(which, DECKS[2], s, u), leg(which, 0.5, s, -u), 0.24, 8, False)
        for u in (-1, 1):
            for z in DECKS:
                beams.tube(leg(0, z, s, u), leg(1, z, s, u), 0.26, 8, False)
            for i, (a, b) in enumerate(pairwise((0.5, *reversed(DECKS), CLOCK_Z - 1.6))):
                braces.tube(leg(i % 2, a, s, u), leg(1 - i % 2, b, s, u), 0.2, 6, False)
        # 正中的检修梯井
        for z in range(12, 45, 3):
            y = s * (leg(0, z, 1, 1).y + 1.2)
            for x, w in ((-1.1, 0), (1.1, 0), (-1.1, 1.5), (1.1, 1.5)):
                ladders.tube((x, y + s * w, z), (x, y + s * w, z + 3), 0.09, 4, False)
            for a, b in (((-1.1, 0), (1.1, 0)), ((1.1, 0), (1.1, 1.5)), ((1.1, 1.5), (-1.1, 1.5)), ((-1.1, 1.5), (-1.1, 0))):
                ladders.tube((a[0], y + s * a[1], z), (b[0], y + s * b[1], z), 0.07, 4, False)
                ladders.tube((a[0], y + s * a[1], z), (b[0], y + s * b[1], z + 3), 0.05, 4, False)
    legs.build("支腿", steel)
    beams.build("横梁与轮轴座", steel)
    braces.build("斜撑", steel)
    ladders.build("检修梯", steel)


# 七段数码：上、右上、右下、下、左下、左上、中
DIGITS = {"0": "1111110", "1": "0110000", "2": "1101101"}


def clocks(board, figure):
    plate, lit = Part(), Part()
    r, reach = CLOCK_HIGH / 2, (CLOCK_WIDE - CLOCK_HIGH) / 2
    curve = [(pi * (0.5 - i / 10)) for i in range(11)]
    outline = [(reach + r * cos(a), CLOCK_Z + r * sin(a)) for a in curve]
    outline += [(-reach - r * cos(a), CLOCK_Z - r * sin(a)) for a in curve]
    high, wide, bar = 1.45, 0.72, 0.2
    for s in (-1, 1):
        # 自外面看，向右为 -s·X
        upright(plate, [(-s * x, z) for x, z in outline][::-s], s * 9.1, s * 9.7)

        def stroke(x0, x1, z0, z1, s=s):
            xs = sorted((-s * x0, -s * x1))
            corners = [(xs[0], z0), (xs[0], z1), (xs[1], z1), (xs[1], z0)]
            upright(lit, corners, s * 9.7, s * 9.76)

        for x, digit in zip((-3.75, -1.45, 1.45, 3.75), "2100"):
            on = [flag == "1" for flag in DIGITS[digit]]
            x, z = x - (wide if digit == "1" else 0), CLOCK_Z
            for lights, box in zip(
                on,
                (
                    (-wide, wide, high - bar, high + bar),
                    (wide - bar, wide + bar, 0, high),
                    (wide - bar, wide + bar, -high, 0),
                    (-wide, wide, -high - bar, -high + bar),
                    (-wide - bar, -wide + bar, -high, 0),
                    (-wide - bar, -wide + bar, 0, high),
                    (-wide, wide, -bar, bar),
                ),
            ):
                if lights:
                    stroke(x + box[0], x + box[1], z + box[2], z + box[3])
        for z in (-0.7, 0.7):
            stroke(-0.2, 0.2, CLOCK_Z + z - 0.2, CLOCK_Z + z + 0.2)
    plate.build("时钟的面板", board)
    lit.build("时钟的数字", figure)


def station(concrete, teal, dark, steel):
    """轮下的乘车站房，两层平台；依航空照片与一张对岸的照片概括。"""
    floors, trims, rooms, posts = Part(), Part(), Part(), Part()
    outline = [(-19, -14), (-14, -18.8), (19, -18.6), (24.6, -14), (24.6, 9), (20, 12.6), (-15, 12.4), (-19, 8.5)]
    for z in (5.4, 9.0):
        slab(floors, outline, z - 0.45, z)
        for a, b in pairwise([*outline, outline[0]]):
            a, b = Vector((*a, 0)), Vector((*b, 0))
            along = (b - a).normalized()
            middle, ahead = (a + b) / 2, Vector((along.y, -along.x, 0))
            floors.block(middle - ahead * 0.12, ahead, (b - a).length, 0.24, z - 0.1, z + 1.15)
            trims.block(middle + ahead * 0.02, ahead, (b - a).length, 0.12, z - 0.6, z - 0.1)
    for x in range(-16, 24, 6):
        for y in (-15.5, -9.5, 9.6):
            posts.tube((x, y, -1.5), (x, y, 8.6), 0.32, 8, False)
    rooms.block((-4, -3), (0, 1), 25, 14, -1.5, 5)
    rooms.block((28.2, -4.5), (0, 1), 7.4, 19.5, -1.5, 8)
    floors.build("站房的平台", concrete)
    trims.build("平台的绿边", teal)
    rooms.build("站房的房间", dark)
    posts.build("站房的柱", steel)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    white = material("白漆钢管", (0.52, 0.52, 0.49))
    cable = material("白漆细杆", (0.46, 0.46, 0.44))
    crimson = material("紫红漆", (0.2, 0.035, 0.07))
    steel = material("灰漆支架", (0.17, 0.185, 0.21))
    wheel(white, crimson, cable)
    cabins(
        {
            "白": material("吊舱白", (0.6, 0.62, 0.62)),
            "黄": material("吊舱黄", (0.62, 0.36, 0.03)),
            "绿": material("吊舱绿", (0.02, 0.16, 0.12)),
            "蓝": material("吊舱蓝", (0.05, 0.17, 0.42)),
            "藏青": material("吊舱藏青", (0.03, 0.05, 0.16)),
            "深红": material("吊舱深红", (0.3, 0.02, 0.03)),
            "橙": material("吊舱橙", (0.5, 0.1, 0.04)),
        },
        material("空调白", (0.6, 0.6, 0.58)),
        material("吊舱玻璃", (0.09, 0.11, 0.12)),
    )
    frame(steel)
    clocks(material("时钟黑", (0.02, 0.025, 0.035)), material("数字橙", (0.75, 0.33, 0.12)))
    station(material("平台灰白", (0.42, 0.42, 0.39)), material("青绿漆", (0.03, 0.27, 0.23)), material("站房暗灰", (0.12, 0.14, 0.14)), steel)
    export_model("cosmo-clock-21", "Cosmo Clock 21", 112.5)
