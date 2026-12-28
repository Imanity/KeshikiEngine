"""礁石与崖壁：由高程网格得到体素中的距离场，开凿洞门、加上岩石的起伏，再化为网格。

距离场以米计，岩体以内为正。网格的坐标为以地标为原点的东、北与海拔。
"""

from pathlib import Path

import bpy
import numpy as np
import openvdb
from landmark_blender import material

MEASURED = Path(__file__).resolve().parent / "measured"


def measured(name):
    """实测的高程（米）与颜色（0–1），由技能中的 survey.py 生成，按天际线的修正由 skyline.py 补上；颜色隔一格才有一个，也可能没有。"""
    data = np.load(MEASURED / f"{name}.npz")
    x, y = data["x"], data["y"]
    height = data["height"].astype("f4") + (data["raised"] if "raised" in data else 0)
    color = (x[::2], y[::2], data["color"].astype("f4") / 255) if "color" in data else None
    return (x, y, height / 100), color


def sample(x, y, grid, east, north):
    """在规则网格上双线性插值；超出范围处取边缘的值。"""
    column = np.clip((east - x[0]) / (x[1] - x[0]), 0, len(x) - 1.001)
    row = np.clip((north - y[0]) / (y[1] - y[0]), 0, len(y) - 1.001)
    c, r = column.astype(int), row.astype(int)
    u, v = column - c, row - r
    if grid.ndim == 3:
        u, v = u[..., None], v[..., None]
    return (1 - v) * ((1 - u) * grid[r, c] + u * grid[r, c + 1]) + v * ((1 - u) * grid[r + 1, c] + u * grid[r + 1, c + 1])


def blur(grid, radius):
    """以边长 2 radius + 1 格的方窗平均两遍。"""
    width = 2 * radius + 1
    for _ in range(2):
        for axis in (0, 1):
            edge = [(0, 0)] * grid.ndim
            edge[axis] = (radius + 1, radius)
            # 累加后相减，每次平均便只需两次取值
            total = np.cumsum(np.pad(grid, edge, "edge"), axis, dtype="f8")
            ahead = np.take(total, range(width, total.shape[axis]), axis)
            grid = ((ahead - np.take(total, range(total.shape[axis] - width), axis)) / width).astype("f4")
    return grid


def _hash(i, j, k, seed):
    """各格点上不相关的数，−1..1。"""
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 974711) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1


def noise(points, period, seed=0):
    """梯度平滑的数值噪声；period 可以按东、北、上分别给出，于是能画出成层的岩石。"""
    q = points / np.asarray(period, "f4")
    cell = np.floor(q).astype(np.int64)
    f = (q - cell).astype("f4")
    f = f * f * (3 - 2 * f)
    total = 0
    for corner in range(8):
        d = [(corner >> axis) & 1 for axis in range(3)]
        weight = 1
        for axis in range(3):
            weight = weight * (f[..., axis] if d[axis] else 1 - f[..., axis])
        total = total + weight * _hash(cell[..., 0] + d[0], cell[..., 1] + d[1], cell[..., 2] + d[2], seed)
    return total


def ragged(points, period, octaves=3, seed=0):
    """数个倍频相加，每细一倍，幅度减半。"""
    return sum(noise(points, np.asarray(period, "f4") / 2**n, seed + n) / 2**n for n in range(octaves)) / (2 - 2 ** (1 - octaves))


def bedded(points, normal, thick, wide, octaves=2, seed=0):
    """成层或成板的岩石：沿 normal 每隔约 thick 米一变，沿层面则绵延约 wide 米。"""
    n = np.array(normal, "f4") / np.linalg.norm(normal)
    along = np.cross(n, (0, 0, 1) if abs(n[2]) < 0.9 else (1, 0, 0))
    along /= np.linalg.norm(along)
    turned = points @ np.stack([along, np.cross(n, along), n], 1).astype("f4")
    return ragged(turned, (wide, wide, thick), octaves, seed)


def blocks(points, size, seed=0):
    """节理把岩石切成大小约 size 米的块：各块凸出多少，−1..1；离最近的裂缝多远，以块的大小计。"""
    q = (points / np.asarray(size, "f4")).astype("f4")
    cell = np.floor(q).astype(np.int64)
    first, second = np.full(q.shape[:-1], 9, "f4"), np.full(q.shape[:-1], 9, "f4")
    out = np.zeros(q.shape[:-1], "f4")
    for step in np.ndindex(3, 3, 3):
        spot = cell + np.array(step) - 1
        i, j, k = (spot[..., axis] for axis in range(3))
        middle = np.stack([_hash(i, j, k, seed + axis) for axis in range(3)], -1).astype("f4")
        gap = np.linalg.norm(spot + 0.5 + 0.42 * middle - q, axis=-1).astype("f4")
        nearer = gap < first
        second = np.where(nearer, first, np.minimum(second, gap))
        out = np.where(nearer, _hash(i, j, k, seed + 3), out)
        first = np.minimum(first, gap)
    return out, second - first


