"""大洗的神矶鸟居与四周的礁石：礁石取自国土地理院的 1 m 高程，鸟居的比例量自照片，长度量自航空照片。"""

from math import cos, radians, sin

import numpy as np
from landmark_blender import Part, export_model, material
from mathutils import Vector
from rock import Rock, blocks, largest_only, measured, paint, ragged, simplify
from torii import beam, bowed, loft, trunk

# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.4
# 鸟居四周与南面外礁各自的三角形数
NEAR, FAR = 44_000, 9_000

# 鸟居的中心、石座底面的海拔与笠木的方位
MIDDLE, FOOT, BEARING = (1.1, -6.0), 1.45, 35.0
# 各部分的比例量自照片，绝对的大小取笠木长 5.46 m：航空照片量得约 5.6 m，照片中的礁石推得约 5.3 m
SIZE = 0.975

ROCKS = [
    ("向阳的顶面", (0.078, 0.071, 0.061)),
    ("礁石", (0.060, 0.055, 0.047)),
    ("浪湿的基部", (0.036, 0.033, 0.029)),
]


# 航空照片中刚露出水面、高程没有测到的外礁：以鸟居为原点的东、北，半长、半宽、长轴方位；高度为估计
AWASH = [
    (35, -45, 5, 3, 120),
    (39, -47, 3, 2, 60),
    (33, -51, 3, 2, 100),
    (49, -19, 3.5, 2.5, 60),
    (47, 9, 3, 2, 90),
    (19, -50, 2.5, 2.5, 0),
    (43, -106, 5, 3, 160),
    (36, -128, 7, 5, 150),
    (1, -130, 8, 5, 170),
    (-33, -170, 4, 3, 20),
    (-55, -182, 4, 3, 60),
    (-44, -195, 5, 3, 150),
    (0, -187, 4, 3, 0),
    (7, -205, 6, 3, 150),
    (47, -165, 5, 4, 30),
]


def offshore(x, y):
    """北面的大礁与沙滩相连，沿礁石的西北缘截断。"""
    edge = np.where(x < -9, 22 + (x + 25) * 1.1, 42)
    return np.where(x < -25, (y < 18) & (x > np.where(y < -120, -62, -36)), y < edge)


(x, y, height), _ = measured("oarai-torii")
east, north = np.meshgrid(x, y)
height = np.where((height <= -0.5) | ~offshore(east, north), DEEP - 1, height)
for spot_east, spot_north, long, short, bearing in AWASH:
    at_east, at_north = spot_east + MIDDLE[0], spot_north + MIDDLE[1]
    along = (sin(radians(bearing)), cos(radians(bearing)))
    aside, ahead = (east - at_east) * along[1] - (north - at_north) * along[0], (east - at_east) * along[0] + (north - at_north) * along[1]
    height = np.maximum(height, 0.7 - 1.2 * np.hypot(ahead / long, aside / short) ** 2)
height = np.maximum(height, DEEP - 1)
# 高程把沙滩前的一块削低了，照片中它高约 1.9 m
height = np.where((east > -36) & (east < -26) & (north > -5) & (north < 4) & (height > 0.3), height * 1.35, height)
# 贴着水面的石缘不在高程中，照片中各块都比它宽出半米多
for _ in range(2):
    around = np.pad(height, 1, constant_values=DEEP - 1)
    beside = np.max([around[:-2, 1:-1], around[2:, 1:-1], around[1:-1, :-2], around[1:-1, 2:]], 0)
    height = np.where(offshore(east, north), np.maximum(height, beside - 0.7), height)


def pitted(p):
    """砾岩碎成大小不一的块，表面坑洼不平。"""
    # 块的边界扭曲一些，才不像砌出来的
    bent = p + 0.5 * np.stack([ragged(p, (3, 3, 3), 2, seed=40 + axis) for axis in range(3)], -1)
    big, seam = blocks(bent, (4.5, 4.5, 2.2), seed=3)
    small, slit = blocks(bent, (1.3, 1.3, 0.8), seed=9)
    cracked = 0.6 * np.clip(1 - seam / 0.14, 0, 1) + 0.3 * np.clip(1 - slit / 0.25, 0, 1)
    return 0.42 * big + 0.36 * small - cracked + 0.3 * ragged(p, (6, 6, 3), 2, seed=21) + 0.12


