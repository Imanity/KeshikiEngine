"""幣舞桥（第五代，1976 年）：桥长 124.0 米、34.5 + 54 + 34.5 米三跨、宽 33.8 米按公布的数字，其余由照片求得。

模型的 x 沿桥轴向南，y 向上游（东），z 为海拔；登记里的 yawDegrees 把它转到真北。
桥上「道东的四季」四尊铜像在 four_seasons.py。
"""

from math import cos, pi, radians, sin

import bpy
from bridge import Line, beam, column, strip, sweep
from four_seasons import SEASONS
from landmark_blender import Part, export_model, material
from mathutils import Vector

HALF, PIER = 62.0, 27.0
# 人行道的海拔：桥端、墩顶、跨中
END, TOP, CROWN = 4.38, 5.07, 5.19
# 人行道与车行道的分界；人行道的外缘；路面比人行道低多少
KERB, EDGE, DROP = 11.25, 16.9, 0.2
FEET = -3.0

steel = material("暗栗色的钢", (0.058, 0.034, 0.037))
iron = material("深褐色的栏杆与灯柱", (0.030, 0.024, 0.022))
granite = material("花岗石", (0.42, 0.40, 0.37))
joint = material("石缝", (0.12, 0.11, 0.10))
rough = material("粗面砌石", (0.24, 0.23, 0.21))
black = material("黑色石带", (0.030, 0.032, 0.036))
hollow = material("洞口", (0.012, 0.012, 0.012))
paving = material("人行道的石板", (0.25, 0.225, 0.20))
asphalt = material("路面", (0.075, 0.075, 0.075))
paint = material("标线", (0.62, 0.62, 0.60))
glow = material("灯笼", (0.75, 0.62, 0.45))
bronze = {
    "spring": material("「春」的青铜", (0.080, 0.088, 0.086)),
    "summer": material("「夏」的青铜", (0.082, 0.088, 0.077)),
    "autumn": material("「秋」的青铜", (0.080, 0.074, 0.062)),
    "winter": material("「冬」的铜绿", (0.068, 0.104, 0.092)),
}


def walk(x):
    """人行道的海拔：过桥端、墩顶与跨中的偶函数。"""
    s, p = (x / HALF) ** 2, (PIER / HALF) ** 2
    r = ((END - CROWN) - (TOP - CROWN) / p) / (1 - p)
    return CROWN + (END - CROWN - r) * s + r * s * s


def soffit(x):
    """箱梁底面的海拔：跨中高，往墩与桥台落下。"""
    x = abs(x)
    if x < PIER:
        return 3.42 - 1.27 * (x / PIER) ** 2
    return 3.16 - (1.01 * ((44.5 - x) / 17.5) ** 2 if x < 44.5 else 1.26 * ((x - 44.5) / 16.5) ** 2)


line = Line([(x, 0, walk(x)) for x in range(int(-HALF), int(HALF) + 1, 4)])
START, FINISH = 0, line.length


def slab(part, x0, x1, y0, y1, z0, z1):
    part.block(((x0 + x1) / 2, (y0 + y1) / 2), (1, 0), abs(y1 - y0), abs(x1 - x0), z0, z1)


def prism(part, outline, start, end):
    """把 outline 从 start 拉到 end：outline 为 Vector 的列表，由 end 一侧看逆时针。"""
    k, n = len(part.v), len(outline)
    part.v.extend(p + shift for shift in (Vector(start), Vector(end)) for p in outline)
    part.face(*range(k + n - 1, k - 1, -1))
    part.face(*range(k + n, k + 2 * n))
    for i in range(n):
        j = (i + 1) % n
        part.face(k + i, k + j, k + j + n, k + i + n)


# —— 桥面。Line 的 t 向左为正，朝南走时左手是东，正是 y ——
road, walks, marks, edges, girders = Part(), Part(), Part(), Part(), Part()


def crowned(t):
    """路面向两侧微微倾斜。"""
    return -DROP * (0.25 + 0.75 * abs(t) / KERB)


