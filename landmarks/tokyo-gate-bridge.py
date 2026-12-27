"""东京门大桥：跨度与最高处取自公布的资料，标高由照片与点云求得。原点在主桥正中，z = 0 为海面。"""

import json
from math import cos, pi, radians, sin
from pathlib import Path

from bridge import Line, beam, column, posts, strip, sweep
from landmark_blender import Part, export_model, material
from mathutils import Vector

DECK = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf8"))["deck"]
line = Line(DECK["line"])
MIDDLE = 1486.5

# 主桥：桥轴由正东逆时针转过的角度；主墩离正中的距离、一格的长度、主桁离桥轴的距离
AXIS = radians(41.4)
TOWER, PANEL, TRUSS = 220, 16, 11.97
MAIN = 396
# 各处节点的标高：墩顶、上弦的末端、主墩与端墩上的下弦
TOP, LOW_TOP, FOOT, END = 85.93, 71.0, 20.4, 32.7
# 桥面中央的分隔带偏在桥轴的一侧，另一侧多一条步道
OFFSET = -1.9
BOTTOM = -3.0

steel = material("浅蓝灰的钢", (0.43, 0.475, 0.54))
girder = material("引桥的箱梁", (0.40, 0.445, 0.51))
concrete = material("混凝土", (0.36, 0.35, 0.325))
asphalt = material("路面", (0.09, 0.09, 0.09))
paint = material("标线", (0.5, 0.5, 0.5))
paving = material("步道", (0.36, 0.34, 0.31))
rail = material("栏杆", (0.42, 0.42, 0.41))
pole = material("灯杆", (0.3, 0.3, 0.3))
strips = material("沿桥的线状灯", (0.7, 0.7, 0.7))
panel = material("昇降塔的白板", (0.68, 0.69, 0.68))
glass = material("昇降塔的玻璃", (0.08, 0.10, 0.11))


def spot(x, y, z):
    """桥轴上 x（向东北）、y（向西北）处。"""
    return Vector((x * cos(AXIS) - y * sin(AXIS), x * sin(AXIS) + y * cos(AXIS), z))


ACROSS = spot(0, 1, 0)


def road(x):
    return line.at(MIDDLE + x).z


# —— 主桥的两片主桁 ——
chords, webs, bracing = Part(), Part(), Part()
for end in (-1, 1):

    def deck(u):
        return end * (TOWER + u), road(end * (TOWER + u)) - 1.7

    def upper(k):
        """上弦各点：墩顶以外一格一格斜落到桥面，墩顶以内缓缓降低。"""
        u = k * PANEL
        if k >= 0:
            fall = u / (3 * PANEL)
            return end * (TOWER + u), TOP + fall * (deck(3 * PANEL)[1] - TOP)
        return end * (TOWER + u), TOP + u / (9 * PANEL) * (TOP - LOW_TOP)

    def lower(k):
        """下弦各点：墩顶以外升向端墩，以内斜升到桥面。"""
        u = k * PANEL
        if k >= 0:
            return end * (TOWER + u), FOOT + u / 160 * (END - FOOT)
        return end * (TOWER + u), FOOT - u / 48 * (deck(-48)[1] - FOOT)

    for side in (-1, 1):

        def member(a, b, width, depth, part=webs):
            beam(part, spot(a[0], side * TRUSS, a[1]), spot(b[0], side * TRUSS, b[1]), width, depth, ACROSS)

        at = lambda k: deck(k * PANEL)
        member(upper(0), at(3), 1.1, 1.5, chords)
        member(upper(0), upper(-9), 1.1, 1.5, chords)
        member(upper(-9), at(-10), 1.1, 1.4, chords)
        member(lower(0), lower(10), 1.3, 1.9, chords)
        member(lower(10), at(11), 1.2, 1.6, chords)
        member(lower(0), at(-3), 1.3, 1.9, chords)
        member(at(0), upper(0), 1.1, 1.4)
        for k in (*range(-9, 0), 1, 2):
            member(at(k), upper(k), 0.9, 1.0)
        for a, b in ((0, 1), (1, 2), (0, -1), (-1, -2), *((-k - 1, -k) for k in range(2, 9))):
            member(at(a), upper(b), 0.9, 1.0)
        for k in range(-2, 11):
            member(at(k), lower(k), 1.0, 1.4 if k in (0, 10) else 1.0)
        for a, b in (*((k, k + 1) for k in range(10)), (0, -1), (-1, -2)):
            member(at(a), lower(b), 0.9, 1.0)

    def tie(a, b, width, depth, flip=1, part=bracing):
        beam(part, spot(a[0], flip * TRUSS, a[1]), spot(b[0], -flip * TRUSS, b[1]), width, depth, (0, 0, 1))

    for k in (*range(-9, 1), 1):
        tie(upper(k), upper(k), 1.0, 0.9, part=webs)
    for k in range(-2, 11):
        tie(lower(k), lower(k), 1.2, 0.9)
    for k in range(-2, 10):
        tie(lower(k), lower(k + 1), 0.6, 0.6, 1 if k % 2 else -1)
    for k in (0, 1, 2, 3, 9, 10):
        for flip in (-1, 1):
            tie(lower(k), at(k), 0.7, 0.7, flip)
