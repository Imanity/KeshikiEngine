"""纳盖特群礁：有实测的取自航空激光点云；最外侧几块在点云以外，轮廓取自航空影像，顶高取自照片，坡面照有实测的几块推定。"""

import numpy as np
from landmark_blender import Part, export_model, material
from lighthouse import prism
from mathutils import Vector
from rock import Rock, arch, bedded, blur, inside, largest_only, measured, paint, ragged, sample, simplify

STEP = 0.8
# 潮差约 2 m，底面沉到低潮以下
DEEP = -1.6
TRIANGLES = 57_000

# 点云以外的礁石：(轮廓, 脊线 [东, 北, 海拔])。各礁西南侧直立、东北侧为缓坡，脊线因而贴着西南边
OUTER = [
    # 长礁伸出点云的东端
    (
        [(250, -3), (264, -11), (272, -15), (282, -19), (293, -19), (290, -13), (284, -9), (284, -4), (279, 0), (276, 6), (266, 11), (250, 16)],
        [(254, 0, 6), (264, -3, 6), (276, -9, 4.5), (284, -14, 1.5)],
    ),
    # 南
    (
        [(-20, -83), (-20, -90), (-14, -98), (-6, -105), (0, -109), (8, -116), (18, -122), (30, -128), (40, -133), (47, -137), (52, -130)]
        + [(58, -125), (60, -114), (55, -106), (44, -97), (34, -88), (22, -83), (8, -75), (3, -76), (-8, -80), (-16, -80)],
        [(-14, -88, 9), (-2, -93, 15), (10, -99, 19), (22, -105, 22.8), (29, -109, 23.6), (38, -113, 20), (50, -118, 11)],
    ),
    # 东南最长的一道
    (
        [(168, -80), (169, -88), (177, -95), (179, -103), (186, -111), (198, -117), (212, -125), (226, -133), (238, -139), (250, -144)]
        + [(257, -142), (260, -136), (256, -128), (258, -123), (248, -118), (238, -112), (224, -106), (212, -100), (207, -94), (203, -87)]
        + [(193, -80), (178, -75), (171, -75)],
        [(176, -84, 11), (188, -98, 18), (203, -107, 24), (217, -115, 26.4), (228, -121, 24), (240, -128, 18), (251, -135, 10)],
    ),
    # 最远的两块
    (
        [(186, -166), (184, -176), (186, -184), (194, -186), (200, -187), (201, -196), (209, -206), (220, -212), (232, -218), (243, -221)]
        + [(249, -217), (251, -212), (254, -204), (250, -197), (249, -190), (244, -184), (232, -181), (219, -178), (205, -177), (199, -175)]
        + [(196, -168), (191, -164)],
        [(190, -173, 5), (200, -182, 7), (211, -197, 12), (223, -202, 17), (235, -206, 21.6), (243, -208, 16), (249, -208, 8)],
    ),
    (
        [(273, -226), (276, -232), (286, -239), (297, -241), (301, -234), (308, -235), (311, -227), (309, -219), (301, -213), (292, -210), (282, -210), (277, -216)],
        [(279, -221, 9), (288, -224, 15), (296, -226, 18.8), (304, -228, 11)],
    ),
    # 主礁以南的两块小礁
    ([(-26, -117), (-27, -123), (-22, -130), (-17, -129), (-14, -121), (-19, -118), (-23, -115)], [(-22, -121, 4.4), (-20, -125, 3.8)]),
    (
        [(-34, -141), (-30, -147), (-20, -152), (-18, -149), (-20, -141), (-18, -136), (-20, -131), (-28, -130), (-32, -134)],
        [(-28, -135, 3.6), (-27, -141, 4.6), (-23, -147, 3.8)],
    ),
]
# 坡面由水边升到脊线，先陡后缓
SWELL = 0.75

# 分块建模，各块之间为水面或地形：西、东、南、北
REEF = (-356, -138, 72, 238)
SUMMIT = (-410, -314, 244, 340)
ASHORE = (REEF, SUMMIT)
MAIN = (-236, -144, -56, 62)
BLOCKS = [REEF, SUMMIT, MAIN, (-102, 88, -8, 98), (94, 298, -54, 92), (-40, 66, -156, -70), (162, 266, -150, -70), (178, 318, -246, -160)]
# 岬角伸来的礁脊由地形接到模型：靠近西、北两边时沉入地下，坐标为 (边线, 过渡的宽度)
WEST_EDGE, NORTH_EDGE, SINK = -322, 236, 9

