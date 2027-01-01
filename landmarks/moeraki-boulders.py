"""莫埃拉基圆石：沙滩上五十来颗泥质的圆石，与它们脚下随潮水露没的沙滩、背后的崖脚。

原点在主群中央，海拔的零点为平均海面，即 NZVD2016 的 -0.2 m。入镜的石头由八张照片的轮廓、
航空影像与激光点云联合求得；其余的平面位置取自航空影像，顶高取自点云，半径按影像中露出的部分估计。
"""

import numpy as np
from landmark_blender import export_model, outward
from rock import blur, measured, noise, paint, ragged, sample

# 沙滩最低铺到这里，低潮时海水也盖得住
DEEP = -1.7
# 石头埋进沙里这么深便不再画
BURIED = 0.2

# 东、北、心高、半径、竖向的扁率，与水平方向的长短：(1+a, b; b, 1-a) 把椭圆压成圆
SOLVED = {
    "S1": (33.00, -53.87, 0.06, 0.94, 0.97, 0.025, -0.040),
    "S2": (34.45, -56.65, 0.06, 0.92, 0.95, -0.069, -0.001),
    "S3": (35.92, -59.11, -0.25, 0.87, 0.93, 0, 0),
    "S4": (34.47, -60.36, -0.16, 0.72, 0.93, 0.005, -0.077),
    "S5": (34.88, -62.58, -0.01, 1.11, 0.99, 0.031, 0.056),
    "S6": (34.31, -64.67, -0.11, 0.91, 0.98, -0.004, 0.013),
    "S7": (35.80, -65.78, -0.02, 0.91, 0.92, -0.003, 0.017),
    "S8": (36.31, -67.59, 0.11, 0.94, 0.95, -0.042, -0.005),
    "P": (30.13, -35.12, 0.05, 0.89, 0.95, 0.017, -0.002),
    "L": (25.85, -85.96, 0.62, 1.01, 0.98, 0.055, 0.157),
    "T": (13.95, -68.84, 0.76, 1.00, 0.93, 0, 0),
    "U": (4.59, -56.52, 1.06, 0.78, 0.94, 0, 0),
    "M2": (-10.29, 13.77, 0.53, 0.89, 1.02, 0.014, -0.023),
    "M3": (-8.74, 12.76, 0.69, 0.93, 0.95, 0.067, -0.020),
    "M4": (-8.77, 10.90, 0.52, 1.03, 0.95, 0.082, -0.013),
    "M5": (-6.20, 6.58, 0.65, 0.91, 0.93, 0, 0),
    "M6": (-4.49, 4.96, 0.59, 0.85, 0.93, 0, 0),
    "M7": (-5.12, 3.05, 0.58, 0.92, 0.94, 0, 0),
    "M8": (-1.22, 0.91, 0.64, 0.96, 0.93, 0, 0),
    "M10": (1.96, 0.48, 0.40, 1.04, 0.93, 0, 0),
    "M12": (3.02, -1.71, 0.29, 0.94, 0.94, 0, 0),
    "M13": (-0.47, -2.56, 0.43, 0.79, 0.94, 0, 0),
    "M14": (0.80, -3.79, 0.59, 0.82, 0.92, 0, 0),
    "M15": (1.49, -5.73, 0.44, 1.10, 0.96, 0.019, 0.004),
    "M16": (2.42, -7.99, 0.39, 0.85, 0.95, 0.024, -0.004),
    "M17": (3.62, 2.80, 0.38, 0.88, 0.93, 0, 0),
    "M18": (5.92, 8.71, 0.20, 0.93, 0.93, 0, 0),
}
# 没有入镜的：东、北、顶面的海拔、半径
SURVEYED = {
    "N1": (-18.6, 90.4, 0.92, 0.90),
    "N2": (-21.8, 75.9, 1.36, 0.88),
    "N3": (-23.4, 70.0, 1.70, 0.92),
    "N4": (-18.3, 69.7, 1.27, 0.90),
    "N5": (-18.0, 63.5, 1.52, 1.02),
    "N6": (-15.3, 54.4, 1.49, 0.98),
    "N7": (-13.9, 43.3, 1.29, 0.88),
    "N8": (-15.5, 34.9, 1.88, 0.80),
    "N9": (-13.6, 34.6, 2.06, 1.02),
    "N10": (-7.1, 35.2, 0.95, 0.75),
    "N11": (-4.8, 88.4, 0.41, 0.55),
    "M9": (0.15, -0.5, 1.20, 0.84),
    "M11": (1.28, -1.93, 1.12, 0.78),
    "M19": (10.1, -0.1, 0.61, 0.78),
    "M20": (10.1, -3.5, 0.86, 0.94),
    "M21": (6.8, -6.6, 0.94, 0.86),
    "M22": (10.3, -11.3, 0.74, 0.90),
    "M23": (-2.1, 19.1, 0.74, 0.85),
    "S10": (10.5, -26.9, 0.64, 0.70),
    "S11": (11.7, -48.9, 0.73, 0.80),
    "S12": (16.0, -51.8, 0.68, 0.65),
    "S13": (15.8, -98.5, 1.78, 0.95),
    "S14": (55.4, -94.3, 0.32, 0.95),
    "S15": (50.4, -50.4, 0.04, 1.10),
}
# 碎开的小块
SCRAPS = {
    "a": (-0.8, 12.7, 0.66, 0.30),
    "b": (-2.7, 17.8, 0.86, 0.45),
    "c": (2.3, 7.0, 0.73, 0.45),
    "n": (-3.8, 8.8, 0.77, 0.42),
    "d": (5.5, -6.0, 0.68, 0.45),
    "e": (-7.95, 12.0, 0.95, 0.36),
    "f": (-7.9, 17.9, 0.96, 0.42),
    "g": (2.9, -55.9, 1.45, 0.52),
    "h": (5.1, -66.8, 1.44, 0.60),
    "i": (13.2, -69.9, 0.90, 0.42),
    "j": (34.9, -55.2, 0.28, 0.45),
    "k": (-15.8, 31.8, 1.00, 0.42),
    "o": (-12.5, 49.0, 0.78, 0.50),
    "p": (-11.7, 50.0, 0.74, 0.42),
    "l": (8.0, -79.0, 1.10, 0.50),
    "m": (18.3, -64.9, 0.52, 0.42),
}
# 碎成几大块的两颗，写法与 SOLVED 相同；形状照着照片估计
CHUNKS = {
    "S16a": (30.95, -44.75, 0.10, 0.60, 0.80, -0.05, 0.10),
    "S16b": (31.60, -45.95, 0.02, 0.52, 0.85, 0.10, -0.08),
    "S17a": (18.66, -63.70, 0.64, 0.42, 1.45, 0.18, 0.04),
    "S17b": (19.80, -63.66, 0.53, 0.47, 0.98, 0.08, -0.08),
    "S17c": (19.28, -63.10, 0.52, 0.27, 0.95, 0, 0),
}
# 靠海的几颗长满藤壶与贻贝
COVERED = ("S", "P", "M18", "M19", "M20", "M21", "M22")
# 主群里颜色较深、下半长着藤壶的，与颜色较浅的
DARK = ("M5", "M6", "M8", "M10", "M12", "M15", "M17")
PALE = ("M2", "M4", "M13", "M16")
MOSSY = ("M2", "M3", "M4", "M13", "M14", "M16", "M23", *SCRAPS)

