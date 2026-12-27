"""新仓山忠灵塔：混凝土的五重塔。各层尺寸由四张照片联合求解，标高从台基顶面算起；导出时再抬高台基的一段，原点在塔前的地面。"""

from math import cos, pi, sin

from landmark_blender import Part, export_model, material, outward, point

# 大门朝西南的富士山；四面依次为正面、东南、东北、西北
FRONT = 203.6
FACES = [FRONT, FRONT - 90, FRONT - 180, FRONT - 270]
# 台基顶面离地的高度，与台基的半宽
PLINTH, TERRACE = 1.10, 3.65
SUNK = -0.8
# 自下而上：檐的半宽、檐口正中与檐角的高度、塔身的半宽
ROOFS = [(4.387, 2.62, 3.025, 2.04), (4.040, 4.92, 5.343, 1.707), (3.678, 7.25, 7.633, 1.50), (3.358, 9.41, 9.807, 1.322), (3.176, 11.49, 11.900, 1.204)]
# 二层以上：平座的半宽与高度、上下两排墙板之间的横梁、上排墙板的顶
STOREYS = [(2.242, 3.674, 4.59, 4.75, 5.01), (2.022, 5.900, 6.79, 6.97, 7.24), (1.794, 8.100, 8.95, 9.14, 9.46), (1.673, 10.223, 11.11, 11.30, 11.61)]
# 檐口的椽距与各层每面的椽数
RAFTER_STEP, RAFTERS = 0.384, (19, 17, 15, 13, 13)

copper = material("铜板屋面", (0.076, 0.104, 0.090))
edge = material("屋面的侧缘", (0.050, 0.062, 0.056))
red = material("朱漆", (0.50, 0.040, 0.022))
maroon = material("门扇", (0.34, 0.022, 0.016))
plaster = material("白墙", (0.70, 0.67, 0.60))
white = material("白漆", (0.78, 0.77, 0.74))
gold = material("门框的黄漆", (0.55, 0.27, 0.03))
shutter = material("绿色连子窗", (0.025, 0.075, 0.062))
concrete = material("混凝土", (0.255, 0.245, 0.21))
bronze = material("相轮", (0.052, 0.064, 0.058))
stone = material("覆钵", (0.17, 0.17, 0.135))
black = material("通风口", (0.02, 0.02, 0.02))


def at(face, right, ahead, z):
    """正对着 face 一面看：向右 right、离塔轴 ahead、高 z。"""
    return outward(face - 90) * right + outward(face) * ahead + point(0, 0, z)


def finish(part, name, tone):
    """标高从台基顶面换到地面。"""
    lift = point(0, 0, PLINTH)
    part.v = [v + lift for v in part.v]
    part.build(name, tone)


def quad(part, *corners, smooth=False):
    k = len(part.v)
    part.v.extend(corners)
    part.face(*range(k, k + 4), smooth=smooth)


def panel(part, face, left, right, low, high, ahead):
    """贴在墙面上的一块板，只有正面。"""
    quad(part, at(face, left, ahead, low), at(face, right, ahead, low), at(face, right, ahead, high), at(face, left, ahead, high))


def bar(part, face, left, right, low, high, ahead, depth):
    """突出墙面的横梁或立柱，外表面离塔轴 ahead。"""
    middle = at(face, (left + right) / 2, ahead - depth / 2, 0)
    part.block(middle, outward(face), right - left, depth, low, high)


def sheet(part, face, across, rows, place, under=False):
    """一面坡：place(s, t) 给出 (离塔轴, 高度)，s 从左 -1 到右 1，t 从檐口 0 到里 1；两侧以 45° 与邻面相接。"""
    k = len(part.v)
    for j in range(rows + 1):
        for i in range(across + 1):
            s = -1 + 2 * i / across
            ahead, z = place(s, j / rows)
            part.v.append(at(face, s * ahead, ahead, z))
    for j in range(rows):
        for i in range(across):
            a = k + j * (across + 1) + i
            loop = (a, a + 1, a + across + 2, a + across + 1)
            part.face(*(reversed(loop) if under else loop), smooth=True)