# 灯塔所在的山头：地形十几米一格，分不清这么陡的一座小丘，因而由塔轴起这么远以内也由模型画出，边缘沉入地形
TOWER = np.array([-361.95, 292.38])
HILL, HILL_FADE = 46, 9
# 灯塔的台地，由灯塔的模型画出；相对塔轴
TERRACE = np.array([(-8.5, 9.05), (-11.55, 3.4), (-10.9, 2.55), (-8.5, 0.7), (-4.2, -1.85), (-1.0, -3.6), (1.3, -3.6), (3.0, -1.7), (4.5, 3.35), (2.0, 3.9), (-5.5, 7.3)])
TERRACE_M = 73.6
# 观景平台分两层：(轮廓, 地板的海拔)，取自点云；相对塔轴。栏杆不做：站在台上看群礁，它会横在画面中央
DECKS = [
    ([(2.6, -9.0), (4.1, -9.9), (4.8, -9.6), (7.0, -8.3), (8.0, -6.5), (8.3, -5.0), (7.2, -2.6), (6.4, -2.5), (3.8, -6.3)], 72.33),
    ([(8.1, -2.4), (8.9, -2.9), (10.6, -3.2), (11.6, -2.9), (13.3, 0.8), (12.9, 1.8), (11.2, 2.8), (8.1, -1.3)], 70.9),
]
# 通到平台的小路，取自点云的回波强度；相对塔轴
PATH = np.array([(-39.5, 19.5), (-35, 17.5), (-30, 15.8), (-25, 14), (-20, 12.7), (-15, 12), (-10, 11.3), (-5, 10.3), (0, 8.8), (4, 7.5), (7.5, 5), (9.5, 3)])
PATH_WIDTH = 2
# 影像在塔顶向西北偏出这么多，越低偏得越少
LEAN = np.array([-1.7, 3.7]) / 75

# 岩层近乎直立，走向西北西—东南东；取自影像中的层理
STRATA = (0.48, 0.87, 0.10)

ROCK = [
    ("泛白的岩面", (0.32, 0.29, 0.235)),
    ("浅褐岩面", (0.25, 0.215, 0.165)),
    ("灰褐岩面", (0.185, 0.157, 0.12)),
    ("暗色岩面", (0.105, 0.090, 0.070)),
    ("海藻与浪湿的基部", (0.042, 0.034, 0.022)),
    ("草", (0.076, 0.090, 0.030)),
    ("灌丛", (0.050, 0.063, 0.024)),
    ("裸土与枯草", (0.250, 0.185, 0.105)),
    ("长着薄草的岩面", (0.190, 0.176, 0.112)),
    ("枯褐的矮丛", (0.086, 0.074, 0.041)),
    ("灰白岩面", (0.245, 0.243, 0.228)),
    ("岩壁的阴缝", (0.105, 0.108, 0.092)),
]


def ridged(x, y, outline, ridge):
    """由轮廓与脊线推出的高程；轮廓以外为海底。"""
    ridge = np.array(ridge, "f4")
    nearest, crest = np.full(x.shape, np.inf, "f4"), np.zeros(x.shape, "f4")
    for (x0, y0, z0), (x1, y1, z1) in zip(ridge, ridge[1:]):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        away = np.hypot(x - x0 - t * dx, y - y0 - t * dy)
        crest = np.where(away < nearest, z0 + t * (z1 - z0), crest)
        nearest = np.minimum(nearest, away)
    depth = inside(np.array(outline, "f4"), x, y)
    rise = np.clip(depth, 0, None) / (np.clip(depth, 0, None) + nearest + 1e-3)
    return np.where(depth > 0, DEEP + (crest - DEEP) * rise**SWELL, DEEP - 2)


def texture(points):
    strata = bedded(points, STRATA, 2.3, 15, 3, seed=3)
    knobs = ragged(points, (7, 7, 8), 3, seed=11)
    # 主礁是一整块圆浑的砾岩，几乎看不出层理
    smooth = np.where((points[..., 0] < -144) & (points[..., 0] > -236) & (points[..., 1] < 62), 0.45, 1)
    # 台地与平台底下的一圈不起伏，免得戳穿地板
    from_tower = np.hypot(points[..., 0] - TOWER[0], points[..., 1] - TOWER[1])
    calm = np.where(from_tower < 18, 0.25, 1)
    return calm * smooth * (0.9 * strata + 0.7 * knobs) - 0.2


def bushes(points):
    from_tower = np.hypot(points[..., 0] - TOWER[0], points[..., 1] - TOWER[1])
    return np.clip(from_tower / 18 - 0.7, 0, 1) * 0.8 * ragged(points, (3.6, 3.6, 3.6), 2, seed=41)


(sx, sy, survey), (cx, cy, color) = measured("nugget-point-rocks")
green = blur(color[..., 1] - (color[..., 0] + color[..., 2]) / 2, 1)
bright = blur(color.sum(-1) / 3, 1)
warm = blur(color[..., 0] - color[..., 1], 1)

