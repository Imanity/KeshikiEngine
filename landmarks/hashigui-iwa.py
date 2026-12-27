"""桥杭岩：四十来根岩柱、露出的滩面与弁天岛。高程取自国土地理院，尖顶按照片中的天际线补高。"""

import numpy as np
from landmark_blender import export_model
from rock import Rock, blocks, blur, largest_only, measured, paint, ragged, sample, simplify

# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.4
# 高于此的算岩柱与大石，做得细；以下为滩面
FLAT = 1.6
PILLARS, SHORE, WOODS, STONES = 28_000, 5_000, 3_500, 420

MATERIALS = [
    ("向阳的岩面", (0.215, 0.180, 0.138)),
    ("风化的岩面", (0.140, 0.118, 0.092)),
    ("潮水浸黑的基部", (0.070, 0.061, 0.049)),
    ("滩面", (0.088, 0.078, 0.062)),
    ("树", (0.050, 0.072, 0.028)),
]


def spread(mask, cells):
    """向四周扩出若干格。"""
    for _ in range(cells):
        around = np.pad(mask, 1)
        mask = mask | around[:-2, 1:-1] | around[2:, 1:-1] | around[1:-1, :-2] | around[1:-1, 2:]
    return mask


(x, y, height), (coarse_x, coarse_y, color) = measured("hashigui-iwa")
east, north = np.meshgrid(x, y)
# 北端接岸处的公路与崖壁、西面的防波堤不属于岩柱；滩面靠岸的一侧留给地形
ashore = (north > 426) | ((north > 392) & (east < -84)) | ((height > 2) & (east < -108) & (north > 120))
breakwater = ((north < 130) & (east < -100)) | ((north < 330) & (east < -140))
kept = ~ashore & ~breakwater
bare = np.where(kept, height, DEEP - 1)
flat = kept & ~spread(ashore, 14) & (height > -0.3)

# 弁天岛的树：航空照片中偏绿之处。高程不含树冠，树高由照片中的轮廓估计：岛顶约 5 m，半腰约 11 m，岸边是矮丛
tint = sample(coarse_x, coarse_y, color, east, north)
island = (east > -95) & (east < 6) & (north > -14) & (north < 112)
green = (tint[..., 1] > tint[..., 0] * 1.03) & (tint[..., 1] > tint[..., 2] * 1.05)
# 先去掉零星的点，再把树丛之间几米宽的空隙补上
wooded = spread(~spread(~(island & green & (height > 1.2)), 1), 6)
wooded = ~spread(~wooded, 4) & island
canopy = np.where(wooded, height + np.interp(height, (1.2, 2.8, 5, 9, 13, 19, 23), (1.5, 4.5, 9, 11, 11, 5, 4.5)), DEEP - 1)


def jointed(p):
    """竖向的节理把岩脉切成一片片，柱身有深浅不一的裂缝。"""
    bent = p + 0.6 * np.stack([ragged(p, (4, 4, 6), 2, seed=50 + axis) for axis in range(3)], -1)
    big, seam = blocks(bent, (3.2, 3.2, 7), seed=5)
    small, slit = blocks(bent, (1.4, 1.4, 2.6), seed=11)
    cracked = 0.55 * np.clip(1 - seam / 0.14, 0, 1) + 0.25 * np.clip(1 - slit / 0.22, 0, 1)
    return 0.42 * big + 0.28 * small - cracked + 0.25 * ragged(p, (5, 5, 5), 2, seed=23) - 0.1


def leafy(p):
    """一簇簇的树冠。"""
    clump, seam = blocks(p, (4.5, 4.5, 4.5), seed=17)
    return 0.7 * clump + 0.9 * np.clip(seam, 0, 0.6) - 0.3 + 0.5 * ragged(p, (3, 3, 3), 2, seed=29)


def cuts(ground, span):
    """每隔约 span 米分一段，切在附近最低矮的一行，不从岩柱中间穿过。"""
    tallest = ground.max(1)
    rows = [0]
    while y[-1] - y[rows[-1]] > 1.5 * span:
        near = np.flatnonzero(np.abs(y - y[rows[-1]] - span) < span * 0.4)
        rows.append(near[tallest[near].argmin()])
    return [y[row] for row in rows] + [y[-1]]


def bodies(ground, step, amount, span, count, least, under=None):
    """自南向北分段化为网格，免得一次占用太多内存；三角形按各段的多少分配。埋在 under 以下的不要。"""
    pieces = []
    edges = cuts(ground, span)
    for south, end in zip(edges, edges[1:]):
        band = (y >= south - 2) & (y <= end + 2)
        there = np.flatnonzero((ground[band] > DEEP).any(0))
        if len(there) == 0:
            continue
        # 两段略有重叠，接缝处才不透光
        rock = Rock((x[there[0]] - 2, south - step, DEEP), (x[there[-1]] + 2, end + step, ground[band].max() + 1.5), step)
        rock.raise_heights(x, y, ground)
        if amount:
            rock.roughen(amount, 2.5)
        points, triangles = rock.surface()
        triangles = largest_only(points, triangles, least)
        # 底面与埋住的部分看不见，不占三角形
        middle = points[triangles].mean(1)
        floor = DEEP + 0.1 if under is None else np.maximum(sample(x, y, under, middle[:, 0], middle[:, 1]) - 0.7, DEEP + 0.1)
        triangles = triangles[middle[:, 2] > floor]
        if len(triangles):
            pieces.append((points, triangles))
    total = sum(len(triangles) for _, triangles in pieces)
    return [simplify(points, triangles, count * len(triangles) / total) for points, triangles in pieces]


