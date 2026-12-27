"""第一只见川桥梁：格间与跨度按公布的 32 + 112 + 32 米，其余尺寸由照片求得。原点在主跨正中，z = 0 为河面。"""

from math import cos, radians, sin

from bridge import beam
from landmark_blender import Part, export_model, material
from mathutils import Vector

# 桥轴由正东逆时针转过的角度；线路朝东北上坡
AXIS, GRADE = radians(50.86), 0.0116
PANEL, HALF = 8, 7
# 主跨正中：上弦的标高，上下弦的高差；拱的矢高
TOP, CROWN, RISE = 26.77, 4.94, 18.45
# 边跨的上下弦高差，由主墩往岸上数；末两处被树遮住，是推测
SIDE = (14.6, 9.0, 5.9, 4.6)
# 主桁在上弦处离桥轴的距离；往下每深 1 米向外张开多少
SPREAD, BATTER = 3.25, 0.14
# 轨道偏向西北；轨枕面高出上弦的中线
TRACK, SLEEPER = 0.3, 0.6

steel = material("淡紫色的钢", (0.46, 0.42, 0.54))
concrete = material("混凝土", (0.34, 0.33, 0.30))
wood = material("枕木", (0.075, 0.06, 0.05))
rail = material("钢轨", (0.22, 0.18, 0.15))


def spot(x, y, z):
    """桥轴上 x（向东北）、y（向西北）处。"""
    return Vector((x * cos(AXIS) - y * sin(AXIS), x * sin(AXIS) + y * cos(AXIS), z))


ACROSS, ALONG = spot(0, 1, 0), spot(1, 0, 0)
ENDS = range(-HALF - 4, HALF + 5)


def level(x):
    return TOP + GRADE * x


def drop(k):
    """第 k 格处上下弦的高差，k 由正中数起。"""
    beyond = abs(k) - HALF
    return CROWN + RISE * (k / HALF) ** 2 if beyond <= 0 else SIDE[beyond - 1]


def upper(k, side):
    return spot(k * PANEL, side * SPREAD, level(k * PANEL))


def lower(k, side):
    deep = drop(k)
    return spot(k * PANEL, side * (SPREAD + BATTER * deep), level(k * PANEL) - deep)


trusses, bracing, floor = Part(), Part(), Part()
for side in (-1, 1):
    beam(trusses, upper(ENDS[0], side), upper(ENDS[-1], side), 0.45, 0.62, ACROSS)
    for k in ENDS:
        beam(trusses, upper(k, side), lower(k, side), 0.42, 0.5, ACROSS)
        # 上弦节点往下的连接板
        gusset = upper(k, side) - Vector((0, 0, 0.6))
        beam(trusses, gusset - ALONG * 0.6, gusset + ALONG * 0.6, 0.4, 0.8, ACROSS)
    for k in ENDS[:-1]:
        beam(trusses, lower(k, side), lower(k + 1, side), 0.5, 0.75, ACROSS)
        # 主跨的斜杆由墩顶往跨中落下，边跨的由墩顶往岸边落下
        falls = 0 <= k + HALF < HALF or k >= HALF
        ends = (upper(k, side), lower(k + 1, side)) if falls else (lower(k, side), upper(k + 1, side))
        beam(trusses, *ends, 0.36, 0.42, ACROSS)

for k in ENDS:
    # 桥面下的横梁
    beam(floor, upper(k, -1) - Vector((0, 0, 0.5)), upper(k, 1) - Vector((0, 0, 0.5)), 0.35, 1.2, ALONG)
    beam(bracing, lower(k, -1), lower(k, 1), 0.35, 0.4, ALONG)
    # 高的几处分成上下两层，中间有一道横撑
    tiers = 2 if drop(k) > 13 else 1
    for tier in range(tiers):
        high, low = [[upper(k, s).lerp(lower(k, s), share / tiers) for s in (-1, 1)] for share in (tier, tier + 1)]
        if tier:
            beam(bracing, *high, 0.3, 0.35, ALONG)
        beam(bracing, high[0], low[1], 0.09, 0.09, ALONG)
        beam(bracing, high[1], low[0], 0.09, 0.09, ALONG)
for k in ENDS[:-1]:
    for side in (-1, 1):
        beam(bracing, lower(k, side), lower(k + 1, -side), 0.22, 0.2, Vector((0, 0, 1)))

# —— 轨道：枕木直接搁在纵梁上，两端伸到岸上 ——
sleepers, rails = Part(), Part()
SHORE = 97


def lay(part, x0, x1, y, middle, width, depth):
    beam(part, spot(x0, y, level(x0) + middle), spot(x1, y, level(x1) + middle), width, depth, ACROSS)


for side in (-1, 1):
    lay(floor, -88, 88, TRACK + side * 0.75, 0, 0.3, 0.8)
    lay(rails, -SHORE, SHORE, TRACK + side * 0.567, SLEEPER + 0.075, 0.07, 0.15)
count = round(2 * SHORE / 0.6)
for i in range(count + 1):
    x = -SHORE + 2 * SHORE * i / count
    beam(sleepers, spot(x, TRACK - 1.2, level(x) + SLEEPER - 0.1), spot(x, TRACK + 1.2, level(x) + SLEEPER - 0.1), 0.2, 0.2, ALONG)

# —— 桥墩与桥台 ——
piers = Part()
for end in (-1, 1):
    foot = level(end * 56) - drop(HALF) + 0.5
    piers.block(spot(end * 56, 0, 0).to_2d(), ALONG.to_2d(), 7.4, 15.6, -3, foot)
    seat = level(end * 88) - SIDE[-1] - 0.4
    piers.block(spot(end * 90, 0, 0).to_2d(), ALONG.to_2d(), 6, 9.4, 8, seat)
    piers.block(spot(end * 93, 0, 0).to_2d(), ALONG.to_2d(), 8, 5, 8, level(end * 89) + SLEEPER - 0.25)

trusses.build("主桁", steel)
bracing.build("横撑与平联", steel)
floor.build("横梁与纵梁", steel)
sleepers.build("枕木", wood)
rails.build("钢轨", rail)
piers.build("桥墩与桥台", concrete)
export_model("tadami-daiichi-bridge", "第一只见川桥梁", 28.65)
