"""卡斯尔角的礁脊：由 1 m 的地表高程体素化，按航空影像上色；塔脚的平台、栏杆、小路与木栈道也在这里。原点为灯塔的塔轴。"""

from math import cos, pi, sin

import numpy as np
from landmark_blender import Part, export_model, material, point
from lighthouse import prism
from mathutils import Vector
from rock import Rock, bedded, blur, inside, largest_only, measured, paint, ragged, refine, sample, simplify

DEEP = -1.6

# 礁脊由塔往西南西延伸 1.1 km，体素沿它的走向排列：along 沿脊，across 朝潟湖
TURN = np.radians(218)
FRAME = np.array([(np.sin(TURN), np.cos(TURN)), (np.cos(TURN), -np.sin(TURN))])
ACROSS = (-150, 105)
# 沿脊分段：(首, 末, 体素的边长, 三角形)。近塔的一段常在眼前，分得最细；最后一段立在海里，其余连着沙滩
PIECES = [(-175, 175, 0.6, 20_000), (175, 545, 0.8, 7_000), (545, 1125, 0.8, 4_000)]
LAPPED = 1.5
SEAWARD = 545

# 礁脊与沙滩的分界，落在平坦的沙地上；以西归地形。shore.py 的 --under 用的是同一条
BEACH = [(-128, -92), (-154, -132), (-176, -177), (-188, -215), (-212, -235), (-228, -262), (-228, -300), (-216, -335), (-212, -355)]
BEACH += [(-230, -398), (-256, -436), (-270, -465), (-300, -512)]
INLAND = np.array([*BEACH, (-420, -512), (-420, -92)])

GROUND = 31.45
# 影像比高程向西南偏出这么多，米
SHIFT = (0.6, 0.4)
# 塔脚的混凝土地面，逆时针
APRON = [(10.4, 1.9), (6.4, 6.0), (3.6, 8.4), (1.1, 10.0), (-3.4, 10.6), (-5.9, 5.0), (-8.4, -2.6), (-13.0, -11.0), (-10.6, -14.6), (-3.9, -10.9), (3.1, -5.9), (7.1, -1.6)]
# 平台与小路靠海一侧的木栏杆，由平台东角到沙滩上方
FENCE = [(10.4, 1.9), (7.1, -1.6), (3.1, -5.9), (-3.9, -10.9), (-9.4, -15.1), (-11.1, -17.6), (-17.4, -30.6), (-24.9, -41.6), (-39.9, -57.1), (-54.9, -73.1), (-69.9, -87.6)]
FENCE += [(-84.4, -101.6)]
PATH_WIDTH = 2.6
# 塔西灰白的泥岩滑坡面；别处同样颜色的是晒白的石灰岩
SLUMP = np.array([(-8, 2), (-12, 26), (-46, 22), (-66, 4), (-52, -14), (-32, -20), (-44, -56), (-26, -40), (-14, -16)])
# 平台北缘的矮桩
BOLLARDS = [(9.6, 3.4), (6.4, 6.4), (3.6, 8.8), (1.1, 10.4), (-1.6, 11.0)]
# 通到北面山头的木栈道
BOARDS = [(-3.9, 10.4), (-3.4, 13.9), (-1.9, 17.4), (0.6, 20.9), (2.1, 24.9), (7.1, 33.4), (7.6, 38.4), (12.6, 40.4), (14.1, 43.4), (12.6, 46.4), (13.6, 49.9), (15.6, 51.4), (15.1, 57.4), (17.6, 62.4)]

# 塔北的坡上是一丛丛的麻兰，剑形的叶子一米多长；取景多在这里，因而逐丛画出：(丛数, 离塔多远以内, 每丛的叶数)
FLAX = (330, 70, 7)

# 岩层沿脊走，向潟湖一侧倾；坐标为 (沿脊, 横向, 上)
STRATA = (0, 0.37, 0.93)

ROCK = [
    ("灰白的泥岩", (0.276, 0.262, 0.220)),
    ("浅米色岩面", (0.240, 0.200, 0.139)),
    ("米褐岩面", (0.192, 0.154, 0.101)),
    ("灰褐岩面", (0.134, 0.110, 0.074)),
    ("暗色岩缝", (0.076, 0.062, 0.043)),
    ("赭黄的崖面", (0.237, 0.164, 0.086)),
    ("海藻与浪湿的基部", (0.050, 0.043, 0.030)),
    ("灌丛", (0.066, 0.080, 0.030)),
    ("枯草", (0.150, 0.132, 0.068)),
    ("台面上的浅洼", (0.228, 0.194, 0.111)),
]


