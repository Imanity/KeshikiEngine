"""严岛神社大鸟居：柱距与总长取自国宝修理的公布值，其余由六张照片联合解出。

正面（+y）朝海，+x 为东北端。照片中的高度从露出的柱脚量起，那里低于平均海面 SAND 米。
"""

from math import cos, sin, tau

from landmark_blender import Part, export_model, material
from torii import beam, bowed, box, cap, loft, trunk

SAND = -0.5
SUNK = -2.5
# 潮水淹到的一截长着藻与牡蛎，发黑
TIDE = 1.15

red = material("丹涂", (0.50, 0.095, 0.035))
ochre = material("黄土涂的木口", (0.46, 0.33, 0.09))
bark = material("桧皮葺", (0.085, 0.060, 0.045))
copper = material("屋脊的铜板", (0.105, 0.060, 0.062))
black = material("黑漆", (0.020, 0.020, 0.024))
gold = material("金箔", (0.60, 0.42, 0.12))
wet = material("潮间带的柱脚", (0.065, 0.055, 0.035))


def up(z):
    return z + SAND


# 主柱：两棵弯曲的楠木，(x, y, 离沙面的高度, 半径)
WEST = [(-5.45, 0.10, 0.0, 1.20), (-5.42, 0.10, 0.5, 1.02), (-5.38, 0.10, TIDE, 0.93), (-5.35, 0.10, 2.1, 0.89), (-5.40, 0.08, 3.0, 0.83), (-5.44, 0.07, 3.9, 0.79), (-5.42, 0.03, 4.9, 0.75), (-5.37, 0.02, 5.9, 0.71), (-5.30, 0.04, 6.8, 0.68), (-5.23, 0.05, 7.7, 0.65), (-5.13, 0.05, 8.7, 0.59), (-5.06, 0.06, 9.7, 0.55), (-5.01, 0.08, 10.7, 0.54), (-4.95, 0.09, 13.0, 0.52)]
EAST = [(5.45, 0.0, 0.0, 1.28), (5.40, 0.0, 0.5, 1.08), (5.37, 0.0, TIDE, 0.96), (5.31, 0.03, 2.1, 0.87), (5.29, 0.0, 3.0, 0.87), (5.25, -0.02, 3.9, 0.87), (5.17, 0.0, 4.9, 0.85), (5.11, 0.04, 5.9, 0.80), (5.02, 0.08, 6.8, 0.78), (4.93, 0.10, 7.7, 0.72), (4.89, 0.09, 8.2, 0.63), (4.86, 0.09, 8.7, 0.55), (4.86, 0.10, 9.7, 0.53), (4.88, 0.10, 10.7, 0.51), (4.91, 0.10, 13.0, 0.50)]
# 袖柱：(脚的 x, y)，(顶的 x, y)
SLEEVES = [((-5.46, 4.73), (-5.52, 4.60)), ((-5.58, -4.62), (-5.52, -4.52)), ((5.44, 4.68), (5.42, 4.57)), ((5.33, -4.64), (5.24, -4.65))]
GIRTH = [(0.0, 0.86), (0.5, 0.66), (TIDE, 0.57), (2.5, 0.54), (4.5, 0.50), (8.2, 0.46)]


def sleeve_at(foot, top, z):
    t = z / 8.2
    return tuple(a + (b - a) * t for a, b in zip(foot, top))


pillars, feet = Part(), Part()
for rings in (WEST, EAST, *([(*sleeve_at(*sleeve, z), z, r) for z, r in GIRTH] for sleeve in SLEEVES)):
    x, y, _, r = rings[0]
    trunk(feet, [(x, y, SUNK, r)] + [(x, y, up(z), r) for x, y, z, r in rings if z <= TIDE])
    trunk(pillars, [(x, y, up(z), r) for x, y, z, r in rings if z >= TIDE])
feet.build("01 · 柱脚", wet)

ends = Part()


def rail(x, half, low, high):
    """袖柱与主柱之间的贯，两头的木口涂黄土，上覆一条盖板。"""
    box(pillars, (x - 0.18, x + 0.18), (-half, half), (up(low), up(high)))
    box(pillars, (x - 0.27, x + 0.27), (-half - 0.09, half + 0.09), (up(high), up(high + 0.12)))
    for side in (-1, 1):
        box(ends, (x - 0.18, x + 0.18), sorted((side * half, side * (half + 0.02))), (up(low), up(high)))