def inside(polygon, u, v):
    """点到多边形边缘的距离，以内为正。"""
    start, end = polygon, np.roll(polygon, -1, axis=0)
    nearest = np.full(u.shape, np.inf, "f4")
    within = np.zeros(u.shape, bool)
    for (x0, y0), (x1, y1) in zip(start, end):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        nearest = np.minimum(nearest, np.hypot(u - x0 - t * dx, v - y0 - t * dy))
        crosses = (y0 > v) != (y1 > v)
        with np.errstate(divide="ignore", invalid="ignore"):
            within ^= crosses & (u < x0 + (v - y0) * dx / dy)
    return np.where(within, nearest, -nearest)


def arch(start, end, widths, heights):
    """由 start 通到 end 的拱洞，供 Rock.carve 使用：下半为直壁，上半为半椭圆；宽、高各给出两端的，米。"""
    start, along = np.array(start, "f4"), np.subtract(end, start).astype("f4")
    reach = np.linalg.norm(along)
    along /= reach

    def depth(points):
        offset = points[..., :2] - start
        t = offset @ along
        width, height = (a + (b - a) * np.clip(t / reach, 0, 1) for a, b in (widths, heights))
        aside = np.abs(offset[..., 0] * along[1] - offset[..., 1] * along[0]) / (width / 2)
        above = np.maximum(points[..., 2] / height - 0.45, 0) / 0.55
        # 半宽换算为米，拱顶处的误差不影响洞的形状
        inside = (1 - np.hypot(aside, above)) * width / 2
        return np.where((t > 0) & (t < reach), inside, -9)

    return depth


class Rock:
    def __init__(self, low, high, step):
        self.low, self.step = np.array(low, "f4"), step
        self.shape = np.ceil((np.array(high) - low) / step).astype(int) + 1
        axes = [self.low[k] + np.arange(self.shape[k]) * step for k in range(3)]
        self.points = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype("f4")
        self.field = None

    def raise_heights(self, x, y, height):
        """高程以下为岩体。除以坡度，使陡崖处的数值仍接近真正的距离。"""
        dy, dx = np.gradient(height, y, x)
        plan = self.points[:, :, 0]
        above = sample(x, y, height, plan[..., 0], plan[..., 1])
        slope = sample(x, y, np.hypot(dx, dy), plan[..., 0], plan[..., 1])
        self.field = (above[..., None] - self.points[..., 2]) / np.sqrt(1 + slope[..., None] ** 2)

    def settle(self, within=2):
        """换成到表面的真正距离，算到 within 米为止。崖壁陡直时 raise_heights 的数值只在竖直方向上可用，
        加上起伏便会在崖顶冒出尖刺；近乎直立的小块礁石在 roughen 之前须先用它。"""
        points, triangles = self.surface()
        far = within / self.step
        grid = openvdb.FloatGrid.createLevelSetFromPolygons((points - self.low) / self.step, triangles=triangles, halfWidth=far)
        depth = np.full(self.shape, far, "f4")
        grid.copyToArray(depth)
        self.field = -depth * self.step

    def carve(self, opening):
        """opening 给出各点在洞内多深，米，洞外为负；岩体中去掉这一部分。"""
        self.field = np.minimum(self.field, -opening(self.points))

    def roughen(self, amount, within=6):
        """amount 给出各点的表面凸出多少，米。只在表面附近 within 米内计算，其余处不受影响。"""
        near = np.abs(self.field) < within
        self.field[near] += amount(self.points[near]).astype("f4")

    def surface(self):
        """化为三角形：(顶点, 三角形)，外侧朝外。"""
        # 与相邻的体素平均一次，去掉只有一格粗的尖刺；远处先截断，免得影响到表面
        field = np.clip(self.field, -3 * self.step, 3 * self.step)
        for axis in range(3):
            edge = [(0, 0)] * 3
            edge[axis] = (1, 1)
            wide = np.pad(field, edge, "edge")
            size = field.shape[axis]
            field = sum(np.take(wide, range(k, k + size), axis) for k in range(3)) / 3
        # 各边都有一层空的，表面才是封闭的
        shell = np.full(self.shape + 2, -self.step, "f4")
        shell[1:-1, 1:-1, 1:-1] = field
        grid = openvdb.FloatGrid(-3 * self.step)
        grid.copyFromArray(shell)
        points, triangles, quads = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        halves = np.vstack([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]], triangles])
        points = (points - 1) * self.step + self.low
        # 封底的一层比设定的底面低半格，收回来，见 simplify
        points[:, 2] = np.maximum(points[:, 2], self.low[2])
        a, b, c = (points[halves[:, k]] for k in range(3))
        volume = np.einsum("ij,ij->i", a, np.cross(b, c)).sum()
        return points, halves if volume > 0 else halves[:, ::-1]