PALETTE = [
    ("灰褐的泥岩", (0.142, 0.126, 0.099)),
    ("偏暗的泥岩", (0.102, 0.091, 0.072)),
    ("浅色的泥岩", (0.196, 0.177, 0.141)),
    ("长满藤壶的岩面", (0.172, 0.132, 0.089)),
    ("贻贝的黑斑", (0.078, 0.065, 0.054)),
    ("青苔", (0.092, 0.098, 0.038)),
    ("空腔里的方解石", (0.235, 0.130, 0.062)),
    ("龟裂纹", (0.044, 0.038, 0.030)),
    ("沙滩 · 湿沙", (0.190, 0.168, 0.135)),
    ("沙滩 · 潮间的沙", (0.212, 0.188, 0.151)),
    ("沙滩 · 半干的沙", (0.238, 0.211, 0.169)),
    ("岸上 · 干沙", (0.262, 0.232, 0.186)),
    ("岸上 · 赭黄的崖面", (0.300, 0.218, 0.128)),
    ("岸上 · 灰褐的崖面", (0.240, 0.190, 0.130)),
    ("岸上 · 灌丛", (0.050, 0.072, 0.025)),
]
KIND = {name: index for index, (name, _) in enumerate(PALETTE)}

(EAST, NORTH, HEIGHT), (COLOR_EAST, COLOR_NORTH, COLOR) = measured("moeraki-boulders")
RED, GREEN, BLUE = np.moveaxis(blur(COLOR, 1), -1, 0)
# 航空影像上有多绿：灌丛处为正
LEAFY = np.maximum(6 * (GREEN / RED - 0.98), 1.5 * (1.42 - RED - GREEN - BLUE))
pieces = []