def beam(part, points, side, thick, tall):
    """沿折线的方木，points 为顶面的中线；不封两端。"""
    k = len(part.v)
    for p in points:
        for across, drop in ((-1, 0), (-1, tall), (1, tall), (1, 0)):
            part.v.append(p + side * (across * thick / 2) - point(0, 0, drop))
    for n in range(len(points) - 1):
        a, b = k + 4 * n, k + 4 * n + 4
        for i, j in ((0, 1), (1, 2), (2, 3)):
            part.face(a + i, b + i, b + j, a + j)


tiles, fascia, soffit, rafters, tips, bells = (Part() for _ in range(6))


def roof(level):
    """一层屋檐：微凹的坡面、翘起的檐角、檐下的白板与平行的椽、四角的角梁与风铎。"""
    half, eave, corner, body = ROOFS[level]
    inner, top = (STOREYS[level][0] - 0.02, STOREYS[level][1] - 0.10) if level < 4 else (0.50, 12.62)
    wall = eave + 0.34

    def lift(s):
        return (corner - eave) * abs(s) ** 5

    def slope(s, t):
        return half + (inner - half) * t, eave + lift(s) * (1 - t) ** 2 + (top - eave) * t

    # 椽头比檐口退进一段，且只稍稍随檐角翘起，与屋面之间留出一道朱红的板
    end = half - 0.27

    def ceiling(s, t):
        return end + (body - end) * t, eave - 0.13 + 0.25 * lift(s) * (1 - t) ** 1.5 + (wall - eave + 0.13) * t

    def rim(inward, drop):
        return lambda s: (half - inward, eave + lift(s) - drop)

    for face in FACES:
        sheet(tiles, face, 28, 7, slope)
        for part, (a, b) in ((fascia, (rim(0.04, 0.13), rim(0, 0))), (fascia, (rim(0.12, 0.13), rim(0.04, 0.13))), (rafters, (lambda s: (end - 0.005, ceiling(s, 0)[1] - 0.05), rim(0.12, 0.13)))):
            sheet(part, face, 28, 1, lambda s, t, a=a, b=b: b(s) if t else a(s))
        sheet(soffit, face, 28, 4, ceiling, under=True)
        count = RAFTERS[level]
        for n in range(count):
            right = (n - (count - 1) / 2) * RAFTER_STEP
            # 椽在里端止于墙或角梁
            stop = max(body, abs(right) + 0.05)
            line = []
            for q in range(5):
                ahead = end + 0.02 + (stop - end - 0.02) * q / 4
                t = min(1, max(0, (end - ahead) / (end - body)))
                line.append(at(face, right, ahead, ceiling(min(1, abs(right) / ahead), t)[1]))
            beam(rafters, line, outward(face - 90), 0.06, 0.075)
            z = line[0].z
            panel(tips, face, right - 0.035, right + 0.035, z - 0.08, z + 0.005, end + 0.025)
        # 角梁沿对角线伸出，端头涂白
        toward = outward(face + 45)
        side = outward(face - 45)
        reach = (half - 0.05) * 2**0.5
        line = []
        for q in range(6):
            t = 1 - q / 5
            ahead = half - 0.13 + (body - half + 0.13) * t
            z = eave - 0.23 + lift(1) * (1 - t) ** 1.5 + (wall - eave + 0.23) * t
            line.append(toward * (min(reach, ahead * 2**0.5) if q < 5 else reach) + point(0, 0, z - 0.09 if q else wall))
        beam(rafters, line, side, 0.14, 0.24)
        head = line[-1]
        quad(tips, *(head + side * u + toward * 0.004 - point(0, 0, d) for u, d in ((-0.075, 0.25), (0.075, 0.25), (0.075, -0.005), (-0.075, -0.005))))
        hang = toward * (reach - 0.70) + point(0, 0, head.z - 0.32)
        ring = [(0.085, -0.20), (0.075, -0.17), (0.055, -0.05), (0.02, 0), (0.0, 0.06)]
        k = len(bells.v)
        for r, z in ring:
            bells.v.extend(hang + point(r, pi * i / 4, z) for i in range(8))
        for j in range(len(ring) - 1):
            for i in range(8):
                a, b = k + 8 * j + i, k + 8 * j + (i + 1) % 8
                bells.face(a, b, b + 8, a + 8, smooth=True)


