"""糸岛樱井二见浦：岩形由十三张照片的天际线推算，白色鸟居与注连绳的位置由照片联合求解。"""

import numpy as np
from landmark_blender import Part, export_model, material
from mathutils import Vector
from rock import Rock, blocks, largest_only, measured, paint, ragged, sample, simplify
from torii import beam, cord, loft, trunk

STEP = 0.18
# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.6
TRIANGLES = 56_000
# 各张照片的误差不一，取其中最小的一个便偏小；按照片中的差补回，米
NARROW_BY = 0.1

PALETTE = [
    ("灰黑的岩面", (0.066, 0.061, 0.055)),
    ("背阴的岩面", (0.040, 0.038, 0.036)),
    ("褐色的岩面", (0.074, 0.059, 0.044)),
    ("浅褐的岩面", (0.106, 0.085, 0.063)),
    ("岩顶的鸟粪", (0.205, 0.193, 0.170)),
    ("浪湿的基部", (0.032, 0.027, 0.022)),
]


def craggy(p):
    """节理多半陡立，把岩面切成竖长的棱块。"""
    bent = p + 0.4 * ragged(p, (4, 4, 6), 2, seed=1)[..., None] * np.array((1, 0.7, 0.4), "f4")
    big, seam = blocks(bent, (1.9, 1.9, 3.2), seed=3)
    small, slit = blocks(bent, (0.8, 0.8, 1.2), seed=9)
    cracked = 0.32 * np.clip(1 - seam / 0.14, 0, 1) + 0.16 * np.clip(1 - slit / 0.16, 0, 1)
    shape = 0.42 * big + 0.24 * small - cracked + 0.2 * ragged(p, (4, 4, 3), 2, seed=21) + NARROW_BY
    # 水下的部分看不见，留得光滑，三角形便省给水面以上
    return shape * np.clip((p[..., 2] + 0.9) / 0.5, 0, 1)


(x, y, height), _ = measured("sakurai-futamigaura")
east, north = np.meshgrid(x, y)
# 推算时的平滑削低了岩头，按联合求解的两处岩顶补回
for spot, lack, wide in (((10.2, 2.9), 0.05, 5), ((-7.3, -7.8), 0.3, 1.5)):
    height = height + np.where(height > 5, lack * np.exp(-((east - spot[0]) ** 2 + (north - spot[1]) ** 2) / wide), 0)
rock = Rock((x[0] + 1, y[0] + 1, DEEP), (x[-1] - 1, y[-1] - 1, height.max() + 1), STEP)
rock.raise_heights(x, y, np.where(height > 0, height, DEEP - 3))
rock.settle()
rock.roughen(craggy, 1.2)
points, triangles = rock.surface()
points, triangles, normals = simplify(points, largest_only(points, triangles), TRIANGLES)

middle = points[triangles].mean(1)
up = middle[:, 2]
upward = normals[triangles].mean(1)[:, 2]
patchy = ragged(middle, (1.3, 1.3, 1.0), 3, seed=23)
wide = ragged(middle, (7, 7, 5), 2, seed=31)
tone = 0.6 * patchy + 0.6 * wide + 0.35 * upward
# 褐色的岩石多在低处：四周的矮礁与女岩前的小丘；男岩的顶上落满海鸟
mound = np.hypot(middle[:, 0] + 6.5, middle[:, 1] + 15.5) < 5.5
brown = 1.5 * patchy + 0.9 * wide + 0.8 * mound > 0.45 * up - 0.75
white = (np.hypot(middle[:, 0] - 11.5, middle[:, 1] - 2.5) < 5) & (up > 9.2 + 1.5 * patchy) & (upward > 0.35) & (patchy > 0)
kinds = np.select([up < 0.35 + 0.35 * patchy, white, brown & (patchy > 0.28), brown, tone > 0.05], [5, 4, 3, 2, 0], 1)
paint(points, triangles, normals, kinds, PALETTE)

# 注连绳：女岩与男岩上的绳结，以及绳在两结之间下垂多少
WIFE, HUSBAND, SAG, THICK = np.array((-5.3, -6.1, 8.05)), np.array((7.6, -0.4, 8.75)), 1.55, 0.15
rope, tassel = Part(), Part()