def spread(path, step):
    """沿折线每隔约 step 米取一点。"""
    path = np.array(path, float)
    reach = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    along = np.linspace(0, reach[-1], round(reach[-1] / step) + 1)
    return np.column_stack([np.interp(along, reach, path[:, k]) for k in range(2)])


def beside(line, offset):
    """折线向前进方向的右侧平移。"""
    ahead = np.gradient(line, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    return line + offset * np.column_stack([ahead[:, 1], -ahead[:, 0]])


def smooth(level, reach):
    """沿线取最低处再平均，免得量到路边的栏杆与灌丛。"""
    size = 2 * reach + 1
    level = np.min([np.pad(level, reach, "edge")[k : k + len(level)] for k in range(size)], 0)
    return np.convolve(np.pad(level, reach, "edge"), np.full(size, 1 / size), "valid")


(sx, sy, survey), (cx, cy, color) = measured("castlepoint-reef")
path = beside(spread(FENCE[3:], 1), PATH_WIDTH / 2 + 0.3)
boards = spread(BOARDS, 1)
path_level = smooth(sample(sx, sy, survey, *path.T), 3)
boards_level = smooth(sample(sx, sy, survey, *boards.T), 2)


def ground_at(east, north):
    """各处的海拔；高程在塔、平台与小路上量到的是地面以上的东西，换成地面。"""
    level = sample(sx, sy, survey, east, north)
    level = np.where((inside(np.array(APRON), east, north) > -0.8) | (np.hypot(east, north) < 6), GROUND - 0.12, level)
    for line, height, width in ((path, path_level, PATH_WIDTH), (boards, boards_level, 1.4)):
        away = np.full(east.shape, np.inf)
        under = np.zeros(east.shape)
        for (x, y), z in zip(line, height):
            gap = np.hypot(east - x, north - y)
            under = np.where(gap < away, z, under)
            away = np.minimum(away, gap)
        level = np.where(away < width / 2 + 0.8, under - 0.06, level)
    beach = inside(INLAND, east, north)
    # 分界以内几米沉到沙面以下，与地形相接
    level = np.where((beach > -9) & (level < 3), level - 0.8 * np.clip(1 + beach / 9, 0, 1), level)
    return np.where((level < 0.5) | (beach > 0), DEEP - 2, level)


def calm(points):
    """平台与小路四周不加起伏，免得岩石戳穿路面。"""
    east, north = np.moveaxis(points[..., :2] @ FRAME, -1, 0)
    away = np.hypot(east, north) - 11
    for line in (path, boards):
        for x, y in line[::3]:
            away = np.minimum(away, np.hypot(east - x, north - y) - 1.4)
    return np.clip(away / 3, 0, 1)


def layers(points):
    """岩层软硬相间，风化后硬层突出成檐，边缘分明。"""
    return np.tanh(4 * bedded(points, STRATA, 4.4, 30, 3, seed=3))


def looks(points):
    """影像中的颜色：明暗、偏暖的程度、偏绿的程度，0–1。"""
    spot = points[..., :2] @ FRAME
    red, green, blue = np.moveaxis(sample(cx, cy, color, spot[..., 0] - SHIFT[0], spot[..., 1] - SHIFT[1]), -1, 0)
    return (red + green + blue) / 3, red - blue, green - (red + blue) / 2


def texture(points):
    bright, warm, leafy = looks(points)
    grown = np.clip((0.66 - bright) / 0.1, 0, 1) * np.clip((leafy - 0.012) / 0.012, 0, 1)
    # 灰白的泥岩滑坡面平顺，只有雨水冲出的细沟
    slumped = np.clip((0.085 - warm) / 0.02, 0, 1) * np.clip((bright - 0.72) / 0.06, 0, 1) * (inside(SLUMP, *np.moveaxis(points[..., :2] @ FRAME, -1, 0)) > 0)
    rock = 1.1 * layers(points) + 1.3 * ragged(points, (7, 7, 5), 3, seed=11)
    bushes = 1.1 * ragged(points, (3.6, 3.6, 3.6), 2, seed=41)
    bare = rock * (1 - 0.7 * slumped)
    return calm(points) * (bare + grown * (bushes - bare))


done = []
for first, last, step, count in PIECES:
    x, y = np.arange(first - LAPPED, last + LAPPED, step), np.arange(*ACROSS, step)
    along, across = np.meshgrid(x, y)
    east, north = np.moveaxis(np.stack([along, across], -1) @ FRAME, -1, 0)
    ground = ground_at(east, north).astype("f4")
    used = np.flatnonzero((ground > DEEP).any(1))
    rows = slice(max(0, used[0] - 4), used[-1] + 5)
    y, ground = y[rows], ground[rows]
    rock = Rock((x[0], y[0], DEEP), (x[-1], y[-1], ground.max() + 3.5), step)
    rock.raise_heights(x, y, ground)
    rock.settle(3)
    rock.roughen(texture, 2.8)
    points, triangles = rock.surface()
    triangles = largest_only(points, triangles, 60)
    a, b, c = (points[triangles[:, k]] for k in range(3))
    faces = np.cross(b - a, c - a)
    middle = (a + b + c) / 3
    hidden = (faces[:, 2] < -0.7 * np.linalg.norm(faces, axis=1)) & (a[:, 2] < DEEP + 1)
    # 各段的端面与伸进沙滩以下的立面看不见，不占三角形
    hidden |= (middle[:, 0] < x[0] + step) & (first > PIECES[0][0]) | (middle[:, 0] > x[-1] - 2 * step) & (last < PIECES[-1][1])
    hidden |= inside(INLAND, *(middle[:, :2] @ FRAME).T) > -1
    points, triangles, normals = simplify(points, triangles[~hidden], count)
    points[points[:, 2] < DEEP + 0.4, 2] = DEEP
    points, triangles, normals = refine(points, triangles, normals, lambda p: np.clip(0.08 * np.hypot(p[:, 0], p[:, 1]), 2.8, 20))

    middle, facing = points[triangles].mean(1), normals[triangles].mean(1)
    strata = layers(middle)
    patchy, clumps = ragged(middle, (6, 6, 6), 3, seed=21), ragged(middle, (3, 3, 3), 2, seed=33)
    bright, warm, leafy = looks(middle)
    up, flat = middle[:, 2], facing[:, 2]
    # 影像中背阴处发蓝；近乎直立的面在影像里只占一两格。两者都按岩层上色
    seen = (warm > -0.02) & (bright > 0.30) & (flat > 0.35)
    tone = 0.45 * strata + 0.9 * patchy
    ochre = ragged(middle, (30, 30, 14), 2, seed=57) > -0.12
    cliff = np.select([tone < -0.6, tone < -0.28, ochre], [4, 3, 5], 2)
    shade, growing = bright + 0.03 * clumps, leafy > 0.022
    # 先认草木与灰白的滑坡面；其余陡处按岩层，缓处按影像的明暗与冷暖
    kinds = np.select(
        [growing & (shade < 0.50), growing & (shade < 0.62), (warm < 0.08) & (shade > 0.70) & (inside(SLUMP, *(middle[:, :2] @ FRAME).T) > 0), flat < 0.72]
        + [(warm > 0.15) & (shade > 0.70), shade > 0.76, shade > 0.66, shade > 0.54],
        [7, 8, 0, cliff, 9, 1, 2, 3],
        4,
    )
    # 背阴的缓坡上多是灌丛
    kinds = np.where(seen, kinds, np.where((flat > 0.62) & (up > 9), 7, cliff))
    kinds = np.where(up < 1.5 + 0.8 * patchy, 6, kinds)
    turned = np.column_stack([points[:, :2] @ FRAME, points[:, 2]]), np.column_stack([normals[:, :2] @ FRAME, normals[:, 2]])
    # FRAME 是镜像，三角形要反过来绕
    done.append((turned[0], triangles[:, ::-1], turned[1], kinds, first < SEAWARD))

for ashore in (True, False):
    parts = [part for part in done if part[4] == ashore]
    offsets = np.cumsum([0] + [len(part[0]) for part in parts])
    points, normals, kinds = (np.concatenate([part[k] for part in parts]) for k in (0, 2, 3))
    triangles = np.concatenate([part[1] + offset for part, offset in zip(parts, offsets)])
    paint(points, triangles, normals, kinds, [("岸上 · " + name if ashore else name, rgb) for name, rgb in ROCK], np.where(np.isin(kinds, (7, 8)), 0.6, 0.93))


def ribbon(part, line, level, width, rise):
    """沿折线铺的一条路：路面与两侧。"""
    k = len(part.v)
    for edge in (beside(line, -width / 2), beside(line, width / 2)):
        for low in (rise, rise - 0.6):
            part.v.extend(Vector((x, y, z + low)) for (x, y), z in zip(edge, level))
    n = len(line)
    for i in range(k, k + n - 1):
        part.face(i, i + 2 * n, i + 2 * n + 1, i + 1)
        part.face(i + n, i, i + 1, i + n + 1)
        part.face(i + 2 * n, i + 3 * n, i + 3 * n + 1, i + 2 * n + 1)


def tuft(part, foot, dice):
    """一丛麻兰：叶子由根部向四面斜伸，叶尖下垂。每片是扁的三棱锥，从哪一面看都在。"""
    turn = dice.uniform(0, 2 * pi)
    for blade in range(FLAX[2]):
        around = turn + 2 * pi * (blade + dice.uniform(-0.3, 0.3)) / FLAX[2]
        out, side = point(1, around, 0), point(1, around + pi / 2, 0)
        length, lean = dice.uniform(1.0, 1.7), dice.uniform(0.35, 1.05)
        root = foot + 0.12 * out
        tip = root + length * (sin(lean) * out + Vector((0, 0, cos(lean))))
        k = len(part.v)
        part.v.extend([root - 0.09 * side, root + 0.09 * side, root + 0.05 * out + Vector((0, 0, -0.05)), tip])
        part.face(k, k + 1, k + 3)
        part.face(k + 1, k + 2, k + 3)
        part.face(k + 2, k, k + 3)


paving, planks, timber, flax = Part(), Part(), Part(), Part()
dice = np.random.default_rng(7)
spots = dice.uniform(-FLAX[1], FLAX[1], (40_000, 2))
bright, warm, leafy = looks(np.column_stack([spots @ FRAME.T, np.zeros(len(spots))]))
level = ground_at(*spots.T)
clear = np.min([np.hypot(spots[:, 0] - x, spots[:, 1] - y) for line in (path, boards) for x, y in line], 0)
grown = (leafy > 0.024) & (bright < 0.60) & (warm > -0.02) & (clear > 1.6) & (inside(np.array(APRON), *spots.T) < -1.2) & (level > 27) & (spots[:, 1] > -5)
grown &= np.hypot(*spots.T) < FLAX[1]
planted = np.empty((0, 2))
for spot, z in zip(spots[grown], level[grown]):
    if len(planted) == FLAX[0]:
        break
    if not len(planted) or np.hypot(*(planted - spot).T).min() > 1.25:
        planted = np.vstack([planted, spot])
        tuft(flax, Vector((*spot, z - 0.25)), dice)
prism(paving, [Vector((x, y, 0)) for x, y in APRON], GROUND - 0.7, GROUND)
ribbon(paving, path, path_level, PATH_WIDTH, 0.02)
ribbon(planks, boards, boards_level, 1.2, 0.12)
posts = spread(FENCE, 2.2)
footing = np.where(inside(np.array(APRON), *posts.T) > -0.5, GROUND, sample(path[:, 0][::-1], np.arange(2), np.tile(path_level[::-1], (2, 1)), posts[:, 0], 0))
for (x, y), z in zip(posts, footing):
    timber.block((x, y), (1, 0), 0.12, 0.12, z - 0.5, z + 1.1)
for start, end, low, high in zip(posts, posts[1:], footing, footing[1:]):
    for rise in (1.05, 0.55):
        timber.tube((*start, low + rise), (*end, high + rise), 0.055, 4, cap=False)
for x, y in spread(BOLLARDS, 1.3):
    timber.block((x, y), (1, 0), 0.16, 0.16, GROUND - 0.3, GROUND + 0.65)
paving.build("平台与小路", material("岸上 · 混凝土", (0.27, 0.262, 0.245)))
planks.build("木栈道", material("岸上 · 木板", (0.26, 0.225, 0.175)))
flax.build("麻兰", material("岸上 · 麻兰", (0.165, 0.172, 0.062)))
timber.build("栏杆", material("岸上 · 木栏杆", (0.235, 0.205, 0.165)))
top = float(max(*(points[np.unique(triangles), 2].max() for points, triangles, *_ in done), *(v.z for v in flax.v)))
print(f"· 礁脊：{sum(len(part[1]) for part in done)} 个三角形，麻兰 {len(planted)} 丛，各段最高 {[round(float(part[0][:, 2].max()), 1) for part in done]}，总高 {top:.2f}")
export_model("castlepoint-reef", "卡斯尔角的礁脊", top)