for level in range(5):
    roof(level)
finish(tiles, "屋面", copper)
finish(fascia, "屋面的侧缘", edge)
finish(soffit, "檐下的白板", plaster)
finish(bells, "风铎", bronze)

frame, walls, leaves, trims, ends = (Part() for _ in range(5))


def box(part, half, low, high):
    part.block(point(0, 0, 0), outward(FRONT), 2 * half, 2 * half, low, high)


def pillars(half, low, high, r):
    for face in FACES:
        foot = at(face, half, half, 0)
        frame.tube(foot + point(0, 0, low), foot + point(0, 0, high), r, 12, cap=False)


def storey(level):
    """二层以上：平座、栏杆与塔身。正面与东南面开门，另两面只有白墙。"""
    deck, floor, low, high, top = STOREYS[level - 1]
    body, wall = ROOFS[level][3], ROOFS[level][1] + 0.36
    box(frame, body - 0.05, floor - 0.4, wall)
    pillars(body - 0.06, floor, wall, 0.11)
    box(frame, deck - 0.05, floor - 0.35, floor - 0.03)
    box(ends, deck, floor - 0.03, floor + 0.05)
    for face in FACES:
        bar(frame, face, -body, body, low, high, body + 0.03, 0.10)
        bar(frame, face, -body, body, top, wall, body + 0.03, 0.10)
        bar(frame, face, -body, body, floor, floor + 0.12, body + 0.03, 0.10)
        side = 0.90 * body
        if face in FACES[:2]:
            for sign in (-1, 1):
                near, far = sorted((sign * 0.37 * body, sign * side))
                panel(walls, face, near, far, floor + 0.12, low, body - 0.03)
                near, far = sorted((sign * 0.05, sign * side))
                panel(walls, face, near, far, high, top, body - 0.03)
            panel(leaves, face, -0.29 * body, 0.29 * body, floor + 0.12, low - 0.07, body - 0.03)
            bar(frame, face, -0.05, 0.05, high, top, body, 0.06)
        else:
            panel(walls, face, -side, side, floor + 0.12, low, body - 0.03)
            panel(walls, face, -side, side, high, top, body - 0.03)
        # 栏杆：三道横木在转角处伸出，角柱上有白色的铁件与圆头
        rail = deck - 0.07
        for z, thick in ((0.09, 0.055), (0.23, 0.045), (0.40, 0.05)):
            frame.tube(at(face, -rail - 0.13, rail, floor + z), at(face, rail + 0.13, rail, floor + z), thick / 2, 6)
        for n in range(1, 4):
            u = rail * (n / 2 - 1)
            bar(frame, face, u - 0.03, u + 0.03, floor + 0.05, floor + 0.38, rail + 0.02, 0.05)
        post = at(face, rail, rail, 0)
        frame.block(post, outward(face), 0.075, 0.075, floor + 0.05, floor + 0.42)
        for z in (0.11, 0.27):
            ends.block(post, outward(face), 0.092, 0.092, floor + z, floor + z + 0.085)
        ends.block(post, outward(face + 45), 0.045, 0.045, floor + 0.42, floor + 0.50)


for level in range(1, 5):
    storey(level)
# 顶层东北面的通风口
for n in range(14):
    u = (n - 6.5) * 0.043
    panel(trims, FACES[2], u - 0.012, u + 0.012, 11.38, 11.52, ROOFS[4][3] - 0.02)
finish(trims, "通风口", black)

