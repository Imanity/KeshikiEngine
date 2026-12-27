"""白须神社湖中大鸟居：柱距取自公布值，其余由四张照片联合解出，与正射影像相差不到 0.3 米。

混凝土造，1981 年重建。z = 0 为湖面，正面（+y）朝湖，+x 为西南端。
"""

from landmark_blender import Part, export_model, material
from torii import beam, bowed, box, cap, loft, trunk

SUNK = -2.5
# 水线以下发黑，涨落的一截带着锈色
WATERLINE = 0.25

red = material("丹涂的混凝土", (0.42, 0.125, 0.098))
stone = material("风化的混凝土", (0.17, 0.17, 0.135))
bronze = material("铜匾", (0.045, 0.055, 0.060))
wet = material("水线处的柱脚", (0.085, 0.045, 0.030))

pillars, feet = Part(), Part()
for side in (-1, 1):

    def column(z):
        """主柱向内倾，自下而上略收。"""
        t = z / 8.47
        return side * (4.0 - 0.23 * t), 0, z, 0.48 - 0.06 * t

    trunk(feet, [column(SUNK), column(WATERLINE)], 40)
    trunk(pillars, [column(WATERLINE), column(8.5)], 40)
    trunk(pillars, [(side * 3.77, 0, 8.47, 0.61), (side * 3.77, 0, 8.80, 0.61)], 40)
    for front in (-1, 1):

        def post(z, x=side * 3.925):
            y = front * (2.82 - 0.015 * z)
            return [(x + a * 0.31, y + b * 0.29, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

        loft(feet, [post(SUNK), post(WATERLINE)])
        loft(pillars, [post(WATERLINE), post(3.70)])
    for low in (0.36, 2.60):
        box(pillars, (side * 3.94 - 0.10, side * 3.94 + 0.10), (-3.33, 3.33), (low, low + 0.52))
    # 贯上的楔：越往外越高
    for toward in (-1, 1):
        x = side * 3.82
        loft(pillars, [[(x + toward * a, y, z) for a, z in ((0.3, 7.6), (0.80, 7.6), (0.87, 7.86), (0.62, 7.78), (0.3, 7.75))] for y in (-0.10, 0.10)])
box(pillars, (-6.35, 6.35), (-0.13, 0.13), (6.91, 7.62))
box(pillars, (-0.13, 0.13), (-0.13, 0.13), (7.6, 8.8))

# 岛木与笠木：越靠上越长，端面因此向外斜
fine = [i / 16 for i in range(-16, 17)]
soffit, waist = bowed(8.72, 8.80, 3), bowed(9.33, 9.50, 3)
shoulder, ridge = bowed(9.66, 10.04, 3.5), bowed(9.80, 10.26, 4)
beam(pillars, lambda t: [(6.37 * t, y, soffit(t)) for y in (-0.19, 0.19)] + [(6.55 * t, y, waist(t) + 0.02) for y in (0.21, -0.21)], fine)
feet.build("01 · 柱脚", wet)
pillars.build("02 · 柱、贯与岛木", red)
tops = Part()
beam(tops, lambda t: [(6.92 * t, y, waist(t)) for y in (-0.36, 0.36)] + [(7.05 * t, 0.45, shoulder(t)), (7.10 * t, 0, ridge(t)), (7.05 * t, -0.45, shoulder(t))], fine)
for x in (-3.925, 3.925):
    for y in (-2.77, 2.77):
        cap(tops, x, y, 3.69, 0.43, 0.23, 0.09)
tops.build("03 · 笠木与袖柱的顶", stone)

# 两面的匾向前倾，下缘靠在贯上
plaque = Part()
for side in (-1, 1):

    def tilted(x, z, front, thick):
        lean = lambda h: 0.24 + (h - 7.5) * 0.17
        loft(plaque, [[(a, side * (lean(h) + f), h) for h, f in ((z[0], front), (z[1], front), (z[1], front - thick), (z[0], front - thick))] for a in x])

    tilted((-0.66, 0.66), (7.48, 9.34), 0, 0.08)
    tilted((-0.45, 0.45), (7.66, 9.18), 0.03, 0.05)
    tilted((-1.08, 1.08), (9.31, 9.38), 0.08, 0.20)
    for x in (-0.62, 0.52):
        tilted((x, x + 0.10), (7.05, 7.50), 0.02, 0.08)
plaque.build("04 · 匾额", bronze)
export_model("shirahige-torii", "白须神社湖中大鸟居", 10.26)