chords.build("弦杆", steel)
webs.build("腹杆与上横撑", steel)
bracing.build("下横撑与平联", steel)

# —— 桥面 ——
JOINTS = MIDDLE - MAIN, MIDDLE + MAIN
LIFTS = MIDDLE - 727, MIDDLE + 892
RAMPS = MIDDLE - 1361, MIDDLE + 1330
WIDE = TRUSS + 0.6 - OFFSET, -(TRUSS + 0.6 + OFFSET)

body = Part()
sweep(body, line, *JOINTS, [(WIDE[0], -0.05), (WIDE[1], -0.05), (WIDE[1], -3.4), (WIDE[0], -3.4)])
sweep(
    body,
    line,
    MIDDLE - 172,
    MIDDLE + 172,
    [(WIDE[0], -3.3), (WIDE[1], -3.3), (WIDE[1], -3.4), (WIDE[1] + 3.4, -5.3), (WIDE[0] - 3.4, -5.3), (WIDE[0], -3.4)],
)
# 主桥两侧斜面朝外的宽护板
for t, out in ((WIDE[0], 1), (WIDE[1], -1)):
    ring = [(t - out * 1.7, 1.15), (t - out * 1.45, 1.15), (t - out * 0.1, 0.1), (t - out * 0.1, -0.05), (t - out * 1.7, -0.05)]
    sweep(body, line, *JOINTS, ring if out < 0 else ring[::-1])
body.build("主桥的桥面梁", steel)

spans = Part()


def box(left, right, depth, start, end):
    """挑出桥面板的箱梁。"""
    middle = (left + right) / 2
    ring = [(left, -0.05), (right, -0.05), (right, -1.0), (middle - 6.2, -1.5), (middle - 5.6, -depth), (middle + 5.6, -depth), (middle + 6.2, -1.5), (left, -1.0)]
    sweep(spans, line, start, end, ring)


NARROW = 9.3, -9.3
BROAD = 13.0, -9.3
MP4, MP1 = MIDDLE + MAIN, MIDDLE - MAIN
box(*NARROW, 3.2, RAMPS[0], LIFTS[0])
box(*BROAD, 5.0, LIFTS[0], MP1)
box(*BROAD, 5.0, MP4, LIFTS[1])
box(*NARROW, 3.2, LIFTS[1], RAMPS[1])
spans.build("引桥的箱梁", girder)

ends = Part()
for start, end in ((0, RAMPS[0]), (RAMPS[1], line.length)):
    sweep(ends, line, start, end, [(9.3, -0.05), (-9.3, -0.05), (-9.3, "=1"), (9.3, "=1")])
ends.build("桥头的路堤", concrete)

surface, marks, walk = Part(), Part(), Part()
strip(surface, line, 0, line.length, 8.75, -8.75, 0)
for t in (-8.1, -0.95, 0.95, 8.1):
    strip(marks, line, 0, line.length, t + 0.08, t - 0.08, 0.04)
for i in range(int(line.length / 10)):
    for t in (-4.5, 4.5):
        strip(marks, line, 10 * i + 2, 10 * i + 7, t + 0.08, t - 0.08, 0.04)
strip(walk, line, *LIFTS, 12.8, 9.2, 0.15)
surface.build("路面", asphalt)
marks.build("标线", paint)
walk.build("步道", paving)

curbs, bars = Part(), Part()


def curb(start, end, left, right, high):
    sweep(curbs, line, start, end, [(left, high), (right, high), (right, -0.05), (left, -0.05)])


def fence(start, end, t, low, highs):
    """混凝土座上的两道横杆。"""
    for dz in highs:
        sweep(bars, line, start, end, [(t + 0.07, dz + 0.07), (t - 0.07, dz + 0.07), (t - 0.07, dz - 0.07), (t + 0.07, dz - 0.07)])
    posts(bars, line, start, end, 4, t, low, highs[-1], 0.16)