def lay(part, start, end, left, right, lift=0.0):
    first = len(part.v)
    strip(part, line, start, end, left, right, 0)
    for i in range(first, len(part.v), 2):
        part.v[i].z += crowned(left) + lift
        part.v[i + 1].z += crowned(right) + lift


lay(road, START, FINISH, KERB, 0)
lay(road, START, FINISH, 0, -KERB)
for t in (0.12, -0.38, KERB - 1.2, -KERB + 1.35):
    lay(marks, START, FINISH, t + 0.13, t - 0.02, 0.012)
for t, first in ((6.55, 11.0), (3.35, 11.0), (-4.05, 10.5), (-7.25, 10.5)):
    # 6 米的车道线，隔 9 米
    for i in range(8):
        lay(marks, first + 15 * i, min(first + 15 * i + 6, FINISH), t + 0.075, t - 0.075, 0.012)
for side in (-1, 1):
    inner, outer = side * (KERB + 0.2), side * EDGE
    strip(walks, line, START, FINISH, max(inner, outer), min(inner, outer), 0)
    a, b = sorted((side * KERB, inner))
    sweep(edges, line, START, FINISH, [(b, -DROP), (b, 0.005), (a, 0.005), (a, -DROP)])
    # 栏杆下的地覆，外面露出一道白边
    a, b = sorted((side * (EDGE - 0.1), side * (EDGE + 0.38)))
    sweep(edges, line, START, FINISH, [(b, -0.12), (b, 0.1), (a, 0.1), (a, -0.12)])
    # 挑檐：外缘的钢板，底面斜着收到箱梁
    ring = [(side * 13.5, -0.8), (side * 13.5, -0.22), (side * (EDGE + 0.34), -0.12), (side * (EDGE + 0.34), -0.42), (side * 15.5, -0.8)]
    sweep(girders, line, START + 0.8, FINISH - 0.8, ring if side < 0 else ring[::-1])
sweep(girders, line, START + 0.8, FINISH - 0.8, [(14, -0.8), (14, -0.4), (-14, -0.4), (-14, -0.8)])

# 箱梁。外侧两道的外面在 15.5 米处；里面几道看不清，根数与间距是推测
xs = [-61, -58, -55, -52, -49, -46, -43, -40, -37, -34, -31, -28.6, -PIER, -25.4, -22, -18, -14, -10, -5]
xs = [*xs, 0, *(-x for x in reversed(xs))]
for middle in (-13.6, -4.6, 4.6, 13.6):
    k = len(girders.v)
    for x in xs:
        low, high = soffit(x), walk(x) - 0.6
        girders.v.extend(Vector((x, middle + y, z)) for y, z in ((-1.9, high), (1.9, high), (1.9, low), (-1.9, low)))
    for i in range(len(xs) - 1):
        for a in range(4):
            b = (a + 1) % 4
            girders.face(k + 4 * i + a, k + 4 * i + 4 + a, k + 4 * i + 4 + b, k + 4 * i + b)
    girders.face(k, k + 1, k + 2, k + 3)
    last = len(girders.v) - 4
    girders.face(last + 3, last + 2, last + 1, last)

# —— 桥墩：粗石砌的基座浸在水里，开两个低拱；压顶石上立着贴石的柱子，往上接像座 ——
piers, copings, seams = Part(), Part(), Part()
LEDGE, COPING = 1.6, 2.04
ARCH, SPAN, RISE = 7.45, 4.7, 0.65
BACK = 17.77


def masonry(x):
    """基座的立面：两头抹角，底下挖去两个拱。"""
    face = [Vector((0, -18.0, FEET))]
    for middle in (-ARCH, ARCH):
        for i in range(13):
            t = -1 + i / 6
            face.append(Vector((0, middle + t * SPAN / 2, RISE * (1 - t * t))))
        face[-13:-13] = [Vector((0, middle - SPAN / 2, FEET))]
        face.append(Vector((0, middle + SPAN / 2, FEET)))
    face += [Vector((0, 18.0, FEET)), Vector((0, 18.0, LEDGE)), Vector((0, -18.0, LEDGE))]
    prism(piers, face, (x - 1.3, 0, 0), (x + 1.3, 0, 0))


