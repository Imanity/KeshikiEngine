"""克莱斯勒大厦 · Tamatamatori · CC BY 4.0。米制模型，以塔轴地面为原点。"""

from itertools import pairwise
from math import cos, pi, sin, tau

import bpy
from mathutils import Vector

from landmark_blender import Part, export_model, material

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()

# 建筑坐标 +X 顺 42 街指向东河，+Y 顺列克星敦大道朝上城。
# 减去鹰饰的角部后，四座连拱沿各自的立面中线向方尖柱收拢。
masonry, cap, steel, rims, glass, needle, birds, trim = [Part() for _ in range(8)]
up = Vector((0, 0, 1))
X = Vector((1, 0, 0))
Y = Vector((0, 1, 0))


def panel(part, pts, outside):
    k = len(part.v)
    part.v.extend(pts)
    ids = list(range(k, k + len(pts)))
    if (pts[1] - pts[0]).cross(pts[-1] - pts[0]).dot(outside) < 0:
        ids.reverse()
    part.face(*ids)


def extrude(part, ring, lower, upper):
    # 俯视逆时针，保留台基不对称转角和两侧采光井。
    n = len(ring)
    k = len(part.v)
    for z in (lower, upper):
        part.v.extend(Vector((x, y, z)) for x, y in ring)
    part.face(*reversed(range(k, k + n)))
    part.face(*range(k + n, k + 2 * n))
    for j in range(n):
        a = k + j
        b = k + (j + 1) % n
        part.face(a, b, b + n, a + n)


def block(part, a, b, c, d, low, high):
    extrude(part, [(a, c), (b, c), (b, d), (a, d)], low, high)


def centered(part, w, d, low, high):
    block(part, -w, w, -d, d, low, high)


