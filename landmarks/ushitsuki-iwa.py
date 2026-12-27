"""云见牛着岩：大牛与小牛两岩、其间的注连绳，以及港口防波堤尽头的一座礁石。形体与绳的垂度取自航空激光点云。"""

import numpy as np
from landmark_blender import Part, export_model, material
from rock import Rock, bedded, blocks, blur, largest_only, measured, paint, ragged, sample, simplify
from torii import cord

# 底面沉到海面以下，潮水再低也不露出悬空的边
DEEP = -1.8
# 浪花与海面的回波都低于此，米；测量时海面在 0.4 m 上下
SPRAY = 0.8
# 各岩的范围（西、东、南、北）、体素边长与三角形数
OXEN = (-32, 70, -58, 60), 0.3, 48_000
HARBOUR = (-140, -39, -199, -149), 0.6, 9_000

# 绳上各点由点云量得：最低处的东、北、海拔，沿东向每米的北移，以及垂度的二次项
LOW, DRIFT, SAG = (23.45, 38.65, 5.85), 0.27, 0.084
ROPE_ENDS = 15.6, 31.0

# 激光自上而下，看不到悬岩之下。这些岩洞与裂缝的位置由两张照片反查得到，深度为估计；
# 每条给出粗细（半径，米）与途经的各点
HOLLOWS = [
    # 直立的石片与主岩之间的缝，自东南可以望穿
    (0.60, [(8.6, 10.0, 8.0), (-2.0, 30.0, 7.9)]),
    (0.62, [(7.95, 10.5, 7.5), (7.85, 14.0, 8.7), (7.7, 18.5, 10.6)]),
    (0.50, [(8.2, 11.5, 9.0), (3.4, 21.0, 9.0)]),
    (0.38, [(7.8, 13.5, 10.1), (5.2, 20.0, 10.3)]),
    # 顶上的洞与东壁的几处
    (1.00, [(4.4, 25.6, 15.0), (5.3, 28.2, 15.2)]),
    (0.75, [(13.6, 23.6, 11.2), (14.6, 26.0, 11.2)]),
    (0.55, [(14.3, 21.6, 9.8), (15.0, 24.0, 9.8)]),
    (0.50, [(17.2, 28.0, 9.2), (17.0, 32.5, 9.2)]),
    (0.45, [(16.9, 20.5, 6.4), (18.0, 27.0, 6.6), (16.9, 35.0, 7.1)]),
    # 主岩顶檐下的内凹
    (1.10, [(15.2, 31.0, 12.6), (15.0, 38.0, 13.4), (14.9, 38.0, 15.4), (15.0, 32.5, 15.0)]),
    # 南面大石块的下缘
    (0.50, [(-6.4, -2.6, 8.4), (-3.8, -6.0, 5.8), (-1.5, -5.8, 5.1), (-0.3, -6.1, 3.5), (1.2, -5.0, 3.0), (1.4, -5.2, 1.6)]),
    (0.45, [(-3.2, -5.2, 7.6), (-0.8, -5.5, 6.0), (1.4, -4.6, 5.7)]),
    (0.90, [(3.9, 2.0, 8.6), (4.6, 7.0, 10.1), (7.3, 10.4, 11.2)]),
    # 绕过主岩的一道层间裂缝
    (0.34, [(-3.0, -9.8, 3.4), (2.9, -2.3, 4.2), (4.9, 1.2, 4.0), (8.2, 7.4, 4.9), (12.6, 12.2, 5.2), (16.6, 20.0, 5.9)]),
]

# 层面的法向：近乎水平，略向西南抬起
BEDS = (0.06, 0.05, 1)

PALETTE = [
    ("向阳的岩面", (0.205, 0.150, 0.094)),
    ("风化的岩面", (0.145, 0.110, 0.073)),
    ("岩缝与背阴的岩面", (0.088, 0.069, 0.048)),
    ("浪湿的基部", (0.088, 0.070, 0.048)),
    ("洞里", (0.040, 0.032, 0.024)),
]


def hollows(points, widest=9):
    """各点在岩洞与裂缝中多深；只算半径不到 widest 的。"""
    depth = np.full(points.shape[:-1], -9, "f4")
    for radius, spots in HOLLOWS:
        if radius >= widest:
            continue
        spots = np.array(spots, "f4")
        near = ((points > spots.min(0) - radius - 2) & (points < spots.max(0) + radius + 2)).all(-1)
        for start, end in zip(spots, spots[1:]):
            along = end - start
            offset = points[near] - start
            t = np.clip(offset @ along / (along @ along), 0, 1)
            depth[near] = np.maximum(depth[near], radius - np.linalg.norm(offset - t[:, None] * along, axis=-1))
    return depth


