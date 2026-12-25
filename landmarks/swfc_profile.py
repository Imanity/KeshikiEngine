"""上海环球金融中心的塔身截面。单位为米，局部 X 轴沿塔冠长边。"""

from math import sqrt

HEIGHT = 492
HALF = 29 * sqrt(2)
CROWN = 2.0
START = 32.5
SILL = 434.5
HEAD = 478.5
BRIDGE = 470.5
# 实拍可见的横带中心标高近似值，按从高到低排列。
BELTS = (389, 336, 282.5, 229.5, 176.5, 123.5, 70.5)


def depth(z):
    """两弧面间的半厚。下段近似方柱，向上以二次曲线收分。"""
    t = max(0, (z - START) / (HEIGHT - START))
    return HALF - 0.12 - (HALF - 0.12 - CROWN) * t * t


def opening(z):
    return HALF - depth(z) - 6.3