def stones(part, x, y0, y1, half, courses, cuts):
    """砌石：courses 为自下而上各道缝的海拔，cuts 为各层竖缝的位置（顺桥向的比例）。"""
    for i, (low, high) in enumerate(zip(courses, courses[1:])):
        edges_ = [-1, *cuts[i % len(cuts)], 1]
        for a, b in zip(edges_, edges_[1:]):
            slab(part, x + a * half + 0.006, x + b * half - 0.006, y0, y1, low + 0.006, high - 0.006)


for end in (-1, 1):
    x = end * PIER
    masonry(x)
    column(copings, (x, 0), (1, 0), (3.1, 36.66), (3.1, 36.66), LEDGE, COPING, cut=0.45)
    top = walk(x)
    for side in (-1, 1):
        inner, outer = side * 15.4, side * BACK
        # 桥面以下的柱子
        a, b = sorted((inner, outer))
        slab(seams, x - 0.6, x + 0.6, a + 0.015, b - 0.015, COPING, top - 0.1)
        heights = [COPING + (top - 0.12 - COPING) * i / 5 for i in range(6)]
        stones(copings, x, a, b, 0.615, heights, ((), (0.0,)))
        # 像座：基座石、三层砌石、出一点头的大石与压顶
        a, b = sorted((side * 16.885, outer))
        slab(seams, x - 0.558, x + 0.558, a + 0.015, b - 0.015, top - 0.1, top + 1.82)
        stones(copings, x, a, b, 0.573, [top + h for h in (0.32, 0.66, 1.0, 1.31)], ((0.1,), (-0.25,)))
        stones(copings, x, a, b, 0.585, [top + h for h in (1.31, 1.665, 1.83)], ((-0.45, 0.4), ()))
        a, b = sorted((side * 16.8, side * 17.3))
        slab(copings, x - 0.66, x + 0.66, a, b, top - 0.05, top + 0.32)
        # 临人行道一面右上角的铭牌
        slab(edges, x + side * 0.42 - 0.055, x + side * 0.42 + 0.055, *sorted((side * 16.885, side * 16.872)), top + 1.42, top + 1.62)

# —— 四季的像。人像面朝 -y：东侧的两尊正好朝桥内，西侧的转过半圈 ——
# (南北哪座墩, 上下游哪一侧, 连铜底座的总高, 向自己的左侧转过多少度, 由像座中央往后挪多少)
STATUES = {
    "spring": (-1, -1, 2.35, 11, 0.06),
    "summer": (1, -1, 2.33, 2, 0.03),
    "autumn": (1, 1, 2.37, -6.5, 0.03),
    "winter": (-1, 1, 2.50, -4, -0.02),
}
NAMES = {"spring": "春", "summer": "夏", "autumn": "秋", "winter": "冬"}
for key, (end, side, height, turn, back) in STATUES.items():
    (v, f, normals), (base, sides) = SEASONS[key](height, 12500)
    at = Vector((end * PIER, side * (17.30 + back), walk(PIER) + 1.825))
    c, s = side * cos(radians(turn)), side * sin(radians(turn))
    facing = lambda points: [Vector((x * c - y * s, x * s + y * c, z)) for x, y, z in points.tolist()]
    figure, stand = Part(), Part()
    figure.v = [at + p for p in facing(v)]
    for face in f:
        figure.face(*map(int, face), smooth=True)
    stand.v = [at + p for p in facing(base)]
    for face in sides:
        stand.face(*map(int, face), smooth=len(face) < 5)
    built = figure.build(f"四季的像「{NAMES[key]}」", bronze[key])
    # 精简前的法线，保住五官与布褶
    built.data.normals_split_custom_set_from_vertices(facing(normals))
    stand.build(f"「{NAMES[key]}」的底座", bronze[key])