east, north = np.meshgrid(sx - TOWER[0], sy - TOWER[1])
from_tower = np.hypot(east, north)
hill = np.where(from_tower < HILL, survey - 5 * np.clip((from_tower - HILL + HILL_FADE) / HILL_FADE, 0, 1), 0)


def along_path(x, y, step=0.5):
    """离小路中线多远，以及最近一处的编号；小路按 step 米分段。"""
    steps = np.linalg.norm(np.diff(PATH, axis=0), axis=1)
    reach = np.concatenate([[0], np.cumsum(steps)])
    line = np.column_stack([np.interp(np.arange(0, reach[-1], step), reach, PATH[:, k]) for k in range(2)])
    away = np.hypot(x[..., None] - line[:, 0], y[..., None] - line[:, 1])
    return line, away.min(-1), away.argmin(-1)


# 小路横着是平的，高低取中线上的；取前后 2 m 以内的最低处，免得量到路边的栏杆与灌丛
line, away, nearest = along_path(east, north)
level = sample(sx - TOWER[0], sy - TOWER[1], hill, line[:, 0], line[:, 1])
level = np.min([np.pad(level, 4, "edge")[k : k + len(level)] for k in range(9)], 0)
level = np.convolve(np.pad(level, 6, "edge"), np.full(13, 1 / 13), "valid")
hill = np.where(away < 1.6, level[nearest], hill)
hill = np.where(inside(TERRACE, east, north) > -1, np.minimum(hill, TERRACE_M), hill)
for deck, floor in DECKS:
    depth = inside(np.array(deck), east, north)
    # 点云在这里量到的是平台与栏杆。地板须与山头相连，人才站得上去；体素平均会把凸起削低约 1 m，预先补上
    hill = np.where(depth > -0.3, floor + 0.6, np.where(depth > -1, np.minimum(hill, floor - 1.5), hill))

# 岬角北面的地形归引擎；西南的平顶礁与礁脊之间隔着水面，不沉
fade = np.clip(np.minimum(sx[None] - WEST_EDGE, NORTH_EDGE - sy[:, None]) / SINK, 0, 1)
spur = sy[:, None] > 158
survey = np.where(spur & (fade < 1), np.where(fade > 0, survey - 4 * (1 - fade), 0), survey)
survey, hill = (np.where(level <= 0, DEEP - 2, level) for level in (survey, hill))

pieces = []
for west, east, south, north in BLOCKS:
    x, y = np.arange(west, east + 0.5), np.arange(south, north + 0.5)
    ground = np.full((len(y), len(x)), DEEP - 2, "f4")
    column, row = (np.searchsorted(axis, grid) for axis, grid in ((sx, x), (sy, y)))
    held = np.ix_((row < len(sy)) & (y >= sy[0]), (column < len(sx)) & (x >= sx[0]))
    within = np.ix_(row[(row < len(sy)) & (y >= sy[0])], column[(column < len(sx)) & (x >= sx[0])])
    if held[0].size and held[1].size:
        ground[held] = (hill if (west, east, south, north) == SUMMIT else survey)[within]
    for outline, ridge in OUTER:
        ground = np.maximum(ground, ridged(*np.meshgrid(x, y), outline, ridge))
    rock = Rock((west, south, DEEP), (east, north, ground.max() + 2.5), STEP)
    rock.raise_heights(x, y, ground)
    if (west, east, south, north) == MAIN:
        # 主礁北面的海蚀洞，洞口的高与宽由照片量得，深度为估计
        rock.carve(arch((-193, 49), (-180, 27), (9.5, 4), (10.5, 6)))
    # 崖壁近乎直立，起伏须加在真正的距离上，否则崖顶会鼓出来
    rock.settle(3)
    rock.roughen(texture, 2.8)
    if (west, east, south, north) in ASHORE:
        rock.roughen(bushes, 2.8)
    points, triangles = rock.surface()
    triangles = largest_only(points, triangles, 60)
    # 底面看不见，不占三角形
    a, b, c = (points[triangles[:, k]] for k in range(3))
    faces = np.cross(b - a, c - a)
    floor = (faces[:, 2] < -0.7 * np.linalg.norm(faces, axis=1)) & (a[:, 2] < DEEP + 1)
    triangles = triangles[~floor]
    if (west, east, south, north) == SUMMIT:
        # 山头四周的立面埋在地形以下
        middle = points[triangles].mean(1)
        triangles = triangles[np.hypot(middle[:, 0] - TOWER[0], middle[:, 1] - TOWER[1]) < HILL - 1.5]
    pieces.append((points, triangles))
total = sum(len(triangles) for _, triangles in pieces)