curb(0, line.length, 0.3, -0.3, 0.35)
fence(0, line.length, 0, 0.35, (0.65, 0.95))
curb(0, line.length, -8.75, -9.25, 0.35)
fence(0, JOINTS[0], -9.1, 0.35, (0.7, 1.05))
fence(JOINTS[1], line.length, -9.1, 0.35, (0.7, 1.05))
for start, end in ((0, LIFTS[0]), (LIFTS[1], line.length)):
    curb(start, end, 9.25, 8.75, 0.35)
    fence(start, end, 9.1, 0.35, (0.7, 1.05))
curb(*LIFTS, 9.2, 8.75, 0.35)
fence(*LIFTS, 8.97, 0.35, (0.7, 1.05))
for start, end in ((LIFTS[0], JOINTS[0]), (JOINTS[1], LIFTS[1])):
    # 弯道内侧随路面的横坡略低
    curb(start, end, 13.0, 12.8, 0.85)
curbs.build("路缘与护栏座", concrete)
bars.build("护栏", rail)

glow = Part()
for t, out in ((WIDE[0], 1), (WIDE[1], -1)):
    ring = [(t + 0.12, -0.15), (t - 0.12, -0.15), (t - 0.12, -0.4), (t + 0.12, -0.4)]
    sweep(glow, line, *JOINTS, ring)
for t in (13.0, -9.3):
    ring = [(t + 0.12, -0.15), (t - 0.12, -0.15), (t - 0.12, -0.4), (t + 0.12, -0.4)]
    sweep(glow, line, LIFTS[0], JOINTS[0], ring)
    sweep(glow, line, JOINTS[1], LIFTS[1], ring)
glow.build("沿桥的线状灯", strips)

# —— 桥墩 ——
piers = Part()
ahead = spot(1, 0, 0)
for end in (-1, 1):
    x = end * TOWER
    for y in (-9.45, 9.45):
        column(piers, spot(x, y, 0), ahead, (10.5, 11.5), (10.5, 11.5), BOTTOM, 17.6, 1.4)
    column(piers, spot(x, 0, 0), ahead, (6.5, 8), (6.5, 8), BOTTOM, 15.6)
    for y in (-TRUSS, TRUSS):
        column(piers, spot(x, y, 0), ahead, (4, 2.6), (2.6, 1.8), 17.6, 19.6)
    x = end * (TOWER + 160)
    for y in (-8, 9.2):
        column(piers, spot(x, y, 0), ahead, (6.2, 6.8), (6.2, 6.8), BOTTOM, 30.2, 0.6)
    column(piers, spot(x, 0.6, 0), ahead, (3, 11), (3, 11), BOTTOM, 10.9)
    for y in (-TRUSS, TRUSS):
        column(piers, spot(x, y, 0), ahead, (3, 2.2), (2.2, 1.6), 30.2, 31.9)
piers.build("主桥的桥墩", concrete)

piers = Part()


def pier(a, depth, t, foot):
    """引桥的墩：上端放宽，托住箱梁。"""
    s = MIDDLE + a
    top = line.at(s, t)
    high = top.z - depth - 0.35
    knee = max(foot + 1, high - 4)
    toward = line.toward(s)
    column(piers, top, toward, (4.6, 8.4), (4.6, 8.4), foot, knee, 0.8)
    column(piers, top, toward, (4.6, 8.4), (4.6, 10.6), knee, high - 1.4, 0.8)
    column(piers, top, toward, (4.6, 10.6), (4.6, 10.6), high - 1.4, high, 0.8)
    for side in (-3.4, 3.4):
        column(piers, line.at(s, t + side), toward, (1.6, 1.6), (1.6, 1.6), high, high + 0.4)


SEA = (-501, -611, 518.5, 641, 763.5)
for a in SEA:
    pier(a, 5.0, 1.85, BOTTOM)
WEST, EAST = (-801, -875.5), tuple(961 + 74 * i for i in range(5))
for a in (*WEST, *(-945 - 69.5 * i for i in range(6)), *EAST):
    pier(a, 3.2, 0, 1.0)
# 昇降塔旁的墩，一侧挑出，托住步道的末端
for a, depth in ((-721, 5.0), (886, 5.0)):
    pier(a, depth, 1.85, 1.0)
    s = MIDDLE + a
    z = line.at(s).z - depth - 0.35
    for low, high, near, far in ((z - 3.2, z - 1.4, 6.6, 9.6), (z - 1.4, z, 6.6, 13.4)):
        column(piers, line.at(s, (near + far) / 2), line.toward(s), (4.6, far - near), (4.6, far - near), low, high)
