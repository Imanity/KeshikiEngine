"""上海环球金融中心 · Tamatamatori · CC BY 4.0。"""

from itertools import pairwise
from math import ceil

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material
from swfc_profile import BELTS, BRIDGE, HALF, HEAD, HEIGHT, SILL, depth, opening

SIGNS = (-1, 1)
BEVEL = 1.33


def quad(part, a, b, c, d, reverse=False):
    j = len(part.v)
    part.v.extend(map(Vector, (a, b, c, d)))
    if reverse:
        part.face(j, j + 3, j + 2, j + 1)
    else:
        part.face(j, j + 1, j + 2, j + 3)


def rail(part, p, q, r):
    part.tube(p, q, r, 4, False)


def box(part, x1, x2, y1, y2, z1, z2):
    j = len(part.v)
    for z in (z1, z2):
        part.v.extend(Vector((x, y, z)) for x, y in ((x1, y1), (x2, y1), (x2, y2), (x1, y2)))
    for k in range(4):
        p, q = j + k, j + (k + 1) % 4
        part.face(p, q, q + 4, p + 4)
    part.face(j, j + 3, j + 2, j + 1)
    part.face(j + 4, j + 5, j + 6, j + 7)


def span(a, b, steps):
    return [a + (b - a) * i / steps for i in range(steps + 1)]


def envelope(glass, blue, metal, dark):
    wings, arcs, cheeks, ends, lining, seams, corner = (Part() for _ in range(7))

    # 每一标高都取正方形和两弧面相截的边界。X 两端保留凹入的竖边。
    def edge(s, t, z):
        return s * (HALF - depth(z)), t * depth(z), z

    def outer(s, t, z):
        return s * (HALF - BEVEL), t * BEVEL, z

    def inside(s, t, z):
        return s * opening(z), t * depth(z), z

    for bottom, top, cut in ((0, SILL, False), (SILL, HEAD, True), (HEAD, HEIGHT, False)):
        for a, b in pairwise(span(bottom, top, ceil((top - bottom) / 5))):
            for t in SIGNS:
                if not cut:
                    quad(arcs, edge(-1, t, a), edge(1, t, a), edge(1, t, b), edge(-1, t, b), t > 0)
                for s in SIGNS:
                    quad(wings, edge(s, t, a), outer(s, t, a), outer(s, t, b), edge(s, t, b), s * t > 0)
                    rail(seams, edge(s, t, a), edge(s, t, b), 0.22)
                    if cut:
                        quad(
                            cheeks, inside(s, t, a), edge(s, t, a), edge(s, t, b), inside(s, t, b), s * t > 0
                        )
                        rail(seams, inside(s, t, a), inside(s, t, b), 0.20)
            if cut:
                for s in SIGNS:
                    quad(lining, inside(s, -1, a), inside(s, 1, a), inside(s, 1, b), inside(s, -1, b), s > 0)
    for z in (0, SILL, HEAD, HEIGHT):
        if z in (0, HEIGHT):
            poly = [
                outer(1, -1, z),
                outer(1, 1, z),
                edge(1, 1, z),
                edge(-1, 1, z),
                outer(-1, 1, z),
                outer(-1, -1, z),
                edge(-1, -1, z),
                edge(1, -1, z),
            ]
            j = len(ends.v)
            ends.v.extend(map(Vector, poly))
            indices = range(j, j + 8)
            ends.face(*(indices if z else reversed(indices)))
        else:
            quad(lining, inside(-1, -1, z), inside(1, -1, z), inside(1, 1, z), inside(-1, 1, z), z == HEAD)
    for s in SIGNS:
        quad(corner, outer(s, -1, 0), outer(s, 1, 0), outer(s, 1, HEIGHT), outer(s, -1, HEIGHT), s < 0)
        for t in SIGNS:
            rail(seams, outer(s, t, 0), outer(s, t, HEIGHT), 0.22)
    wings.build("01 · 四面平直幕墙", glass)
    arcs.build("02 · 两道弧形立面", blue)
    cheeks.build("03 · 塔冠两翼", blue)
    ends.build("04 · 塔底和屋面", metal)
    lining.build("05 · 梯形风洞内壁", dark)
    seams.build("06 · 转角和弧形包边", metal)
    corner.build("07 · 竖向端墙", dark)