done = []
for (points, triangles), block in zip(pieces, BLOCKS):
    points, triangles, normals = simplify(points, triangles, TRIANGLES * len(triangles) / total)
    points[points[:, 2] < DEEP + 0.4, 2] = DEEP
    middle, upward = points[triangles].mean(1), normals[triangles].mean(1)[:, 2]
    east, north, up = middle.T
    clumps, patchy = ragged(middle, (4, 4, 4), 2, seed=33), ragged(middle, (6, 6, 6), 3, seed=21)
    # 与 texture 中的起伏同一层理：凹进去的几层颜色深
    strata = bedded(middle, STRATA, 2.3, 15, 3, seed=3)
    leaning = np.outer(up, LEAN) if block == SUMMIT else np.zeros((len(up), 2))
    tint, light, ochre = (sample(cx, cy, layer, east + leaning[:, 0], north + leaning[:, 1]) for layer in (green, bright, warm))
    seen = (east < 262) & (north > -60)
    wet = up < 1.3 + 0.9 * patchy
    if block in ASHORE:
        # 影像由正上方拍摄，只有朝上的面认得出草木；山头西南的岩壁在影像中背阴
        flat = (upward > 0.35) & (up > 4)
        bare = flat & (ochre > 0.018) & (light > 0.42) & (tint < 0.03) & (up > 8)
        growing = flat & ~bare & (tint > 0.012)
        kinds = np.select([wet, bare, growing & (light < 0.38 + 0.16 * clumps), growing], [4, 7, 6, 5], -1)
    else:
        high = seen & (upward > 0.4) & (up > 9)
        kinds = np.select([wet, high & (tint > 0.075 + 0.03 * patchy), high & (tint > 0.05 + 0.03 * patchy)], [4, 5, 8], -1)
    tone = 0.9 * strata + 0.35 * patchy + 0.1 * upward + 0.012 * np.minimum(up, 30)
    kinds = np.where(kinds >= 0, kinds, np.select([tone > 0.62, tone > 0.02, tone > -0.38], [0, 1, 2], 3))
    if block == SUMMIT:
        # 塔下朝西南的一面是灰白的裸岩，缝里长着草木；在影像中背阴，按照片画
        facing = normals[triangles].mean(1) @ (-0.75, -0.66, 0)
        cliff = (facing > 0.5 + 0.12 * patchy) & (up > 38 + 14 * patchy)
        outcrop = ~cliff & (light > 0.60 + 0.1 * clumps) & (ochre < 0.06)
        crack = ragged(middle, (2.6, 2.6, 3.6), 2, seed=47) + 0.4 * strata
        scrub = np.select([tint > 0.035 + 0.03 * clumps, clumps > 0.12], [5, 6], 9)
        kinds = np.select([cliff & (crack > 0.46), cliff & (crack > 0.12), cliff, outcrop], [6, 11, 10, 0], scrub)
    done.append((points, triangles, normals, kinds, block in ASHORE))
for ashore in (False, True):
    # 合起来只上一次色，同一种材质才不会分成几份
    parts = [part for part in done if part[4] == ashore]
    offsets = np.cumsum([0] + [len(part[0]) for part in parts])
    points, normals, kinds = (np.concatenate([part[k] for part in parts]) for k in (0, 2, 3))
    triangles = np.concatenate([part[1] + offset for part, offset in zip(parts, offsets)])
    paint(points, triangles, normals, kinds, [("岸上 · " + name if ashore else name, rgb) for name, rgb in ROCK])

timber, gravel = material("岸上 · 木平台", (0.21, 0.185, 0.15)), material("岸上 · 小路", (0.30, 0.26, 0.20))
walk, floors = Part(), Part()
turn = np.gradient(line, axis=0)
side = np.column_stack([-turn[:, 1], turn[:, 0]]) / np.linalg.norm(turn, axis=1)[:, None] * PATH_WIDTH / 2
for k in range(0, len(line), 3):
    for edge in (line[k] + side[k], line[k] - side[k]):
        walk.v.extend((TOWER[0] + edge[0], TOWER[1] + edge[1], level[k] + rise) for rise in (0.12, -0.5))
for k in range(0, len(walk.v) - 4, 4):
    # 路面与两侧
    walk.face(k, k + 2, k + 6, k + 4)
    walk.face(k + 1, k, k + 4, k + 5)
    walk.face(k + 2, k + 3, k + 7, k + 6)
for deck, floor in DECKS:
    prism(floors, [Vector((TOWER[0] + e, TOWER[1] + n, 0)) for e, n in deck], floor - 1.1, floor)
walk.build("小路", gravel)
floors.build("木平台", timber)
top = float(max(points[np.unique(triangles), 2].max() for points, triangles, *_ in done))
print(f"· 纳盖特群礁：{sum(len(part[1]) for part in done)} 个三角形，各块最高 {[round(float(part[0][:, 2].max()), 1) for part in done]}，总高 {top:.2f}；小路 {level[0]:.1f}–{level[-1]:.1f} m")
export_model("nugget-point-rocks", "纳盖特群礁", top)