# 底层：角柱之间分作三间，正面当中开门
body = ROOFS[0][3]
box(frame, body - 0.05, -0.1, 2.98)
pillars(body - 0.07, 0, 2.98, 0.13)
frames, blinds = Part(), Part()
for face in FACES:
    for low, high, proud in ((0, 0.17, 0.04), (1.08, 1.30, 0.03), (2.11, 2.31, 0.10), (2.60, 2.98, 0.03)):
        # 正面的下两道横木止于门边
        for left, right in ((-body, -0.66), (0.66, body)) if face == FRONT and high < 2 else ((-body, body),):
            bar(frame, face, left, right, low, high, body + proud, 0.12)
    for u in (-0.75, 0.75):
        bar(frame, face, u - 0.12, u + 0.12, 0, 2.60, body + 0.02, 0.10)
    bar(frame, face, -0.08, 0.08, 2.31, 2.60, body + 0.02, 0.10)
    for u, reach in ((-1.92, 0.24), (-0.75, 0.26), (0, 0.22), (0.75, 0.26), (1.92, 0.24)):
        bar(frame, face, u - reach, u + reach, 2.50, 2.62, body + 0.035, 0.10)
    for left, right in ((-1.81, -0.87), (-0.63, -0.08), (0.08, 0.63), (0.87, 1.81)):
        panel(walls, face, left, right, 2.31, 2.60, body - 0.03)
    for left, right in ((-1.81, -0.87), (0.87, 1.81)):
        panel(blinds if face == FRONT else walls, face, left, right, 1.30, 2.11, body - 0.03)
        panel(walls, face, left, right, 0.17, 1.08, body - 0.03)
    if face == FRONT:
        panel(leaves, face, -0.57, 0.57, 0.04, 1.98, body - 0.01)
        for left, right, low, high in ((-0.62, -0.57, 0, 2.03), (0.57, 0.62, 0, 2.03), (-0.62, 0.62, 1.98, 2.03)):
            bar(frames, face, left, right, low, high, body + 0.03, 0.08)
    else:
        panel(walls, face, -0.63, 0.63, 1.30, 2.11, body - 0.03)
        panel(walls, face, -0.63, 0.63, 0.17, 1.08, body - 0.03)
finish(frame, "梁柱与栏杆", red)
finish(rafters, "椽与角梁", red)
finish(walls, "墙板", plaster)
finish(leaves, "门扇", maroon)
finish(frames, "门框", gold)
finish(blinds, "连子窗", shutter)
finish(tips, "椽头", white)
finish(ends, "平座的白边与铁件", white)

# 台基：四面抹出方格的混凝土台，正面与东南面各有一道台阶，两侧是斜的挡墙
base = Part()
GROUND = -PLINTH
box(base, 2.30, SUNK, 0)
box(base, TERRACE - 0.08, GROUND + SUNK, -0.12)
box(base, TERRACE, -0.36, -0.10)
box(base, TERRACE, GROUND + SUNK, GROUND + 0.12)
for face in FACES:
    for u in (-TERRACE + 0.15, -2.4, 2.4, TERRACE - 0.15):
        bar(base, face, u - 0.15, u + 0.15, GROUND, -0.30, TERRACE, 0.12)
for face in FACES[:2]:
    for n in range(5):
        bar(base, face, -0.98, 0.98, GROUND + SUNK, -0.10 - 0.2 * n, TERRACE + 0.28 * n, 0.30)
    for u in (-1.09, 1.05):
        k = len(base.v)
        profile = [(TERRACE - 0.1, GROUND + SUNK), (TERRACE + 1.40, GROUND + SUNK), (TERRACE + 1.40, GROUND + 0.05), (TERRACE, -0.08), (TERRACE - 0.1, -0.08)]
        for x in (u - 0.09, u + 0.13):
            base.v.extend(at(face, x, ahead, z) for ahead, z in profile)
        m = len(profile)
        # 从右侧看去，外伸的方向在左
        base.face(*(k + i for i in range(m)))
        base.face(*(k + m + i for i in reversed(range(m))))
        for i in range(m):
            j = (i + 1) % m
            base.face(k + j, k + i, k + m + i, k + m + j)