piers.build("引桥的桥墩", concrete)

# —— 路灯的灯杆 ——
lamps = Part()
LAMPS = DECK["lamps"]
s = LAMPS["firstM"]
while s < line.length:
    if not LAMPS["darkM"][0] < s < LAMPS["darkM"][1]:
        foot, arm = line.at(s), LAMPS["armM"]
        lamps.tube(foot, foot + Vector((0, 0, LAMPS["heightM"] + 0.1)), 0.11, 6)
        left, right = line.at(s, arm + 0.3, LAMPS["heightM"] + 0.1), line.at(s, -arm - 0.3, LAMPS["heightM"] + 0.1)
        beam(lamps, left, right, 0.16, 0.12, (0, 0, 1))
        for t in (-arm, arm):
            lamps.block(line.at(s, t).to_2d(), line.toward(s), 0.8, 0.3, foot.z + LAMPS["heightM"] + 0.02, foot.z + LAMPS["heightM"] + 0.2)
    s += LAMPS["everyM"]
lamps.build("灯杆", pole)

# —— 两座昇降塔：朝西北的一半是玻璃，顶面斜切 ——
white, clear, frames = Part(), Part(), Part()
RADIUS, FACES = 5.1, 40


def lift(center, top, slope, facing, s):
    """slope 为顶面往桥中央一侧升高多少，facing 为玻璃所对的方向（由正东逆时针，弧度）。"""
    inward = (Vector((0, 0)) - Vector(center)).normalized()

    def rim(a, r=RADIUS):
        x, y = r * cos(a), r * sin(a)
        return Vector((center[0] + x, center[1] + y, top - slope * (1 - (x * inward.x + y * inward.y) / RADIUS) / 2))

    for i in range(FACES):
        a, b = 2 * pi * i / FACES, 2 * pi * (i + 1) / FACES
        turned = abs((0.5 * (a + b) - facing + pi) % (2 * pi) - pi)
        part = clear if turned < pi / 2 else white
        high = [rim(a), rim(b)]
        k = len(part.v)
        crown = [p - Vector((0, 0, 1.2)) for p in high]
        part.v.extend([Vector((p.x, p.y, 1.0)) for p in high] + [crown[1], crown[0]])
        part.face(k, k + 1, k + 2, k + 3)
        # 顶上一圈白色的檐，内侧看得见斜切的顶面
        k = len(white.v)
        inner = [rim(a, RADIUS - 0.5), rim(b, RADIUS - 0.5)]
        white.v.extend([crown[0], crown[1], high[1], high[0], inner[1], inner[0]])
        white.face(k, k + 1, k + 2, k + 3)
        white.face(k + 3, k + 2, k + 4, k + 5)
        if turned < pi / 2:
            beam(frames, (high[0].x, high[0].y, 1), crown[0], 0.14, 0.14, (cos(a), sin(a), 0))
    roof = [rim(2 * pi * i / FACES, RADIUS - 0.4) - Vector((0, 0, 0.6)) for i in range(FACES)]
    k = len(clear.v)
    clear.v.extend(roof)
    clear.face(*range(k, k + FACES))
    z = 4.0
    while z < top - slope - 1.5:
        for i in range(FACES):
            a, b = 2 * pi * i / FACES, 2 * pi * (i + 1) / FACES
            if abs((0.5 * (a + b) - facing + pi) % (2 * pi) - pi) < pi / 2:
                p, q = rim(a, RADIUS + 0.03), rim(b, RADIUS + 0.03)
                beam(frames, (p.x, p.y, z), (q.x, q.y, z), 0.1, 0.22, (cos(a), sin(a), 0))
        z += 2.6
    # 通往步道的短桥
    gate = line.at(s, 12.9)
    beam(white, (*center, gate.z - 0.4), gate - Vector((0, 0, 0.4)), 4.2, 0.8, (-inward.y, inward.x, 0))


lift((-577.4, -448.5), 45.0, 4.5, radians(147), MIDDLE - 721)
lift((569.4, 664.6), 40.0, 4.5, radians(147), MIDDLE + 886)
white.build("昇降塔的白板", panel)
clear.build("昇降塔的玻璃", glass)
frames.build("昇降塔的窗框", panel)

export_model("tokyo-gate-bridge", "东京门大桥", 120)