def ground(x, y):
    return sample(EAST, NORTH, HEIGHT, np.asarray(x, "f8"), np.asarray(y, "f8"))


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def facing(points, triangles):
    """各顶点的法线，由相邻的面按面积平均。"""
    a, b, c = (points[triangles[:, k]] for k in range(3))
    normals = np.zeros_like(points)
    for k in range(3):
        np.add.at(normals, triangles[:, k], np.cross(b - a, c - a))
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def add(points, triangles, kinds, normals):
    pieces.append((points, triangles, np.broadcast_to(kinds, len(triangles)), normals))


def part(points, triangles, values):
    """沿 values = 0 把各三角形切开，色块的边缘才圆滑；依次返回顶点、正的一侧与负的一侧。"""
    points, values, made = list(points), np.array(values, "f8"), {}
    edges = np.vstack([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]])
    a, b = values[edges[:, 0]], values[edges[:, 1]]
    # 切口离顶点很近的，直接从顶点过，免得切出细碎的三角形
    near = (a * b < 0) & (np.abs(a) < 0.3 * np.abs(a - b))
    values[edges[near, 0]] = 0
    signs = np.sign(values)[triangles]
    mixed = (signs > 0).any(1) & (signs < 0).any(1)
    sides = {1: triangles[~mixed & (signs > 0).any(1)].tolist(), -1: triangles[~mixed & ~(signs > 0).any(1)].tolist()}
    for triangle in triangles[mixed]:
        loops = {1: [], -1: []}
        for i, j in zip(triangle, np.roll(triangle, -1)):
            for side, loop in loops.items():
                if values[i] * side >= 0:
                    loop.append(i)
            if values[i] * values[j] < 0:
                key = (min(i, j), max(i, j))
                if key not in made:
                    made[key] = len(points)
                    t = values[i] / (values[i] - values[j])
                    points.append(points[i] * (1 - t) + points[j] * t)
                for loop in loops.values():
                    loop.append(made[key])
        for side, loop in loops.items():
            sides[side] += [(loop[0], loop[k], loop[k + 1]) for k in range(1, len(loop) - 1)]
    return np.array(points), *(np.array(sides[side], int).reshape(-1, 3) for side in (1, -1))


def lay(points, triangles, base, layers, turned=1):
    """先后盖上几层颜色：layers 为 (种类, 由顶点求值的函数)，大于 0 处换成这一种。"""
    rest, done = triangles, []
    for kind, field in layers:
        points, chosen, rest = part(points, rest, field(points))
        done.append((chosen, KIND[kind]))
    done.append((rest, KIND[base]))
    normals = turned * facing(points, np.vstack([each for each, _ in done]))
    for chosen, kind in done:
        if len(chosen):
            add(points, chosen if turned > 0 else chosen[:, ::-1], kind, normals)