def hang(t):
    return WIFE + (HUSBAND - WIFE) * t - np.array((0, 0, 4 * SAG * t * (1 - t)))


def rests(east, north):
    """该处岩面的海拔。"""
    return sample(x, y, height, np.array(east, float), np.array(north, float))


def neck(axis, level, count=36):
    """绕岩头一圈：各方位上由外向里，第一处高到 level 的岩面。"""
    out = np.arange(6, 0.3, -0.05)
    spots = []
    for bearing in np.linspace(0, 2 * np.pi, count):
        east, north = axis[0] + out * np.sin(bearing), axis[1] + out * np.cos(bearing)
        reach = out[(rests(east, north) >= level).argmax()] + 0.12
        spots.append((axis[0] + reach * np.sin(bearing), axis[1] + reach * np.cos(bearing), level))
    return spots


cord(rope, [hang(t) for t in np.linspace(-0.02, 1.02, 40)], THICK, 8)
cord(rope, neck((-7.4, -7.6), WIFE[2]), THICK, 8)
# 另一头沿男岩的坡面搭到岩顶
climb = np.linspace(HUSBAND[:2], (10.9, 1.5), 14)
cord(rope, np.column_stack([climb, np.maximum(rests(*climb.T) + 0.12, HUSBAND[2])]), THICK, 8)
for t in (0.17, 0.32, 0.47, 0.62, 0.78):
    top = hang(t)
    trunk(tassel, [(*(top + (0, 0, down)), wide) for down, wide in ((-1.45, 0.30), (-1.05, 0.24), (-0.55, 0.10), (-0.1, 0.05))], 9)

# 鸟居：沿笠木向东、沿海向北的位置与朝向，各部分的标高与粗细，由四张近处的照片量得
SPOT, ALONG = np.array((51.6, -105.05)), np.array((0.8925, 0.4511))
HALF, SPREAD, SILL = 2.83, 2.45, 0.52
gate, base = Part(), Part()
for side in (-1, 1):
    trunk(gate, [(side * HALF, 0, SILL - 0.05, 0.405), (side * (HALF - 0.03), 0, 3.6, 0.375), (side * (HALF - 0.06), 0, 6.98, 0.345)], 28)
    trunk(base, [(side * HALF, 0, z, r) for z, r in ((DEEP, 1.2), (SILL - 0.12, 1.17), (SILL, 1.08))], 28)
    for face in (-1, 1):
        aside = side * HALF, face * SPREAD
        trunk(gate, [(*aside, z, r) for z, r in ((SILL - 0.05, 0.2), (3.38, 0.195), (3.47, 0.15), (3.53, 0.03))], 18)
        trunk(base, [(*aside, z, r) for z, r in ((DEEP, 0.64), (SILL - 0.08, 0.62), (SILL, 0.57))], 22)
    # 主柱与前后两根小柱之间的两道横木
    for low, high in ((2.38, 2.92), (0.92, 1.38)):
        loft(gate, [[(side * HALF + a * 0.13, y, z) for a, z in ((-1, low), (1, low), (1, high), (-1, high))] for y in (-SPREAD, SPREAD)])
beam(gate, lambda t: [((HALF - 0.05) * t, y, z) for y, z in ((-0.17, 5.46), (0.17, 5.46), (0.17, 6.04), (-0.17, 6.04))])
sides = 28
rings = [[(end, 0.4 * np.cos(a), 7.28 + 0.4 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, sides, endpoint=False)] for end in (-4.76, 4.76)]
loft(gate, rings, True)
for part in (gate, base):
    part.v = [Vector((*(SPOT + ALONG * p.x + np.array((-ALONG[1], ALONG[0])) * p.y), p.z)) for p in part.v]

rope.build("07 · 注连绳", material("注连绳", (0.300, 0.225, 0.130)))
tassel.build("08 · 绳上的垂穗", material("垂穗", (0.640, 0.630, 0.590)))
gate.build("09 · 鸟居", material("鸟居的白漆", (0.700, 0.695, 0.680)))
base.build("10 · 鸟居的石座", material("鸟居的石座", (0.120, 0.100, 0.078)))
print(f"· 樱井二见浦：岩石 {len(triangles)} 个三角形，最高 {points[:, 2].max():.2f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("sakurai-futamigaura", "樱井二见浦", points[:, 2].max())