finish(base, "台基", concrete)

# 相轮：露盘、覆钵、请花、九轮、水烟、龙车与宝珠
spire = Part()
spire.block(point(0, 0, 0), outward(FRONT), 1.0, 1.0, 12.58, 12.70)
spire.block(point(0, 0, 0), outward(FRONT), 0.84, 0.84, 12.70, 12.93)
spire.block(point(0, 0, 0), outward(FRONT), 0.90, 0.90, 12.93, 12.99)
spire.shell([(0.10, 13.18), (0.17, 13.20), (0.19, 13.27), (0.16, 13.31), (0.18, 13.35), (0.17, 13.38), (0, 13.38)], 16)
for i in range(8):
    # 请花的八片花瓣，向外翻卷
    a = 2 * pi * i / 8
    petal = []
    for r, z, w in ((0.16, 13.28, 0.055), (0.21, 13.42, 0.07), (0.30, 13.52, 0.05), (0.33, 13.50, 0.01)):
        middle, across = point(r, a, z), point(w, a + pi / 2, 0)
        petal.append((middle - across, middle + across))
    for (a0, a1), (b0, b1) in zip(petal, petal[1:]):
        quad(spire, a0, a1, b1, b0)
        quad(spire, b0, b1, a1, a0)
spire.tube((0, 0, 13.3), (0, 0, 17.75), 0.075, 12, cap=False)
for n in range(9):
    z, r = 13.91 + 0.315 * n, 0.312 - 0.0065 * n
    spire.shell([(r - 0.03, z - 0.085), (r, z - 0.085), (r - 0.005, z + 0.02), (r - 0.05, z + 0.085), (r - 0.12, z + 0.095), (r - 0.12, z + 0.08), (r - 0.06, z + 0.06), (r - 0.03, z)], 20, close=True)
    for i in range(4):
        spire.tube(point(0.06, pi * i / 2, z + 0.07), point(r - 0.10, pi * i / 2, z + 0.08), 0.022, 5, cap=False)
for i in range(4):
    # 水烟：四片透空的火焰形薄板
    a = pi * i / 2 + pi / 4
    out = [(0.08, 16.86), (0.27, 16.84), (0.275, 17.30), (0.25, 17.48), (0.17, 17.58), (0.08, 17.52)]
    for (r0, z0), (r1, z1) in zip(out, out[1:]):
        spire.tube(point(r0, a, z0), point(r1, a, z1), 0.012, 4, cap=False)
    for n in range(8):
        z = 16.92 + 0.075 * n
        spire.tube(point(0.07, a, z), point(0.265 if n < 6 else 0.22, a, z + 0.045), 0.008, 4, cap=False)
    for r in (0.13, 0.20):
        spire.tube(point(r, a, 16.86), point(r, a, 17.52), 0.008, 4, cap=False)
for low, high, r in ((17.68, 18.00, 0.125), (18.06, 18.42, 0.130)):
    spire.shell([(0.05, low - 0.04), (0.08, low), *((r * sin(pi * (0.22 + 0.68 * q / 6)), low + (high - low) * (1 - cos(pi * (0.22 + 0.68 * q / 6))) / 2) for q in range(7)), (0.03, high)], 16)
spire.tube((0, 0, 18.38), (0, 0, 18.50), 0.012, 5)
finish(spire, "相轮", bronze)
bowl = Part()
bowl.shell([(0.27, 12.99), (0.27, 13.04), *((0.26 * cos(q * pi / 12), 13.04 + 0.17 * sin(q * pi / 12)) for q in range(1, 5)), (0, 13.21)], 24)
finish(bowl, "覆钵", stone)

export_model("chureito-pagoda", "新仓山忠灵塔", 18.50 + PLINTH)