def base():
    lot = [(-32, -32), (20, -32), (31.8, 20), (31.8, 31), (-32, 31)]
    extrude(cap, lot, -2, 3.7)
    extrude(masonry, lot, 3.7, 15)
    # 东、西两侧只在裙房以上开天井；两翼沿街逐层退进。
    north = [(-32, 12.2), (29, 12.2), (31.8, 21), (31.8, 31), (-32, 31)]
    south = [(-32, -32), (20, -32), (24, -13.5), (-32, -13.5)]
    for side in [north, south]:
        extrude(masonry, side, 15, 50)
        extrude(cap, side, 49.7, 50.5)
    for extent in [
        (-30, 30, 12.2, 28, 50.5, 57),
        (-30, 20.6, -29, -13.5, 50.5, 57),
        (-26.5, 26, 12.2, 25, 57, 70),
        (-26.5, 21, -26, -13.5, 57, 70),
        (-23.5, 23, 12.2, 22.3, 70, 80),
        (-23.5, 21, -23, -13.5, 70, 80),
    ]:
        a, b, c, d, lo, hi = extent
        block(masonry, a, b, c, d, lo, hi)
        block(cap, a - 0.13, b + 0.13, c - 0.13, d + 0.13, hi - 0.6, hi)
    centered(masonry, 14.35, 19.9, 79.9, 91.5)
    centered(cap, 14.55, 20.05, 88.8, 90.7)
    centered(masonry, 14.3, 17.45, 15, 188.8)
    centered(cap, 14.5, 17.65, 188.3, 189.2)
    for j in range(4):
        side = Vector((cos(j * pi / 2), sin(j * pi / 2), 0))
        front = side.cross(up)
        d, w = (17.45, 14.3) if j % 2 == 0 else (14.3, 17.45)
        # 连续竖向窗间柱和深色水平窗带，在两个边角留出折线墙面。
        for sign in [-1, 1]:
            for offset in (2.2, 6.3, 8.6):
                a = side * offset * sign + front * (d + 0.03)
                masonry.tube(a + up * 91.5, a + up * 199.6, 0.215, 6)
        for k in range(3):
            for x in (-6, 0, 6):
                p = side * x + front * (d + 0.11) + up * (190 + k * 3.1)
                panel(
                    glass,
                    [p + side * a + up * b for a, b in [(-1.93, 0), (1.93, 0), (1.93, 2), (-1.93, 2)]],
                    front,
                )
        for floor in range(29):
            z = 92.2 + floor * 3.3
            for a, b in [(-w + 0.35, -8.8), (8.8, w - 0.35), (-7.5, -4.7), (-1.9, 1.9), (4.7, 7.5)]:
                q = front * (d + 0.06)
                n = round((b - a) / 1.8)
                for j in range(n):
                    panel(
                        glass,
                        [
                            q + side * (a + (b - a) * (j + t) / n) + up * (z + h)
                            for t, h in [(0.045, 0), (0.955, 0), (0.955, 2.06), (0.045, 2.06)]
                        ],
                        front,
                    )
        for sign in [-1, 1]:
            q = side * sign * 13.9 + front * (19.8 if j % 2 == 0 else 13.9)
            if j % 2 == 0:
                v = (front + sign * side).normalized()
                cap.tube(q + up * 89, q + v * 3.2 + up * 90.3, 0.55, 8)
                cap.tube(q + up * 90.7, q + v * 3.15 + up * 90.4, 0.29, 8)
    # 临街裙房逐层调整开窗范围，平台顶与天井不铺窗。
    for sign in (-1, 1):
        for low, high, y, lo, hi in [
            (4, 15, 31 if sign == 1 else 32, -31.3, 31 if sign == 1 else 18.9),
            (15, 50, 31 if sign == 1 else 32, -31.3, 31 if sign == 1 else 18.9),
            (50.5, 57, 28 if sign == 1 else 29, -29, 29 if sign == 1 else 20),
            (57, 70, 25 if sign == 1 else 26, -26, 25 if sign == 1 else 20),
            (70, 80, 22.3 if sign == 1 else 23, -23, 22 if sign == 1 else 20),
            (80, 89, 19.9, -14, 14),
        ]:
            floors = round((high - low) / 3.3)
            bays = round((hi - lo) / 2.6)
            for j in range(floors):
                z = low + (high - low) * j / floors + 0.61
                for i in range(bays):
                    x = lo + (hi - lo) * (i + 0.5) / bays
                    if z < 10 and sign < 0 and abs(x) < 6:
                        continue
                    panel(
                        glass,
                        [
                            Vector((x + a, (y + 0.035) * sign, z + b))
                            for a, b in [(-0.77, 0), (0.77, 0), (0.77, 2), (-0.77, 2)]
                        ],
                        sign * Y,
                    )

    # 两翼侧墙和内凹天井的开窗，东面临街墙随用地边线斜收。
    def bays(p0, p1, lo, hi, n, h):
        a, b = Vector((*p0, 0)), Vector((*p1, 0))
        front = (b - a).cross(up).normalized()
        for floor in range(h):
            z = lo + 0.55 + (hi - lo) * floor / h
            for j in range(n):
                panel(
                    glass,
                    [
                        a.lerp(b, (j + x) / n) + up * (z + t) + front * 0.075
                        for x, t in [(0.17, 0), (0.83, 0), (0.83, 1.96), (0.17, 1.96)]
                    ],
                    front,
                )

    for p0, p1 in [
        ((-32, -13.5), (-32, -32)),
        ((-32, 31), (-32, 12.2)),
        ((20, -32), (24, -13.5)),
        ((29, 12.2), (31.8, 21)),
        ((31.8, 21), (31.8, 31)),
    ]:
        bays(p0, p1, 15, 50, round((Vector(p1) - Vector(p0)).length / 2.6), 11)
    for p0, p1 in [
        ((-32, 31), (-32, 6)),
        ((-32, -6), (-32, -32)),
        ((20, -32), (31.8, 20)),
        ((31.8, 20), (31.8, 31)),
    ]:
        bays(p0, p1, 4, 15, round((Vector(p1) - Vector(p0)).length / 2.6), 3)
    for sign in (-1, 1):
        a, b = (-13.5, 12.2) if sign > 0 else (12.2, -13.5)
        bays((sign * 14.3, a), (sign * 14.3, b), 15, 80, 10, 20)
        for x, y0, y1, lo, hi, rows in [
            (30 if sign > 0 else -30, 12.2, 28, 50.5, 57, 2),
            (20.6 if sign > 0 else -30, -29, -13.5, 50.5, 57, 2),
            (26 if sign > 0 else -26.5, 12.2, 25, 57, 70, 4),
            (21 if sign > 0 else -26.5, -26, -13.5, 57, 70, 4),
            (23 if sign > 0 else -23.5, 12.2, 22.3, 70, 80, 3),
            (21 if sign > 0 else -23.5, -23, -13.5, 70, 80, 3),
        ]:
            p0, p1 = (x, y0), (x, y1)
            bays(*((p0, p1) if sign > 0 else (p1, p0)), lo, hi, round((y1 - y0) / 2.6), rows)
    # 门洞、雨篷和竖框。
    for side, front, w in [(X, -Y, 6), (-Y, -X, 5.2)]:
        p = front * 32.04

        def portal(x, h, p=p, side=side):
            return p + side * x + up * h

        panel(glass, [portal(-w, 0), portal(w, 0), portal(w, 10), portal(-w, 10)], front)
        for x in range(-5, 6):
            trim.tube(portal(x, 0.1), portal(x, 10), 0.12, 5)
        panel(cap, [portal(-w, 4), portal(w, 4), portal(w, 4) + front * 2, portal(-w, 4) + front * 2], up)