# —— 栏杆：立柱之间每格三个米字加方框 ——
rails = Part()
RAIL, HIGH = 17.03, 1.26


def bar(start, end, wide, deep, sides=4):
    """扁铁：只要四个长边的面；细的只留前后两面。"""
    start, end = Vector(start), Vector(end)
    ahead = (end - start).normalized()
    out = Vector((0, 1, 0))
    up = ahead.cross(out)
    k = len(rails.v)
    for p in (start, end):
        for a, b in ((-1, 1), (-1, -1), (1, -1), (1, 1)):
            rails.v.append(p + out * (a * deep / 2) + up * (b * wide / 2))
    for i in range(0, 4, 4 // sides):
        j = (i + 1) % 4
        rails.face(k + j, k + j + 4, k + i + 4, k + i)


def bay(x0, x1, y, modules):
    at = lambda x, z: (x, y, walk(x) + z)
    bar(at(x0, HIGH - 0.045), at(x1, HIGH - 0.045), 0.09, 0.13)
    bar(at(x0, 1.09), at(x1, 1.09), 0.035, 0.05)
    bar(at(x0, 0.17), at(x1, 0.17), 0.05, 0.05)
    a, b = x0 + 0.1, x1 - 0.1
    for z in (0.32, 0.63, 0.94):
        bar(at(x0, z), at(x1, z), 0.032, 0.035)
    wide = (b - a) / modules
    for i in range(modules):
        l, r = a + wide * i + 0.03, a + wide * (i + 1) - 0.03
        m, s = (l + r) / 2, (r - l) / 4.6
        for x in (l, r, m):
            bar(at(x, 0.32), at(x, 0.94), 0.028, 0.03)
        bar(at(l, 0.32), at(r, 0.94), 0.028, 0.025, 2)
        bar(at(l, 0.94), at(r, 0.32), 0.028, 0.025, 2)
        for z in (0.5, 0.76):
            bar(at(m - s, z), at(m + s, z), 0.024, 0.028, 2)


for side in (-1, 1):
    y = side * RAIL
    for x0, x1 in ((-61.75, -PIER - 0.6), (-PIER + 0.6, PIER - 0.6), (PIER + 0.6, 61.75)):
        # 贴着像座的半格只有一个花纹
        ends = [x0 + (0.62 if x0 > -60 else 0), x1 - (0.62 if x1 < 60 else 0)]
        count = round((ends[1] - ends[0]) / 1.84)
        stops = [ends[0] + (ends[1] - ends[0]) * i / count for i in range(count + 1)]
        for a, b in zip(stops, stops[1:]):
            bay(a, b, y, 3)
        for a, b in ((x0, ends[0]), (ends[1], x1)):
            if b - a > 0.1:
                bay(a, b, y, 1)
        for x in {x0, *stops, x1}:
            rails.block((x, y), (1, 0), 0.12, 0.12, walk(x) + 0.08, walk(x) + HIGH - 0.02)

# —— 灯柱：桥上的横臂横着桥，两头各一盏六角灯笼；桥头的多一盏在正中 ——
lanterns = Part()
LAMPS, ARM = (-50.2, -27.05, -0.65, 26.4, 50.2), 1.24
ACROSS, ALONG, UP = Vector((0, 1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))


def ringed(part, middle, profile, n=6):
    """绕 middle 的六角或圆的回转体，profile 为 (半径, 高度)，由下往上。"""
    k = len(part.v)
    for r, z in profile:
        part.v.extend(Vector((middle[0] + r * cos(2 * pi * i / n), middle[1] + r * sin(2 * pi * i / n), middle[2] + z)) for i in range(n))
    for t in range(len(profile) - 1):
        for i in range(n):
            j = (i + 1) % n
            part.face(k + t * n + i, k + t * n + j, k + (t + 1) * n + j, k + (t + 1) * n + i, smooth=n > 6)
    part.face(*range(k + n - 1, k - 1, -1))
    part.face(*range(len(part.v) - n, len(part.v)))


def lantern(at):
    """六角灯笼，at 为灯座的底，总高 0.93 米。"""
    ringed(rails, at, ((0.04, 0), (0.05, 0.05), (0.12, 0.1), (0.12, 0.13)))
    ringed(lanterns, at, ((0.115, 0.13), (0.17, 0.57)))
    ringed(rails, at, ((0.22, 0.57), (0.22, 0.6), (0.08, 0.77), (0.03, 0.82), (0.008, 0.93)))
    for i in range(6):
        out = Vector((cos(pi * i / 3), sin(pi * i / 3), 0))
        beam(rails, at + out * 0.12 + UP * 0.13, at + out * 0.175 + UP * 0.57, 0.022, 0.022, out)


for x in LAMPS:
    for side in (-1, 1):
        foot = Vector((x, side * 11.96, walk(x)))
        ringed(rails, foot, ((0.2, 0), (0.2, 0.12), (0.125, 0.2), (0.12, 5.75), (0.075, 5.85), (0.07, 7.75), (0.03, 7.95), (0.008, 8.15)), 8)
        beam(rails, foot + ACROSS * -ARM + UP * 7.63, foot + ACROSS * ARM + UP * 7.63, 0.06, 0.07, ALONG)
        for way in (-1, 1):
            lantern(foot + ACROSS * (way * ARM) + UP * 7.67)
            # 横臂下的涡卷，简化成几段
            curl = [(0.06, 7.3), (0.32, 7.32), (0.55, 7.42), (0.72, 7.6)]
            for (a, low), (b, high) in zip(curl, curl[1:]):
                beam(rails, foot + ACROSS * (way * a) + UP * low, foot + ACROSS * (way * b) + UP * high, 0.03, 0.03, ALONG)
            beam(rails, foot + ACROSS * (way * 0.3) + UP * 7.34, foot + ACROSS * (way * 0.42) + UP * 7.6, 0.03, 0.03, ALONG)

# 北端桥头的三灯灯柱
for side in (-1, 1):
    foot = Vector((-66.65, side * 11.6, END))
    ringed(rails, foot, ((0.2, 0), (0.2, 0.1), (0.13, 0.16), (0.12, 2.28), (0.085, 2.36), (0.07, 5.55)), 8)
    lantern(foot + UP * 5.55)
    beam(rails, foot + ACROSS * -0.61 + UP * 3.62, foot + ACROSS * 0.61 + UP * 3.62, 0.03, 0.03, ALONG)
    for way in (-1, 1):
        arc = [(0.06, 4.6), (0.3, 4.68), (0.47, 4.86), (0.55, 5.03), (0.87, 5.05)]
        for (a, low), (b, high) in zip(arc, arc[1:]):
            beam(rails, foot + ACROSS * (way * a) + UP * low, foot + ACROSS * (way * b) + UP * high, 0.06, 0.05, ALONG)
        for t in (0.18, 0.32, 0.44):
            beam(rails, foot + ACROSS * (way * 0.08) + UP * (4.75 + t), foot + ACROSS * (way * t) + UP * (4.62 + t), 0.02, 0.02, ALONG)
        hang = foot + ACROSS * (way * 0.87)
        ringed(rails, hang + UP * 4.72, ((0.02, 0), (0.05, 0.08), (0.05, 0.36)))
        lantern(hang + UP * 5.08)

# 南端桥头的灯柱：顶上一个圆环，两盏灯之下停着海鸥
gulls = Part()
for side in (-1, 1):
    foot = Vector((67.1, side * 12, END))
    ringed(rails, foot, ((0.2, 0), (0.2, 0.12), (0.13, 0.2), (0.12, 7.3), (0.05, 7.42), (0.035, 8.75)), 8)
    hoop = [foot + ACROSS * (0.15 * sin(pi * i / 5)) + UP * (8.9 - 0.15 * cos(pi * i / 5)) for i in range(10)]
    for i, at in enumerate(hoop):
        beam(rails, at, hoop[(i + 1) % 10], 0.03, 0.03, ALONG)
    beam(rails, foot + ACROSS * -0.33 + UP * 8.42, foot + ACROSS * 0.33 + UP * 8.42, 0.025, 0.025, ALONG)
    for way in (-1, 1):
        arc = [(0.1, 7.36), (0.4, 7.4), (0.68, 7.56), (0.86, 7.72), (1, 7.74)]
        for (a, low), (b, high) in zip(arc, arc[1:]):
            beam(rails, foot + ACROSS * (way * a) + UP * low, foot + ACROSS * (way * b) + UP * high, 0.06, 0.05, ALONG)
        lantern(foot + ACROSS * way + UP * 7.76)
        body = foot + ACROSS * (way * 0.36) + UP * 7.04
        beam(gulls, body - ALONG * 0.2, body + ALONG * 0.2, 0.09, 0.08, UP)
        for wing in (-1, 1):
            tip = body + ACROSS * (wing * 0.3) + UP * 0.2
            prism(gulls, [body - ALONG * 0.1, body + ALONG * 0.1, tip], (0, 0, 0), (0, 0, 0.02))

# —— 桥端接到地面的引道：地形在河岸边落得早，不补便露出箱梁的端面 ——
def approach(part, y0, y1, profile):
    """接上桥面的一段，profile 为 (x, 两侧的海拔, 正中再高出多少)。"""
    k, last = len(part.v), len(profile) - 1
    for x, z, crown in profile:
        middle = (x, (y0 + y1) / 2, z + crown)
        part.v.extend(Vector(p) for p in ((x, y0, z), middle, (x, y1, z), (x, y1, z - 1.5), (x, y0, z - 1.5)))
    for i in range(last):
        for a in range(5):
            b = (a + 1) % 5
            part.face(k + 5 * i + a, k + 5 * i + 5 + a, k + 5 * i + 5 + b, k + 5 * i + b)
    part.face(*range(k, k + 5))
    part.face(*range(k + 5 * last + 4, k + 5 * last - 1, -1))


for end, level in ((1, 4.3), (-1, 4.46)):
    # 末尾没入地面。由北往南给出，各面才朝外
    ramp = lambda low, crown: [(end * 62, low, crown), (end * 74, level, 0), (end * 80, level - 0.3, 0)][::end]
    approach(road, -KERB, KERB, ramp(END - DROP, 0.75 * DROP))
    for side in (-1, 1):
        approach(walks, *sorted((side * KERB, side * EDGE)), ramp(END, 0))

# —— 桥台与四角的方尖碑 ——
belts, holes = Part(), Part()


def tapered(part, x, y, profile):
    """方锥台一节节叠上去：(边长, 海拔)。"""
    for (a, low), (b, high) in zip(profile, profile[1:]):
        if high > low:
            column(part, (x, y), (1, 0), (a, a), (b, b), low, high)


def obelisk(x, y, ground):
    """方尖碑：各层的宽与海拔由北岸近处的一张照片反投。"""
    slab(copings, x - 1.37, x + 1.37, y - 1.37, y + 1.37, ground - 0.1, 4.85)
    tapered(copings, x, y, ((1.05, 4.85), (1.05, 5.62), (1.95, 5.62), (1.95, 5.95), (1.16, 5.95), (1.16, 7.06)))
    tapered(belts, x, y, ((1.27, 7.06), (1.27, 7.41)))
    tapered(copings, x, y, ((1.1, 7.41), (0.95, 10.45), (0.86, 10.58), (0.61, 10.58), (0.61, 10.85), (0.02, 11.33)))
    for i in range(1, 6):
        # 碑身的横缝
        z = 7.41 + 0.53 * i
        wide = 1.1 - 0.15 * (z - 7.41) / 3.04 + 0.006
        slab(seams, x - wide / 2, x + wide / 2, y - wide / 2, y + wide / 2, z, z + 0.012)
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        # 四角的圆顶石墩
        post = (x + dx * 0.92, y + dy * 0.92)
        slab(copings, post[0] - 0.365, post[0] + 0.365, post[1] - 0.365, post[1] + 0.365, 4.85, 6.02)
        ringed(copings, (*post, 6.02), [*((0.33 * cos(t * pi / 10), 0.33 * sin(t * pi / 10)) for t in range(5)), (0.02, 0.33)], 12)
    for dx, dy in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        middle, along, out = Vector((x, y, 0)), Vector((-dy, dx, 0)), Vector((dx, dy, 0))
        shape = lambda outline: [middle + along * u + UP * z for u, z in outline]
        for t in (-0.105, 0.105):
            # 碑身每面两道竖槽
            beam(seams, middle + out * 0.547 + along * t + UP * 7.95, middle + out * 0.485 + along * t + UP * 10.35, 0.055, 0.012, along)
        # 由石墩之间斜着收上去的石板、正中的石匾、石墩之间的三角形石板与圆盘
        prism(copings, shape([(-0.88, 5.95), (0.88, 5.95), (0.88, 6.3), (0.58, 6.95), (-0.58, 6.95), (-0.88, 6.3)]), out * 0.5, out * 0.66)
        prism(copings, shape([(-0.28, 5.85), (0.28, 5.85), (0.28, 6.88), (-0.28, 6.88)]), out * 0.6, out * 1.04)
        prism(copings, shape([(-0.56, 4.85), (0.56, 4.85), (0.56, 5.03), (0, 5.38), (-0.56, 5.03)]), out * 0.5, out * 1.16)
        for t in (-0.42, 0, 0.42):
            disc = [(t + 0.1 * cos(pi * i / 6), 5.49 + 0.1 * sin(pi * i / 6)) for i in range(12)]
            prism(copings, shape(disc), out * 0.5, out * (0.62 if t else 0.7))


for end in (-1, 1):
    ground = END
    a, b = sorted((end * 61.0, end * 72.0))
    slab(piers, a, b, -19.35, 19.35, FEET, ground - DROP - 0.35)
    for side in (-1, 1):
        # 临河两角的平台与往岸上去的石栏
        y0, y1 = sorted((side * EDGE, side * 19.45))
        slab(copings, *sorted((end * 60.9, end * 72.0)), y0, y1, ground - 0.75, ground + 0.02)
        y0, y1 = sorted((side * 18.3, side * 19.0))
        slab(copings, *sorted((end * 64.8, end * 72.0)), y0, y1, ground, ground + 1.05)
        # 桥头下穿的通道，只画洞口
        x, y = end * 65.2, side * 19.35
        mouth = [(-1.6, 1.0), (1.6, 1.0), (1.6, 3.0), (1.1, 3.55), (-1.1, 3.55), (-1.6, 3.0)]
        outline = [Vector((x - side * u, 0, z)) for u, z in mouth]
        prism(holes, outline, (0, y - side * 0.3, 0), (0, y + side * 0.03, 0))

        obelisk(end * 63.42, side * 17.78, ground)

road.build("路面", asphalt)
walks.build("人行道", paving)
marks.build("标线", paint)
edges.build("地覆与路缘石", granite)
girders.build("箱梁与挑檐", steel)
piers.build("墩与桥台的砌石", rough)
copings.build("像座、方尖碑与压顶石", granite)
seams.build("石缝", joint)
belts.build("方尖碑的石带", black)
holes.build("桥头的通道", hollow)
rails.build("栏杆与灯柱", iron)
lanterns.build("灯笼", glow)
gulls.build("海鸥", material("白色的海鸥", (0.72, 0.72, 0.70)))
bpy.context.view_layer.update()
export_model("nusamai-bridge", "幣舞桥", 13.8)