def wedge(at, along, z, length, width, low, drop):
    """楔子上斜盖的雨板：at 为柱面上的一点，along 为伸出的方向，z 为贯顶。"""
    (x, y), (dx, dy) = at, along
    place = lambda s, w, h: (x + dx * s - dy * w, y + dy * s + dx * w, up(h))
    loft(pillars, [[place(s, w, z + low + (drop if s < 0 else 0) + h) for w, h in ((-width, 0), (width, 0), (width, 0.09), (-width, 0.09))] for s in (-0.1, length)])
    loft(pillars, [[place(s, w, h) for w, h in ((-0.12, z), (0.12, z), (0.12, z + low), (-0.12, z + low))] for s in (-0.1, length - 0.1)])


def main_at(rings, z):
    for (x0, y0, z0, r0), (x1, y1, z1, r1) in zip(rings, rings[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            return tuple(a + (b - a) * t for a, b in zip((x0, y0, r0), (x1, y1, r1)))
    raise ValueError(z)


for side, rings, sleeves in ((-1, WEST, SLEEVES[:2]), (1, EAST, SLEEVES[2:])):
    for low, high in ((2.58, 3.29), (6.28, 7.02)):
        rail(side * 5.43, 5.67, low, high)
        lid = high + 0.12
        posts = [(*sleeve_at(*sleeve, lid), 0.50) for sleeve in sleeves] + [main_at(rings, lid)]
        for x, y, r in posts:
            for toward in (-1, 1):
                wedge((x, y + toward * r), (0, toward), lid, 0.52, 0.20, 0.17, 0.22)
    x, y, r = main_at(rings, 11.9)
    for toward in (-1, 1):
        wedge((x + toward * r, y), (toward, 0), 11.83, 0.72, 0.22, 0.10, 0.36)

lintel = bowed(10.77, 10.86, 2)
steps = [i / 8 for i in range(-8, 9)]
beam(pillars, lambda t: [(9.17 * t, y, up(lintel(t) + h)) for y, h in ((-0.18, 0), (0.18, 0), (0.18, 0.92), (-0.18, 0.92))], steps)
beam(pillars, lambda t: [(9.28 * t, y, up(lintel(t) + h)) for y, h in ((-0.27, 0.92), (0.27, 0.92), (0.27, 1.07), (-0.27, 1.07))], steps)
for side in (-1, 1):
    box(ends, sorted((side * 9.17, side * 9.19)), (-0.18, 0.18), (up(10.86), up(11.78)))
box(pillars, (-0.15, 0.15), (-0.15, 0.15), (up(11.7), up(13.5)))
for x in (-4.94, 4.92):
    trunk(pillars, [(x, 0.09, up(12.90), 0.74), (x, 0.09, up(13.00), 0.77), (x, 0.09, up(13.36), 0.77)], 40)

# 岛木与笠木：越靠上越长，端面因此向外斜
soffit, waist = bowed(13.32, 13.57, 3), bowed(14.13, 14.50, 3)
fine = [i / 16 for i in range(-16, 17)]


def shimaki(t):
    return [(9.17 * t, y, up(soffit(t))) for y in (-0.42, 0.42)] + [(9.50 * t, y, up(waist(t))) for y in (0.52, -0.52)]


def kasagi(t):
    return [(10.18 * t, y, up(waist(t))) for y in (-0.57, 0.57)] + [(10.42 * t, y, up(waist(t) + 0.70)) for y in (0.67, -0.67)]


beam(pillars, shimaki, fine)
beam(pillars, kasagi, fine)
for section in (shimaki, kasagi):
    for t in (-1, 1):
        face = section(t)
        loft(ends, [face, [(x + 0.02 * t, y, z) for x, y, z in face]])

# 屋面：葺材之下依次为黄土涂的檐板与丹涂的底板
crown, eave = bowed(15.20, 16.18, 3), bowed(14.56, 15.30, 2.6)


def slab(over, reach, end, top, thick):
    """盖在屋架上的一层：reach 为檐口离中线多远，end 为檐角与屋脊处的半长，top、thick 为比屋面低多少与厚度。"""

    def section(t):
        high, slope = crown(t) - top, (crown(t) - eave(t)) / 1.92
        upper = [(-reach, reach), (0, 0), (reach, reach)]
        ring = [(y, high - slope * d) for y, d in upper] + [(y, high - slope * d - thick) for y, d in reversed(upper)]
        return [((end[1] + (end[0] - end[1]) * abs(y) / reach) * t, y, up(z)) for y, z in ring]

    beam(over, section, fine)


roof, trim = Part(), Part()
slab(roof, 1.94, (11.15, 11.55), 0, 0.20)
slab(trim, 1.80, (10.95, 11.30), 0.20, 0.06)
slab(pillars, 1.72, (10.55, 10.90), 0.26, 0.14)
# 中央一段的檐口向外多铺一截，面积合公布的平葺面积
slope = (15.20 - 14.56) / 1.92
for side in (-1, 1):
    for over, reach, drop, thick, half in ((roof, 2.34, -0.03, 0.18, 2.22), (trim, 2.20, 0.15, 0.06, 2.05)):
        loft(over, [[(x, side * d, up(15.20 - slope * d - drop - h)) for d, h in ((1.4, 0), (reach, 0), (reach, thick), (1.4, thick))] for x in (-half, half)])
# 博风板：檐端内侧倒 V 形的两层木板
for end in (-1, 1):
    for x, high, deep, foot in ((10.95, 15.90, 0.16, 1.62), (10.72, 15.78, 0.34, 1.66)):
        for side in (-1, 1):
            loft(pillars, [[(end * (x + thick), side * d, up(high - 0.46 * d - h)) for thick, h in ((0, 0), (0.16, 0), (0.16, deep), (0, deep))] for d in (0, foot)])
roof_caps = Part()
for foot, top in SLEEVES:
    x, y = top
    box(pillars, (x - 0.65, x + 0.65), (y - 0.65, y + 0.65), (up(8.17), up(8.44)))
    box(pillars, (x - 0.71, x + 0.71), (y - 0.71, y + 0.71), (up(8.44), up(8.52)))
    cap(roof_caps, x, y, up(8.52), 0.95, 0.08, 0.24)
pillars.build("02 · 柱、贯、岛木与笠木", red)
ends.build("03 · 木口", ochre)
trim.build("04 · 檐板", ochre)
roof.build("05 · 屋面", bark)
roof_caps.build("06 · 袖柱的檐", bark)

ridge = bowed(15.72, 17.03, 3.2)
box_top = Part()
beam(box_top, lambda t: [(11.78 * t, y, up(ridge(t) - 0.62)) for y in (-0.22, 0.22)] + [(12.12 * t, y, up(ridge(t) - h)) for y, h in ((0.25, 0.07), (0, 0), (-0.25, 0.07))], fine)
beam(box_top, lambda t: [(11.62 * t, y, up(crown(t) - 0.12)) for y in (-0.34, 0.34)] + [(11.80 * t, y, up(ridge(t) - 0.60)) for y in (0.38, -0.38)], fine)
box_top.build("07 · 屋脊", copper)

# 两面的匾向前倾，下缘靠在贯上
plaque, letters = Part(), Part()
for side in (-1, 1):

    def tilted(part, x, z, front, thick):
        """匾面上的一块：x、z 为起止，front 为比匾面凸出多少。"""
        lean = lambda h: 0.38 + (h - 11.55) * 0.36
        loft(part, [[(a, side * (lean(h) + f), up(h)) for h, f in ((z[0], front), (z[1], front), (z[1], front - thick), (z[0], front - thick))] for a in x])

    tilted(plaque, (-0.80, 0.80), (11.50, 13.52), 0, 0.12)
    tilted(plaque, (-0.95, 0.95), (13.42, 13.55), 0.03, 0.18)
    for x in (-0.40, 0.37):
        tilted(letters, (x, x + 0.03), (11.72, 13.24), 0.015, 0.02)
    for z in (11.72, 13.21):
        tilted(letters, (-0.40, 0.40), (z, z + 0.03), 0.015, 0.02)
    for x in (-0.72, 0.60):
        tilted(letters, (x, x + 0.12), (11.10, 11.50), 0, 0.08)
plaque.build("08 · 匾额", black)

# 笠木两端的金具：东北为日，西南为月，月牙的缺口朝上、朝社殿
circle = [(cos(tau * i / 24), sin(tau * i / 24)) for i in range(24)]
sun = [(0.27 * y, 0.27 * z) for y, z in circle]
moon = [(0.27 * y, 0.27 * z) for y, z in (circle[4:] + circle[:1])] + [(0.19 * y - 0.045, 0.19 * z + 0.05) for y, z in (circle[:1] + circle[:3:-1])]
medals = Part()
for side, outline in ((1, sun), (-1, moon)):
    loft(medals, [[(side * (x + 0.34 * h), y, up(14.86 + h)) for y, h in outline] for x in (10.28, 10.36)])
medals.build("09 · 日月金具", gold)
letters.build("10 · 匾额的金边与金具", gold)
export_model("itsukushima-torii", "严岛神社大鸟居", 16.53)