def eagle(at, forward):
    # 卷起的喙与流线型头颈共用椭圆截面，两侧向后拉出短翅。
    lateral = up.cross(forward)
    rings = [
        (-0.5, -1.4, 0.95, 1.55),
        (0.52, -0.95, 0.83, 1.32),
        (1.8, -0.2, 0.67, 0.9),
        (2.52, 0.26, 0.57, 0.63),
        (2.97, 0.32, 0.39, 0.42),
        (3.43, 0.31, 0.19, 0.22),
        (3.51, -0.19, 0.065, 0.09),
    ]
    n = 10
    for j, (x, z, w, h) in enumerate(rings):
        k = len(birds.v)
        for i in range(n):
            t = tau * i / n
            birds.v.append(at + forward * x + up * (z + h * sin(t)) + lateral * (w * cos(t)))
        if not j:
            birds.face(*reversed(range(k, k + n)))
        else:
            for i in range(n):
                a, b = k + i, k + (i + 1) % n
                birds.face(a - n, b - n, b, a, smooth=True)
    birds.face(*range(k, k + n))
    for s in [-1, 1]:
        p = at + forward * 2.35 + up * 0.2 + lateral * (0.5 * s)
        for j in range(3):
            q = at - forward * 0.3 + lateral * (s * (1.0 + j * 0.35)) - up * (0.45 * j)
            rims.tube(q, p - up * (0.25 * j), 0.15, 5)


def shoulders():
    for j in range(2):
        dx, dy = (14.35, 9.6) if j else (9.6, 17.55)
        centered(masonry, dx, dy, 189.2, 199.7)
        centered(cap, dx + 0.16, dy + 0.14, 199.7, 200.05)
    for sx in [-1, 1]:
        for sy in [-1, 1]:
            eagle(Vector((sx * 9.3, sy * 17.45, 199.65)), sy * Y)
            eagle(Vector((sx * 14.3, sy * 9.35, 199.65)), sx * X)
    centered(masonry, 10.4, 10.4, 192, 217)


# 每层的半宽、拱顶标高、拱高和每面三角窗数。前后两条弧在同一立面内
# 组成一排放射窗；朝塔心退进的弧面与相邻立面交在对角线。
TIERS = [
    (10.75, 236.0, 14.3, 9),
    (9.52, 243.6, 12.7, 7),
    (8.12, 251.4, 11.2, 5),
    (6.44, 259.3, 9.8, 4),
    (4.18, 268.1, 9.45, 3),
    (2.4, 277.4, 9.22, 1),
    (1.24, 287.9, 10.4, 1),
]