def geodesic(count):
    """正二十面体的每条边分成 count 段，投到球面上。"""
    g = (1 + 5**0.5) / 2
    corners = unit(np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], "f8"))
    sides = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    spots, number, triangles = [], {}, []
    for side in sides:
        a, b, c = corners[list(side)]
        rows = []
        for i in range(count + 1):
            row = []
            for j in range(count + 1 - i):
                spot = unit((a * (count - i - j) + b * i + c * j) / count)
                key = tuple(np.round(spot, 6) + 0.0)
                if key not in number:
                    number[key] = len(spots)
                    spots.append(spot)
                row.append(number[key])
            rows.append(row)
        for i in range(count):
            for j in range(count - i):
                triangles.append((rows[i][j], rows[i + 1][j], rows[i][j + 1]))
                if j < count - i - 1:
                    triangles.append((rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    return np.array(spots), np.array(triangles)


FINE, MEDIUM, COARSE, NET = geodesic(8), geodesic(5), geodesic(3), geodesic(2)


class Stone:
    """一颗圆石：由球心出发的方向求表面上的点。"""

    def __init__(self, east, north, level, radius, flat=0.93, a=0.0, b=0.0, rough=0.016):
        self.middle = np.array([east, north, level])
        self.radius, self.rough = radius, rough
        self.stretch = np.linalg.inv(np.array([[1 + a, b, 0], [b, 1 - a, 0], [0, 0, 1 / flat]]))

    def at(self, ways, inset=0.0):
        """inset 为沿半径往里（负的往外）多少米。"""
        offset = self.radius * (ways @ self.stretch)
        spots = self.middle + offset
        swell = self.rough * ragged(spots, 0.9 * self.radius, 2, seed=5) + 0.3 * self.rough * noise(spots, 0.25, seed=8)
        return self.middle + offset * (1 + swell)[:, None] - ways * np.reshape(inset, (-1, 1))


def standing(points, triangles):
    """去掉整个埋在沙里的三角形。"""
    low = ground(points[:, 0], points[:, 1]) - BURIED
    return triangles[(points[:, 2] > low)[triangles].any(1)]


def above_sand(points):
    return points[:, 2] - ground(points[:, 0], points[:, 1])


def skin(name):
    """岩面的颜色：成片的深浅；靠海的长满藤壶，腰间有贻贝的黑斑；脚下有青苔。"""
    shade = lambda seed: lambda points: ragged(points, 0.8, 2, seed=seed) - 0.16
    speckle = lambda points: ragged(points, 0.28, 2, seed=17)
    if name.startswith(COVERED):
        mussels = lambda points: speckle(points) - 1.5 * np.abs(above_sand(points) - 0.42) + 0.1
        return "长满藤壶的岩面", [("贻贝的黑斑", mussels), ("灰褐的泥岩", lambda points: 0.16 + 0.12 * speckle(points) - above_sand(points))]
    moss = [("青苔", lambda points: np.minimum(speckle(points) + 0.02, 0.17 + 0.1 * speckle(points) - above_sand(points)))] if name in MOSSY else []
    if name in DARK or name.startswith("N"):
        belt = ("长满藤壶的岩面", lambda points: 0.38 + 0.3 * speckle(points) - above_sand(points))
        return "偏暗的泥岩", [belt, ("灰褐的泥岩", shade(11))]
    if name in PALE:
        return "浅色的泥岩", [*moss, ("灰褐的泥岩", shade(11))]
    return "灰褐的泥岩", [*moss, ("偏暗的泥岩", shade(11)), ("浅色的泥岩", shade(13))]


def crack(stone, ways, width):
    """贴着表面画一道裂纹，两端收尖；ways 为沿途的方向。"""
    along = unit(np.gradient(ways, axis=0))
    across = unit(np.cross(ways, along))
    taper = np.sin(np.pi * np.linspace(0.06, 0.94, len(ways))) ** 0.5
    side = across * (taper * width / 2 / stone.radius)[:, None]
    points = np.vstack([stone.at(unit(ways - side), -0.01), stone.at(unit(ways + side), -0.01)])
    n = len(ways)
    triangles = [t for i in range(n - 1) for t in ((i, i + 1, n + i), (i + 1, n + i + 1, n + i))]
    triangles = np.array(triangles)
    a, b, c = points[triangles[0]]
    if np.cross(b - a, c - a) @ ways[0] < 0:
        triangles = triangles[:, ::-1]
    add(points, triangles, KIND["龟裂纹"], np.vstack([ways, ways]))


def crackle(stone, rng, walks, steps, width=0.016, solid=lambda ways: np.ones(len(ways), bool)):
    """龟裂纹：在略加打乱的六边形网上走几趟，每条边断成几段。"""
    spots, triangles = NET
    turn, _ = np.linalg.qr(rng.normal(size=(3, 3)))
    nodes = unit(unit(spots[triangles].mean(1)) + rng.normal(0, 0.11, (len(triangles), 3))) @ turn
    links = [[j for j in range(len(triangles)) if len(set(triangles[i]) & set(triangles[j])) == 2] for i in range(len(triangles))]
    whole = solid(nodes)
    upper = np.flatnonzero((nodes[:, 2] > 0.25) & whole)
    used = set()
    for _ in range(walks):
        here, trail = rng.choice(upper), []
        for _ in range(steps):
            onward = [j for j in links[here] if (min(here, j), max(here, j)) not in used and nodes[j, 2] > -0.3 and whole[j]]
            if not onward:
                break
            there = onward[rng.integers(len(onward))]
            used.add((min(here, there), max(here, there)))
            t = np.linspace(0, 1, 4)[: 3 if len(trail) + 1 < steps else 4, None]
            trail.append(unit(nodes[here] * (1 - t) + nodes[there] * t + rng.normal(0, 0.018, (len(t), 3))))
            here = there
        if trail:
            crack(stone, np.vstack(trail), width * rng.uniform(0.7, 1.4))


def clip(ways, triangles, keep):
    """沿 keep = 0 切开球面，留下为正的一侧；返回切口上的边，绕行的方向与所在的面相同。"""
    ways, values = list(ways), list(keep)
    made, out, rim = {}, [], []

    def cut(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            t = values[i] / (values[i] - values[j])
            made[key] = len(ways)
            ways.append(unit(ways[i] * (1 - t) + ways[j] * t))
            values.append(0.0)
        return made[key]

    for triangle in triangles:
        loop, crossing = [], []
        for i, j in zip(triangle, np.roll(triangle, -1)):
            if values[i] > 0:
                loop.append(i)
            if (values[i] > 0) != (values[j] > 0):
                loop.append(cut(i, j))
                crossing.append((len(loop) - 1, values[i] > 0))
        for k in range(1, len(loop) - 1):
            out.append((loop[0], loop[k], loop[k + 1]))
        if len(crossing) == 2:
            leaving = next(at for at, inside in crossing if inside)
            entering = next(at for at, inside in crossing if not inside)
            rim.append((loop[leaving], loop[entering]))
    return np.array(ways), np.array(out), rim


def hollow(stone, name, keep, thick):
    """破成空壳的圆石：keep 由方向给出留下多少，壳厚 thick 米，里面结着方解石。"""
    ways, triangles, rim = clip(*FINE, keep(FINE[0]))
    outer = stone.at(ways)
    inner = stone.at(ways, thick * (1 + 0.35 * noise(outer, 0.35, seed=31)))
    lay(outer, standing(outer, triangles), *skin(name))
    rusty = lambda period, seed: lambda points: ragged(points, period, 2, seed=seed) - 0.08
    lay(inner, standing(inner, triangles), "偏暗的泥岩", [("空腔里的方解石", rusty(0.45, 37))], -1)
    n = len(ways)
    wall = np.array([t for i, j in rim for t in ((j, i, n + i), (j, n + i, n + j))])
    both = np.vstack([outer, inner])
    lay(both, standing(both, wall), "灰褐的泥岩", [("空腔里的方解石", rusty(0.4, 41))])


def boulders():
    stones = {name: Stone(*row) for name, row in SOLVED.items()}
    for name, (east, north, top, radius) in {**SURVEYED, **SCRAPS}.items():
        small = name in SCRAPS
        flat = 0.8 if small else 0.93
        stones[name] = Stone(east, north, top - flat * radius, radius, flat, rough=0.10 if small else 0.03)
    stones |= {name: Stone(*row, rough=0.13) for name, row in CHUNKS.items()}
    for index, (name, stone) in enumerate(stones.items()):
        ways, triangles = COARSE if name in SCRAPS else MEDIUM if name in SURVEYED or name in CHUNKS else FINE
        points = stone.at(ways)
        lay(points, standing(points, triangles), *skin(name))
        rng = np.random.default_rng(900 + index)
        if name in CHUNKS:
            continue
        if name == "M12":
            crackle(stone, rng, 16, 9, 0.028)
        elif name in SCRAPS or name.startswith(COVERED):
            if name in ("S5", "S8"):
                crackle(stone, rng, 1, 4, 0.02)
        else:
            crackle(stone, rng, 5 if name in SOLVED else 2, 4)


def broken():
    """主群北端的空壳，裂成两半：东边一大块，西边立着一片，中间的缝由南到北贯通，看得见背后的沙。"""
    shell = Stone(-8.87, 15.77, 0.70, 1.12, 1.03, -0.003, -0.043)
    toward = np.array(outward(240.5)[:2])

    def gaping(ways, *openings):
        edge = 5 * noise(shell.at(ways), 0.5, seed=47)
        gaps = []
        for bearing, altitude, reach in openings:
            level = np.cos(np.radians(altitude))
            axis = np.array([*(level * np.array(outward(bearing)[:2])), np.sin(np.radians(altitude))])
            gaps.append(np.degrees(np.arccos(np.clip(ways @ axis, -1, 1))) - reach)
        return np.min(gaps, axis=0) - edge

    def past(ways, widen):
        """越过缝壁多远，换成度，好与豁口的边一并比较；缝壁距中心 0.385 m，西壁越往上越往外斜。"""
        points = shell.at(ways)
        wall = 0.385 + widen * (0.07 + 0.2 * np.maximum(points[:, 2] - 0.92, 0))
        return np.degrees(((points - shell.middle)[:, :2] @ toward - wall) / shell.radius)

    north = (305, 16, 13)
    halves = (
        lambda ways: np.minimum(gaping(ways, (279, 46, 33), north), -past(ways, 0)),
        lambda ways: np.minimum(gaping(ways, (300, 50, 35), north), past(ways, 1)),
    )
    for index, keep in enumerate(halves):
        hollow(shell, "M1", keep, 0.26)
        crackle(shell, np.random.default_rng(77 + index), 6 - 4 * index, 4, 0.022, lambda ways, keep=keep: keep(ways) > 9)


# 沙滩的上缘几乎是一条直线，越往南越靠东；其西的崖脚不算作占地，否则连同陆地一起削成海
EDGE, LEAN = -12.5, -0.2267
SOUTH, END = -126.0, 120.0
ASHORE = np.r_[np.arange(-46, -26, 3.4), np.arange(-25.5, -3, 1.8), -2, 0]
TIDAL = np.r_[np.arange(0, 60, 4.0), np.arange(60, 116, 6.0)]
NORTHS = np.linspace(SOUTH, END, 63)


def sheet(norths, offsets, level):
    """沿沙滩铺一张网：offsets 为离沙滩上缘多远，level 由东、北求各点的海拔。"""
    east = EDGE + LEAN * norths[:, None] + offsets
    north = np.broadcast_to(norths[:, None], east.shape)
    points = np.column_stack([east.ravel(), north.ravel(), level(east, north).ravel()])
    at = np.arange(east.size).reshape(east.shape)
    a, b, c, d = at[:-1, :-1].ravel(), at[:-1, 1:].ravel(), at[1:, 1:].ravel(), at[1:, :-1].ravel()
    return points, np.vstack([np.column_stack([a, b, c]), np.column_stack([a, c, d])])


def drying(points):
    return points[:, 2] + 0.16 * ragged(points, (9, 22, 9), 2, seed=3)


def beach():
    # 两头的沙往下收进水里，引擎自己的岸线才接得上
    ends = np.clip(np.minimum(NORTHS - SOUTH, END - NORTHS) / 24, 0, 1)
    ends = (ends * ends * (3 - 2 * ends))[:, None]
    sinking = ends + (1 - ends) * np.exp(-TIDAL / 9)
    points, triangles = sheet(NORTHS, TIDAL, lambda east, north: np.maximum(DEEP, DEEP + (ground(east, north) - DEEP) * sinking))
    lay(points, triangles, "沙滩 · 湿沙", [("沙滩 · 半干的沙", lambda p: drying(p) - 0.85), ("沙滩 · 潮间的沙", lambda p: drying(p) - 0.2)])


def leafy(east, north):
    """灌丛处为正；滩上的暗处是阴影与漂木。"""
    return np.minimum(sample(COLOR_EAST, COLOR_NORTH, LEAFY, east, north), ground(east, north) - 2.0)


def cliff():
    """崖脚以上的一条：裸露的砂质崖面冲出沟槽，别处长着两三米高的灌丛。"""
    norths = np.linspace(SOUTH, END, 132)

    def level(east, north):
        up = ground(east, north)
        spots = np.stack([east, north, 0 * east], -1)
        scrub = np.clip(2 * leafy(east, north), 0, 1) * (1.5 + 2.4 * ragged(spots, 4.2, 2, seed=27))
        up = up + np.where(ASHORE < -1, np.maximum(scrub, np.clip(up - 2, 0, 1) * 0.5 * ragged(spots, (6, 2.6, 6), 2, seed=29)), 0)
        # 靠陆地的一边垂到地下，与引擎的地形之间不露缝
        up[:, 0] = ground(east, north)[:, 0] - 2
        return up

    points, triangles = sheet(norths, ASHORE, level)
    bare = lambda p: ragged(p, (5, 5, 3), 2, seed=23) - 0.1
    sandy = lambda p: 2.4 + 0.5 * ragged(p, 3, 2, seed=25) - ground(p[:, 0], p[:, 1])
    lay(points, triangles, "岸上 · 赭黄的崖面", [("岸上 · 干沙", sandy), ("岸上 · 灌丛", lambda p: leafy(p[:, 0], p[:, 1])), ("岸上 · 灰褐的崖面", bare)])


for make in (boulders, broken, beach, cliff):
    make()
starts = np.cumsum([0, *(len(points) for points, *_ in pieces)])
points, normals = (np.vstack([piece[k] for piece in pieces]) for k in (0, 3))
triangles = np.vstack([piece[1] + start for piece, start in zip(pieces, starts)])
kinds = np.concatenate([piece[2] for piece in pieces])
paint(points, triangles, normals, kinds, PALETTE)

if __name__ == "__main__":
    print("· 三角形", len(triangles), "最高", round(points[triangles, 2].max(), 3), "最低", round(points[triangles, 2].min(), 3), "件", len(pieces))
    export_model("moeraki-boulders", "莫埃拉基圆石", points[:, 2].max())
