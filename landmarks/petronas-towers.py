"""吉隆坡双子塔 · Tamatamatori · CC BY 4.0。米制原创网格，留出双塔与空中桥之间的天空。"""

from math import cos, pi, radians, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material
from petronas_profile import (
    BALL,
    BEARINGS,
    BRIDGE,
    DECK_HEIGHT,
    DECK_WIDTH,
    DECK_Y,
    HALF,
    HEIGHT,
    SPAN,
    STEPS,
    WINGS,
)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
steel, facade, shadow, crown, span, frame, detail = [Part() for _ in range(7)]
SIGNS = (-1, 1)
BASE = -6


def polar(radius, a):
    return complex(radius * cos(a), radius * sin(a))


def vertex(c, z):
    return Vector((c.real, c.imag, z))


def prism(part, path, lo, hi, smooth=False):
    n = len(path)
    k = len(part.v)
    for z in (lo, hi):
        part.v.extend(vertex(c, z) for c in path)
    for i in range(n):
        j = (i + 1) % n
        part.face(k + i, k + j, k + n + j, k + n + i, smooth=smooth)
    part.face(*reversed(range(k, k + n)))
    part.face(*range(k + n, k + 2 * n))


def rect(part, x, y, width, depth, lo, hi):
    prism(
        part,
        [complex(x + u * width / 2, y + v * depth / 2) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
        lo,
        hi,
    )


def turn(part, c, levels, count=24):
    k = len(part.v)
    part.shell(levels, count)
    for j in range(k, len(part.v)):
        part.v[j] += vertex(c, 0)


def star(c, r, angle):
    # 两个相差 45° 的正方形，八个尖角之间各接一段圆弧。
    path = []
    for j in range(8):
        a = angle + j * pi / 4
        path.append(c + polar(r, a))
        axis = a + pi / 8
        center = c + polar(0.757 * r, axis)
        path.extend(center + polar(0.175 * r, axis + radians(k)) for k in range(-66, 67, 22))
    return path


def tower(s):
    c = complex(s * HALF, 0)
    a = radians(BEARINGS[s])
    bottom = BASE
    for z, r in STEPS:
        # 相邻台阶相接。正面保留尖角边柱和双道檐，密集楼层线单独导出。
        prism(facade, star(c, r - 0.56, a), bottom, z)
        prism(steel, star(c, r, a), z - 0.6, z)
        prism(steel, star(c, r - 0.12, a), z - 1.6, z - 1.24)
        for j in range(8):
            corner = c + polar(r - 0.45, a + j * pi / 4)
            steel.tube(vertex(corner, bottom), vertex(corner, z - 0.55), 0.33, 6)
        level = z - 4
        while level > max(0, bottom) + 0.8:
            prism(detail, star(c, r - 0.06, a), level - 0.55, level + 0.14)
            level -= 4
        for j in range(8):
            axis = a + (j + 0.5) * pi / 4
            for t in (-1, 1):
                pos = c + polar(0.757 * (r - 0.56), axis) + polar(0.175 * (r - 0.56), axis + t * radians(66))
                detail.tube(vertex(pos, bottom), vertex(pos, z - 0.6), 0.19, 5)
        bottom = z
    # 四层金属收分，按实拍保留竖向肋、环形压边、球体和长针。
    turn(
        crown,
        c,
        [
            (12.45, 378.4),
            (11.9, 380),
            (10.0, 381),
            (9.8, 386.5),
            (7.7, 389),
            (7.45, 393.5),
            (5.1, 396),
            (4.9, 400),
            (3.2, 401.9),
            (3, 405),
            (1.6, 406),
            (1.45, 412),
        ],
        32,
    )
    for z, r, b in ((386.5, 9.85, 381), (393.5, 7.55, 388.9), (400, 4.96, 396), (405, 3, 402)):
        for j in range(16):
            pos = c + polar(r, a + j * tau / 16)
            crown.tube(vertex(pos, b - 0.33), vertex(pos, z), r * 0.066, 6)
        turn(steel, c, [(r * 1.075, z - 0.35), (r * 1.075, z)], 32)
    turn(crown, c, [(3.12 * cos(radians(t)), BALL + 3.12 * sin(radians(t))) for t in range(-75, 76, 15)], 32)
    for t in range(-60, 61, 15):
        z = BALL + 3.12 * sin(radians(t))
        turn(steel, c, [(3.12 * cos(radians(t)) + 0.1, z + h) for h in (-0.075, 0.075)], 24)
    turn(
        steel,
        c,
        [
            (1.13, BALL),
            (1.02, 418),
            (0.34, HEIGHT - 1.2),
            (0.7, HEIGHT - 0.91),
            (0.68, HEIGHT - 0.42),
            (0.23, HEIGHT),
        ],
        16,
    )


def wing(s):
    x, y = WINGS[s]
    c = complex(x, y)
    # 面向西北广场的圆形附楼和较矮的连接部。
    rect(shadow, x, 29.8, 20.8, 17, BASE, 175)
    turn(facade, c, [(11.05, BASE), (11.05, 176), (10.35, 177), (10.35, 184.3)], 36)
    for z in (175.75, 180, 184.3):
        turn(steel, c, [(11.44 if z < 177 else 10.67, z), (11.44 if z < 177 else 10.67, z + 0.63)], 36)
    for z in range(4, 176, 4):
        turn(detail, c, [(11.54, z - 0.5), (11.54, z + 0.14)], 36)


def skybridge():
    y, z, w = DECK_Y, BRIDGE, DECK_WIDTH
    # 两层玻璃廊道。端部收进星形凹角，钢管成对落到两侧支承。
    rect(span, 0, y, SPAN, w, z + 0.48, z + DECK_HEIGHT - 0.49)
    for dz in (0, 4.48, DECK_HEIGHT - 0.55):
        rect(frame, 0, y, SPAN, w + 0.32, z + dz, z + dz + 0.55)
    rect(frame, 0, y, 2.9, w + 0.67, z - 0.45, z + DECK_HEIGHT + 0.18)
    for s in SIGNS:
        rect(shadow, s * 28.2, y, 3.3, 7, z - 0.45, z + DECK_HEIGHT)
        for t in SIGNS:
            a = Vector((s * 25.0, y + t * 5.4, 122))
            b = Vector((s * 0.72, y + t * 2.04, z - 0.6))
            frame.tube(a, b, 0.55, 10)
            for k in (0.05, 0.5, 0.95):
                frame.tube(a.lerp(b, k - 0.01), a.lerp(b, k + 0.01), 0.695, 10)
            rect(frame, a.x, a.y, 3.9, 1.9, 120.3, 123.3)
            for j in range(1, 10):
                rect(detail, j * s * 2.72, y + t * w / 2, 0.11, 0.13, z, z + DECK_HEIGHT)
    rect(frame, 0, y, 2.85, w + 0.2, z - 1.38, z)


for s in SIGNS:
    tower(s)
    wing(s)
skybridge()
facade.build("八角星幕墙与圆形附楼", material("蓝绿玻璃", (0.105, 0.255, 0.31)))
shadow.build("附楼连接段与桥端", material("内侧玻璃", (0.065, 0.14, 0.19)))
steel.build("檐口与塔针", material("不锈钢", (0.71, 0.78, 0.83)))
crown.build("塔冠与球饰", material("银灰金属", (0.52, 0.61, 0.67)))
span.build("双层空中桥", material("天桥玻璃", (0.09, 0.23, 0.34)))
frame.build("四腿斜撑与桥架", material("拉丝钢", (0.56, 0.64, 0.7)))
detail.build("楼层遮阳带与窗梃", material("遮阳板", (0.65, 0.73, 0.76)))
export_model("petronas-towers", "双子塔", HEIGHT)