def facade(metal, dark):
    louvers, ribs, piers, grilles = (Part() for _ in range(4))
    # 弧面外挑横向遮阳板。开洞高度内分成左右两段，不能跨过中部。
    levels = span(6, SILL, 198) + span(SILL, HEAD, 21)[1:] + span(HEAD, HEIGHT - 0.35, 6)[1:]
    for i, z in enumerate(levels):
        d = depth(z)
        u = HALF - d
        for t in SIGNS:
            for left, right in ((-u, u),) if z <= SILL or z >= HEAD else ((-u, -opening(z)), (opening(z), u)):
                quad(
                    louvers,
                    (left, t * d, z),
                    (right, t * d, z),
                    (right, t * (d + 0.41), z + 0.07),
                    (left, t * (d + 0.41), z + 0.07),
                    t < 0,
                )
                rail(ribs, (left, t * (d + 0.41), z + 0.07), (right, t * (d + 0.41), z + 0.07), 0.085)
            if i % 2 == 0 or z > 400:
                for s in SIGNS:
                    rail(
                        piers,
                        (s * (u + 0.04), t * (d + 0.04), z),
                        (s * (HALF - BEVEL + 0.04), t * (BEVEL + 0.04), z),
                        0.061,
                    )
                rail(piers, (t * (HALF - BEVEL), -BEVEL, z), (t * (HALF - BEVEL), BEVEL, z), 0.11)
    for z in BELTS:
        d = depth(z)
        for s in SIGNS:
            for t in SIGNS:
                for h in (z - 1.06, z + 1.06):
                    a, b = 3.2, min(d - 1.45, 32.0)
                    rail(
                        grilles,
                        (s * (HALF - a + 0.09), t * (a + 0.09), h),
                        (s * (HALF - b + 0.09), t * (b + 0.09), h),
                        0.27,
                    )
    # 端部两条竖向肋和斜撑，在侧视时形成连续的检修带。
    for s in SIGNS:
        for a, b in pairwise(span(0, HEIGHT, 58)):
            for t in SIGNS:
                rail(
                    piers,
                    (s * (HALF - BEVEL + 0.09), t * 1.22, a),
                    (s * (HALF - BEVEL + 0.09), -t * 1.22, b),
                    0.09,
                )
    louvers.build("08 · 外挑横向遮阳板", metal)
    ribs.build("09 · 弧面水平压条", metal)
    piers.build("10 · 侧面分层与端部支架", metal)
    grilles.build("11 · 设备层水平通风带", dark)


def crown(glass, metal, dark):
    upper, lower, beams, canopy, roof = (Part() for _ in range(5))
    box(upper, -opening(HEAD) - 0.1, opening(HEAD) + 0.1, -3, 3, BRIDGE, HEAD)
    for z in (BRIDGE, 473.75, HEAD - 0.3):
        box(beams, -opening(z), opening(z), -3.23, 3.23, z, z + 0.29)
    for t in SIGNS:
        for x in span(-27.5, 27.5, 40):
            rail(beams, (x, t * 3.06, BRIDGE), (x, t * 3.06, HEAD), 0.095)
        for s in SIGNS:
            for z in span(436, 470, 14):
                rail(beams, (s * opening(z), 0, z), (s * opening(z), t * depth(z), z), 0.088)
    # 97 层步道上方的窄弧形顶棚与风洞下沿之间保留退台。
    box(lower, -opening(440), opening(440), -3.1, 3.1, SILL, 441.7)

    def arch(x, y):
        return x, y, 442.65 - 0.095 * y * y

    for a, b in pairwise(span(-3.1, 3.1, 8)):
        quad(canopy, arch(-24, a), arch(24, a), arch(24, b), arch(-24, b))
        for x in span(-24, 24, 12):
            rail(beams, arch(x, a), arch(x, b), 0.083)
    for t in SIGNS:
        for z in (438.6, 441.5):
            box(beams, -24, 24, t * 3.1 - 0.15, t * 3.1 + 0.15, z, z + 0.26)
        for x in span(-24, 24, 24):
            rail(beams, (x, t * 3.1, 438.6), (x, t * 3.1, 441.65), 0.091)
        box(roof, -38.9, 38.9, t * 1.87 - 0.13, t * 1.87 + 0.13, 491.35, HEIGHT)
    upper.build("12 · 100 层悬空长廊", glass)
    lower.build("13 · 97 层天桥", dark)
    beams.build("14 · 天桥窗框与支架", metal)
    canopy.build("15 · 天桥弧形顶棚", glass)
    roof.build("16 · 屋面金属压顶", metal)


def lobby(glass, metal):
    base, ledge = Part(), Part()
    for s in SIGNS:
        for t in SIGNS:

            def pt(u, d, z, s=s, t=t):
                return s * (HALF / 2 + u + d), t * (HALF / 2 - u + d), z

            quad(base, pt(-13, 0.1, 0), pt(13, 0.1, 0), pt(13, 0.1, 11), pt(-13, 0.1, 11), s * t < 0)
            quad(ledge, pt(-12, 0, 6), pt(12, 0, 6), pt(12, 2.3, 6), pt(-12, 2.3, 6), s * t < 0)
            rail(ledge, pt(-12, 2.3, 6), pt(12, 2.3, 6), 0.19)
            for x in span(-12, 12, 8):
                rail(ledge, pt(x, 0.23, 0), pt(x, 0.23, 11), 0.13)
    base.build("17 · 首层大堂", glass)
    ledge.build("18 · 入口挑檐及竖梃", metal)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    glass = material("灰蓝玻璃", (0.091, 0.225, 0.345))
    blue = material("弧面深蓝玻璃", (0.042, 0.124, 0.224))
    metal = material("银色铝合金", (0.58, 0.66, 0.71))
    dark = material("深灰", (0.045, 0.07, 0.105))
    envelope(glass, blue, metal, dark)
    facade(metal, dark)
    crown(glass, metal, dark)
    lobby(glass, metal)
    export_model("shanghai-wfc", "Shanghai World Financial Center", HEIGHT)