def crown(side, front, depth):
    def q(x, d, z):
        return side * x + front * d + up * z

    def arc(r, peak, h, x):
        return peak - h * (1 - max(0, 1 - (x / r) ** 2) ** 0.5)

    def window(row, r, top, floor):
        # 同一列用相同切点拼接上下弧。窗洞在中间收尖，玻璃后退 42 cm，留下可投影的侧壁。
        n = len(row) - 1
        mid = n // 2
        low = [q(x, r, floor(x)) for x in row]
        high = [q(x, r, top(x)) for x in row]
        split = low.copy()
        for j in range(2, n - 1):
            t = (min(j, n - j) - 1) / (mid - 1)
            split[j] = low[j].lerp(high[j], 0.81 * t)
        recess = front * 0.42
        for j in range(n):
            panel(steel, [split[j], split[j + 1], high[j + 1], high[j]], front)
            if j == 0 or j == n - 1:
                continue
            pts = [low[j], low[j + 1]]
            if j + 1 < n - 1:
                pts.append(split[j + 1])
            if j > 1:
                pts.append(split[j])
            panel(glass, [a - recess for a in pts], front)
            for a, b in [(low[j], low[j + 1]), (split[j + 1], split[j])]:
                panel(rims, [a, b, b - recess, a - recess], (b - a).cross(-front))
            rims.tube(split[j], split[j + 1], 0.091, 4, False)
        for j in range(n + 1):
            if j in (0, 1, n - 1) or j % 2 == 0:
                trim.tube(split[j], high[j], 0.043, 4, False)

    # 四面砖墙的半圆额头，最外圈套上金属拱框。
    width = 6.85

    def attic(x):
        return arc(width, 228.45, width, x)

    for a, b in pairwise([width * sin(pi * (i / 32 - 0.5)) for i in range(33)]):
        panel(
            masonry,
            [q(a, depth, 199.7), q(b, depth, 199.7), q(b, depth, attic(b)), q(a, depth, attic(a))],
            front,
        )
        panel(
            steel,
            [q(a, depth, attic(a)), q(b, depth, attic(b)), q(b, 10.75, attic(b)), q(a, 10.75, attic(a))],
            up,
        )
        rims.tube(q(a, depth, attic(a)), q(b, depth, attic(b)), 0.12, 5, False)
    for sign in [-1, 1]:
        x = sign * width
        panel(
            masonry,
            [q(x, depth, 199.7), q(x, 10.75, 199.7), q(x, 10.75, 221.6), q(x, depth, 221.6)],
            side * sign,
        )
        for dx in [0, 0.42, 0.84]:
            steel.tube(q(x, depth - dx, 199.75), q(x, depth - dx, 221.6), 0.21, 6)
    for sign in (-1, 1):
        for k in range(6):
            a, b = sign * 7.65, sign * 9.84
            z = 201 + k * 3.15
            panel(glass, [q(x, 10.82, y) for x, y in [(a, z), (b, z), (b, z + 1.9), (a, z + 1.9)]], front)
    for level in range(8):
        z = 200.7 + level * 3.15
        for x in (-4, 0, 4):
            half = 1.47 if x == 0 else 0.85
            high = z + 1.91
            if high < attic(x + half):
                panel(
                    glass,
                    [
                        q(x + u, depth + 0.05, h)
                        for u, h in [(-half, z), (half, z), (half, high), (-half, high)]
                    ],
                    front,
                )
    for level, (r, peak, h, count) in enumerate(TIERS):
        if level:
            w0, z0, h0, _ = TIERS[level - 1]
        else:
            w0, z0, h0 = width, 228.45, width

        def top(x, r=r, peak=peak, h=h):
            return arc(r, peak, h, x)

        def floor(x, w=w0, z=z0, h=h0):
            return arc(w, z, h, max(-w, min(x, w)))

        # 退台的弧形弦线决定了相邻拱带的交点。
        step = 6 if count >= 4 else 10 if count == 3 else 20
        n = step * count
        breaks = [sin(pi * (i / n - 0.5)) * r for i in range(n + 1)]
        if level == 0:
            for a, b in pairwise(breaks):
                panel(masonry, [q(a, r, 199.7), q(b, r, 199.7), q(b, r, floor(b)), q(a, r, floor(a))], front)
        for a, b in pairwise(breaks):
            # 交叉筒拱的两翼在 x=±d 接合。
            c = TIERS[level + 1][0] if level + 1 < len(TIERS) else 0.65
            left, right = q(a, r, top(a)), q(b, r, top(b))
            backA, backB = q(a, max(c, abs(a)), top(a)), q(b, max(c, abs(b)), top(b))
            pts = [left, right]
            if (backB - right).length > 1e-5:
                pts.append(backB)
            if (backA - left).length > 1e-5:
                pts.append(backA)
            panel(steel, pts, up)
            rims.tube(left, right, 0.13 if level < 5 else 0.085, 4, False)
        for i in range(count):
            window(breaks[i * step : (i + 1) * step + 1], r, top, floor)


base()
shoulders()
for s, f, d in [(X, -Y, 14.8), (Y, X, 14.35), (-X, Y, 14.8), (-Y, -X, 14.35)]:
    crown(s, f, d)
needle.shell(
    [
        (1.1, 277),
        (0.91, 284),
        (0.87, 287.7),
        (0.79, 288.3),
        (0.57, 295),
        (0.45, 301),
        (0.29, 309),
        (0.18, 315),
        (0.08, 318.9),
    ],
    20,
)
for i in range(14):
    z = 288 + i * 1.88
    r = 0.88 - 0.024 * (z - 288)
    needle.hoop(r, z, 0.14, 0.09, 16)
for z, w in [(267.95, 4.1), (277.15, 2.3)]:
    for u in [X, Y, -X, -Y]:
        v = up.cross(u)
        a = u * w + up * z
        b = a + u * 1.58
        rims.tube(a, b, 0.09, 5)
        trim.tube(b - v * 1.55, b + v * 1.55, 0.05, 4)
        trim.tube(b, a - up * 1.1, 0.065, 4)
        for h in (-1.32, 0, 1.32):
            trim.tube(b + v * h, b + v * h + up * 1.85, 0.047, 4)

# GLB 的节点名按 A/B/C 排序，网页依序读出玻璃、砖石、金属三段。
for part, name, rgb in [
    (masonry, "B Limestone and brick", (0.65, 0.57, 0.45)),
    (cap, "B Spandrels and cornices", (0.24, 0.2, 0.18)),
    (steel, "C Terraced vaults", (0.60, 0.66, 0.72)),
    (rims, "C Nirosta frames", (0.87, 0.9, 0.89)),
    (glass, "A Windows", (0.035, 0.066, 0.105)),
    (needle, "C Vertex", (0.59, 0.65, 0.68)),
    (birds, "C Eight eagles", (0.49, 0.53, 0.54)),
    (trim, "D Thin flutes and aerials", (0.067, 0.088, 0.104)),
]:
    part.build(name, material(name, rgb))
export_model("chrysler-building", "Chrysler Building", 318.9)
