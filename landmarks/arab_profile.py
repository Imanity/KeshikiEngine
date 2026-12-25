"""帆船酒店近似米制截面。桅尖垂足为原点，+X 从海侧指向停机坪，+Y 向东北。"""

from itertools import pairwise
from math import pi, sin, sqrt

HEIGHT = 321
PAD_X, PAD_Z, PAD_R = 67, 205, 13.5
BAR_X, BAR_Z, BAR_HALF = -3, 191, 36
SHOULDER = 273
ROOF = 201
SILLS = (9, 62, 126, 186)
# 高度、帆面与客房交线的 X、半帆宽、翼外侧 Y、弧梁中心 X、弧梁中心 Y。
# 尺寸据正侧面与正面两种投影估计，内部房间布局不参与外轮廓。
STATIONS = [
    (0, 82, 22, 37, 69, 48),
    (9, 84, 23, 38, 71, 49),
    (28, 87, 24, 39, 74, 50.5),
    (60, 89, 25, 40, 76, 51.5),
    (85, 87.8, 24.5, 39.7, 75, 51),
    (110, 85, 23.8, 39, 72, 49.5),
    (132, 80.5, 22.4, 37, 67.6, 47),
    (156, 74, 20.4, 34.7, 61, 43.8),
    (176, 67.5, 18, 32, 54, 40),
    (186, 63.5, 16.5, 30, 50, 38),
    (201, 56, 14, 27, 43, 34),
    (218, 0, 0, 0, 35, 29),
    (235, 0, 0, 0, 25.5, 23),
    (252, 0, 0, 0, 14.5, 16.5),
    (263, 0, 0, 0, 6.5, 11),
    (273, 0, 0, 0, -1.2, 6),
]


def section(z):
    z = max(z, 0)
    for low, high in pairwise(STATIONS):
        if z <= high[0]:
            t = (z - low[0]) / (high[0] - low[0])
            return tuple(a + (b - a) * t for a, b in zip(low[1:], high[1:], strict=True))
    raise ValueError(z)


def aft(z):
    return 16 - 0.041 * z, 16 - 0.034 * z


def sail(z, v):
    """v 取 -1 到 1。膜面横向鼓起，十段受拉面在楼层交界处形成波峰。"""
    x, m, *_ = section(z)
    t = (z - SILLS[0]) / (SILLS[-1] - SILLS[0])
    wave = 1 - abs(sin(pi * 10 * t))
    return x + (m * 0.32 + 2.6 * wave) * (1 - v * v), m * v, z


def arch(z):
    *_, x, y = section(z)
    return x, y


def arch_offset(z):
    a = arch(max(0, z - 0.5))
    b = arch(min(SHOULDER, z + 0.5))
    d = sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + 1)
    return (2.65 * d, 1.68)
