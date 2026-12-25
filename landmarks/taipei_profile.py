"""台北 101，局部东、北、上，单位米。尺寸来源和拟合限制见 docs/plan/taipei-101.md。"""

HEIGHT = 508.0
MODULE = 8 * 4.2
RIM = 390.0
LIP = 26.3
SLOPE = 0.087
STEP = 4.6
WAIST = LIP - SLOPE * MODULE
START = RIM - 8 * MODULE
RUYI_Z = RIM - 2
RUYI_D = 26.9
COIN_Z = START - 2.85
COIN_D = 28.8
COLLAR = 463.8