def pits(points):
    """沿层面成排的蜂窝状小坑，0–1。"""
    rows = bedded(points, BEDS, 1.1, 30, 1, seed=41)
    return np.clip(3 * ragged(points, (1.5, 1.5, 0.7), 2, seed=33) - 0.5, 0, 1) * np.clip(4 * rows - 0.6, 0, 1)


def texture(points):
    """层面近乎水平，逐层进退；竖向的节理把岩壁切成大块。"""
    # 取整成台阶，层与层之间才有棱
    beds = np.round(2.5 * bedded(points, BEDS, 0.9, 14, 2, seed=3)) / 2.5
    slabs, gap = blocks(points, (4.5, 4.5, 1.2), seed=27)
    big, seam = blocks(points, (6, 6, 5), seed=8)
    cracked = 0.5 * np.clip(1 - seam / 0.07, 0, 1) + 0.2 * np.clip(1 - gap / 0.12, 0, 1)
    amount = 0.28 * beds + 0.2 * slabs + 0.12 * big - cracked - 0.6 * pits(points) + 0.1 * ragged(points, (1.5, 1.5, 1), 2, seed=15)
    # 水下看不见，不占三角形
    return amount * np.clip(points[..., 2] + 0.6, 0, 1)


def body(bounds, step, count):
    west, east, south, north = bounds
    there = (east_of > west) & (east_of < east) & (north_of > south) & (north_of < north)
    # 防波堤的消波块堆在礁石的西南角
    blocks_there = (north_of < -190) & (east_of > -133) & (east_of < -100)
    # 点云扫到了注连绳，在高程里成了一道薄墙
    under_rope = (east_of > 18.8) & (east_of < 28) & (north_of > 33) & (north_of < 44)
    ground = np.where(there & ~blocks_there & ~under_rope & (height > SPRAY) & ~foam, height, DEEP - 2)
    # 水线以下没有回波，岩脚按约 45 度的坡接着往下
    for _ in range(8):
        around = np.pad(np.minimum(ground, SPRAY), 1, "edge")
        ground = np.maximum(ground, np.max([around[:-2, 1:-1], around[2:, 1:-1], around[1:-1, :-2], around[1:-1, 2:]], 0) - 0.5)
    rock = Rock((west, south, DEEP), (east, north, ground.max() + 2), step)
    rock.raise_heights(x, y, ground)
    rock.settle()
    rock.roughen(texture, 2)
    rock.carve(hollows)
    points, triangles = rock.surface()
    return simplify(points, largest_only(points, triangles, 600), count)


(x, y, height), (coarse_x, coarse_y, color) = measured("ushitsuki-iwa")
east_of, north_of = np.meshgrid(x, y)
foam = (sample(coarse_x, coarse_y, color, east_of, north_of).min(-1) > 0.78) & (height < 1.6)

pieces = [body(*OXEN), body(*HARBOUR)]
offset = len(pieces[0][0])
points = np.vstack([p for p, _, _ in pieces])
triangles = np.vstack([pieces[0][1], pieces[1][1] + offset])
normals = np.vstack([n for _, _, n in pieces])

middle = points[triangles].mean(1)
upward = normals[triangles].mean(1)[:, 2]
patchy = ragged(middle, (5, 5, 2.5), 3, seed=21)
tone = patchy + 0.8 * bedded(middle, BEDS, 0.8, 14, 2, seed=5) + 0.25 * upward
kinds = np.select(
    [hollows(middle, 1.05) > -0.05, middle[:, 2] < 1.6 + 0.8 * patchy, (pits(middle) > 0.45) | (tone < -0.62), tone < -0.05],
    [4, 3, 2, 1],
    0,
)
paint(points, triangles, normals, kinds, PALETTE)

along = np.linspace(*ROPE_ENDS, 45)
rope = Part()
cord(rope, np.stack([along, LOW[1] + DRIFT * (along - LOW[0]), LOW[2] + SAG * (along - LOW[0]) ** 2], 1), 0.09)
rope.build("06 · 注连绳", material("纤维绳", (0.62, 0.58, 0.48)))

top = float(points[np.unique(triangles), 2].max())
print(f"· 云见牛着岩：{len(triangles)} 个三角形，最高 {top:.2f} m；各材质 {np.bincount(kinds).tolist()}")
export_model("ushitsuki-iwa", "云见牛着岩", top)