def stones(count):
    """滩上的石块：位置与大小取自高程中比四周凸起的地方，形状为示意。"""
    flat_around = blur(np.minimum(bare, 3), 3)
    proud = np.where(flat & ~wooded & ~raised & (bare > 0), bare - flat_around, 0)
    padded = np.pad(proud, 1)
    highest = np.max([padded[1 + r : padded.shape[0] - 1 + r, 1 + c : padded.shape[1] - 1 + c] for r in (-1, 0, 1) for c in (-1, 0, 1)], 0)
    rows, columns = np.nonzero((proud == highest) & (proud > 0.2))
    rng = np.random.default_rng(7)
    chosen = rng.permutation(len(rows))[:count]
    golden = (1 + 5**0.5) / 2
    corners = np.array([p for a in (-1, 1) for b in (-golden, golden) for p in ((0, a, b), (a, b, 0), (b, 0, a))]) / np.hypot(1, golden)
    # 十二个顶点中，两两相邻的三个组成一面
    near = np.linalg.norm(corners[:, None] - corners[None], axis=-1) < 1.1
    faces = [(i, j, k) for i in range(12) for j in range(i) for k in range(j) if near[i, j] and near[j, k] and near[i, k]]
    faces = np.array([f if np.dot(np.cross(corners[f[1]] - corners[f[0]], corners[f[2]] - corners[f[0]]), corners[f[0]]) > 0 else f[::-1] for f in faces])
    pieces = []
    for row, column in zip(rows[chosen], columns[chosen]):
        # 一米一格的高程把石块也削低了
        rise = float(np.clip(2.2 * proud[row, column], 0.6, 1.8))
        wide = rise * rng.uniform(1.0, 1.7, 2)
        turn = rng.uniform(0, np.pi)
        lump = corners * rng.uniform(0.72, 1.15, (12, 1)) * (*wide, rise)
        lump = np.column_stack([lump[:, 0] * np.cos(turn) - lump[:, 1] * np.sin(turn), lump[:, 0] * np.sin(turn) + lump[:, 1] * np.cos(turn), lump[:, 2]])
        shown = faces[lump[faces].mean(1)[:, 2] > -0.35 * rise]
        lump += (x[column], y[row], bare[row, column] - 0.45 * rise)
        lump[:, 2] = np.maximum(lump[:, 2], DEEP)
        pieces.append((lump, shown, corners))
    return pieces


def joined(pieces):
    offsets = np.cumsum([0] + [len(points) for points, _, _ in pieces[:-1]])
    return np.vstack([p for p, _, _ in pieces]), np.vstack([t + n for (_, t, _), n in zip(pieces, offsets)]), np.vstack([v for _, _, v in pieces])


raised = spread(bare > FLAT, 3)
# 体素平均会磨去尖顶约一米，先按它比四周高出多少补上
bare = np.where(bare > 5, bare + 0.8 * np.clip(bare - blur(np.maximum(bare, 0), 1), 0, 1.5), bare)
beach = np.where(flat, np.minimum(bare, FLAT), DEEP - 1)
pillars = joined(bodies(np.where(raised, bare, DEEP - 1), 0.35, jointed, 60, PILLARS, 120, beach))
shore = joined(bodies(beach, 1.0, None, 200, SHORE, 60))
boulders = joined(stones(STONES))
woods = joined(bodies(canopy, 0.7, leafy, 200, WOODS, 60, bare))

middle = pillars[0][pillars[1]].mean(1)
patchy = ragged(middle, (6, 6, 9), 3, seed=31)
pale = np.select([middle[:, 2] < 1.3 + 0.5 * patchy, patchy > -0.05], [2, 0], 1)
kinds = np.concatenate([pale, np.full(len(shore[1]), 3), np.full(len(woods[1]), 4), np.arange(len(boulders[1])) // 40 % 3])
points, triangles, normals = joined([pillars, shore, woods, boulders])
# 去掉底面后最低处不齐，对齐到 DEEP，打包时才不会缩放
points[points[:, 2] < DEEP + 0.4, 2] = DEEP
paint(points, triangles, normals, kinds, MATERIALS)
# 去掉的面还留有孤立的顶点，不算在内
top = float(points[np.unique(triangles), 2].max())
print(f"· 桥杭岩：{len(triangles)} 个三角形，最高 {top:.1f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("hashigui-iwa", "桥杭岩", top)