def level_at_feet(p):
    """石座四周压平，柱脚才不会一边悬空、一边被埋住。"""
    along = np.array((sin(radians(BEARING)), cos(radians(BEARING))))
    feet = [np.array(MIDDLE) + side * 1.42 * along for side in (-1, 1)]
    away = np.min([np.hypot(p[..., 0] - foot[0], p[..., 1] - foot[1]) for foot in feet], 0)
    return pitted(p) * np.clip(away - 0.6, 0, 1)


def body_of(south, top, step, count):
    """某一段的礁石：鸟居四周做得细，远处的粗。"""
    rock = Rock((x[0] + 1, south, DEEP), (x[-1] - 1, top, height[(y >= south) & (y <= top)].max() + 1), step)
    rock.raise_heights(x, y, height)
    rock.roughen(level_at_feet)
    points, triangles = rock.surface()
    return simplify(points, largest_only(points, triangles), count)


near, far = body_of(-32, y[-1], 0.2, NEAR), body_of(y[0] + 1, -32, 0.4, FAR)
points, normals = (np.vstack([near[k], far[k]]) for k in (0, 2))
triangles = np.vstack([near[1], far[1] + len(near[0])])
middle = points[triangles].mean(1)
patchy = ragged(middle, (5, 5, 3), 3, seed=21)
upward = normals[triangles].mean(1)[:, 2]
kinds = np.select([middle[:, 2] < 0.55 + 0.35 * patchy, upward + 0.6 * patchy > 0.75], [2, 0], 1)
paint(points, triangles, normals, kinds, ROCKS)

granite = material("花岗岩", (0.40, 0.385, 0.355))
stained = material("长了地衣的贯", (0.245, 0.235, 0.205))
# 以下的尺寸在建成时乘以 SIZE，高度从石座顶面算起
PLINTH = 0.30


def stand(part, name, paint):
    """由沿笠木的坐标转到东、北与海拔。"""
    along = Vector((sin(radians(BEARING)), cos(radians(BEARING)), 0))
    ahead = Vector((-along.y, along.x, 0))
    base = Vector((*MIDDLE, FOOT + PLINTH * SIZE))
    part.v = [base + (along * p.x + ahead * p.y + Vector((0, 0, p.z))) * SIZE for p in part.v]
    part.build(name, paint)


body, tie = Part(), Part()
for side in (-1, 1):

    def square(half, z, x=side * 1.457):
        return [(x + a * half, b * half, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    # 礁石高低不平，石座往下多埋一截
    loft(body, [square(0.46, -PLINTH - 0.5), square(0.44, -PLINTH), square(0.36, 0)])
    trunk(body, [(side * 1.457, 0, 0, 0.163), (side * 1.394, 0, 3.17, 0.150)], 32)
fine = [i / 12 for i in range(-12, 13)]
soffit, waist = bowed(3.15, 3.18, 3), bowed(3.36, 3.41, 3)
shoulder, ridge = bowed(3.45, 3.55, 3), bowed(3.51, 3.61, 3)
beam(body, lambda t: [(2.54 * t, y, soffit(t)) for y in (-0.15, 0.15)] + [(2.59 * t, y, waist(t) + 0.01) for y in (0.16, -0.16)], fine)
beam(
    body,
    lambda t: [(2.73 * t, y, waist(t)) for y in (-0.20, 0.20)] + [(2.79 * t, 0.23, shoulder(t)), (2.80 * t, 0, ridge(t)), (2.79 * t, -0.23, shoulder(t))],
    fine,
)
beam(body, lambda t: [(0.12 * t, y, z) for y, z in ((-0.10, 2.76), (0.10, 2.76), (0.10, 3.16), (-0.10, 3.16))])
beam(tie, lambda t: [(2.437 * t, y, z) for y, z in ((-0.07, 2.585), (0.07, 2.585), (0.07, 2.765), (-0.07, 2.765))])
stand(body, "04 · 鸟居", granite)
stand(tie, "05 · 贯", stained)
top = FOOT + (PLINTH + ridge(1)) * SIZE
print(f"· 神矶鸟居：{len(triangles)} 个三角形，礁石最高 {points[:, 2].max():.1f} m，鸟居 {top:.2f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("oarai-torii", "大洗神矶鸟居", top)