def simplify(points, triangles, count):
    """减到约 count 个三角形，平坦处减得多，棱角处减得少；返回顶点、三角形与顶点的法线。"""
    mesh = bpy.data.meshes.new("rock")
    mesh.from_pydata(points.tolist(), [], triangles.tolist())
    body = bpy.data.objects.new("rock", mesh)
    bpy.context.collection.objects.link(body)
    reduce = body.modifiers.new("reduce", "DECIMATE")
    reduce.ratio = min(1, count / len(triangles))
    reduce.use_collapse_triangulate = True
    solid = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    kept = np.empty(len(solid.vertices) * 3, "f4")
    solid.vertices.foreach_get("co", kept)
    normals = np.empty_like(kept)
    solid.vertices.foreach_get("normal", normals)
    faces = np.array([tuple(polygon.vertices) for polygon in solid.polygons])
    body.to_mesh_clear()
    bpy.data.objects.remove(body)
    bpy.data.meshes.remove(mesh)
    kept = kept.reshape(-1, 3)
    # 简化会把顶点推到底面以下。打包时按底面到最高处的总高缩放，多出一点，整座便小一圈
    kept[:, 2] = np.maximum(kept[:, 2], points[:, 2].min())
    return kept, faces, normals.reshape(-1, 3)


def refine(points, triangles, normals, longest):
    """把过长的边从中间断开，形体不变：平坦处简化后的三角形有十几米长，上色时会成片。longest 给出各处许可的边长，米。"""
    while True:
        # 三条边依次为 01、12、20；相邻的两个三角形在同一处断开，不留裂缝
        ends = np.sort(triangles[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
        edges, which = np.unique(ends, axis=0, return_inverse=True)
        a, b = points[edges[:, 0]], points[edges[:, 1]]
        long = np.linalg.norm(b - a, axis=1) > longest((a + b) / 2)
        if not long.any():
            return points, triangles, normals
        added = np.where(long, len(points) + np.cumsum(long) - 1, -1)
        points = np.vstack([points, ((a + b) / 2)[long]])
        normals = np.vstack([normals, normals[edges].mean(1)[long]])
        cut = added[which.reshape(-1, 3)]
        done = [triangles[(cut < 0).all(1)]]
        for count in (1, 2, 3):
            rows = (cut >= 0).sum(1) == count
            t, m = triangles[rows], cut[rows]
            # 转到断开的边居首；断两条时，完整的一条居末
            first = np.argmax(m >= 0, 1) if count == 1 else (np.argmin(m >= 0, 1) + 1) % 3
            turn = (np.arange(3) + first[:, None]) % 3
            (p, q, r), (u, v, w) = np.take_along_axis(t, turn, 1).T, np.take_along_axis(m, turn, 1).T
            pieces = {1: [(p, u, r), (u, q, r)], 2: [(u, q, v), (p, u, v), (p, v, r)], 3: [(p, u, w), (u, q, v), (w, v, r), (u, v, w)]}
            done += [np.column_stack(piece) for piece in pieces[count]]
        triangles = np.vstack(done)


def largest_only(points, triangles, least=200):
    """去掉零碎与悬空的小块：噪声与点云中的飞点会在岩体旁留下悬空的碎屑。"""
    owner = np.arange(len(points))
    while True:
        lowest = owner[triangles].min(1)
        after = owner.copy()
        for k in range(3):
            np.minimum.at(after, triangles[:, k], lowest)
        after = after[after]
        if (after == owner).all():
            break
        owner = after
    size = np.bincount(owner[triangles[:, 0]], minlength=len(points))
    # 起伏大时会从岩顶切下一块，悬在半空；岩体总是伸到底面
    foot = np.full(len(points), np.inf)
    np.minimum.at(foot, owner[triangles].ravel(), points[triangles, 2].ravel())
    whole = (size >= least) & (foot < points[:, 2].min() + 1)
    return triangles[whole[owner[triangles[:, 0]]]]


# 面与顶点的法线相差超过此角度便不再平滑：一律平滑则岩石像打磨过，一律不平滑则像剪纸
CRISP = np.cos(np.radians(28))


def paint(points, triangles, normals, kinds, palette, crisp=None):
    """按各三角形的种类分成构件；法线取自整体，接缝处的明暗才连续，棱角处则取各面自己的。
    crisp 逐个三角形给出多大的夹角算棱角（余弦），嶙峋的岩壁宜取得小些。"""
    a, b, c = (points[triangles[:, k]] for k in range(3))
    faces = np.cross(b - a, c - a)
    faces = (faces / np.maximum(np.linalg.norm(faces, axis=1, keepdims=True), 1e-9))[:, None]
    corners = normals[triangles]
    corners = np.where(((corners * faces).sum(-1) < (CRISP if crisp is None else crisp[:, None]))[..., None], faces, corners)
    for index, (name, rgb) in enumerate(palette):
        chosen = triangles[kinds == index]
        if len(chosen) == 0:
            continue
        used, renumbered = np.unique(chosen, return_inverse=True)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points[used].tolist(), [], renumbered.reshape(-1, 3).tolist())
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.normals_split_custom_set(corners[kinds == index].reshape(-1, 3).tolist())
        paint = material(name, rgb)
        mesh.materials.append(paint)
        part = bpy.data.objects.new(f"{index + 1:02} · {name}", mesh)
        part["material"], part["color"] = paint.name, paint.diffuse_color[:3]
        bpy.context.collection.objects.link(part)
