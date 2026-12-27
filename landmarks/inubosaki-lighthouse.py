"""犬吠埼灯台：各层标高与粗细由灯光会的断面图量取，朝向与细部取自照片。原点在塔轴与地面的交点。"""

from math import asin, degrees

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import bearing, catwalk, lattice, plate, railing, sweep

# 门朝西南偏西；附属房在塔后绕半圈
DOOR = 253
# 明弧 169° 到 65°（自海上看灯）：灯只照向海面，朝陆地的一侧以白板遮住
DARK = 245, 349
# 眼前 100 m 以内的地面画成平坡，台地边上会比实际低几米；基础加深到接得住
SUNK = -4.0
# 附属房正面的墙在塔轴前多远
FRONT = 0.14
# 附属房的屋面自塔身向外每米低多少米
LEAN = 0.1
# 塔身的轮廓：半径、高度
BODY = [(3.42, 1.07), (3.28, 4.18), (2.415, 19.68)]
WINDOWS = 7.59, 12.35, 17.19


def radius_at(z):
    return float(np.interp(z, [h for _, h in BODY], [r for r, _ in BODY]))


white = material("白漆", (0.78, 0.78, 0.765))
lining = material("内壁的白漆", (0.70, 0.70, 0.68))
trim = material("灰白的线脚", (0.52, 0.52, 0.49))
stone = material("窗上下的花岗岩", (0.33, 0.335, 0.33))
plinth = material("石座的花岗岩", (0.215, 0.22, 0.215))
aged = material("门框的旧花岗岩", (0.24, 0.205, 0.145))
roofing = material("屋面", (0.42, 0.42, 0.40))
steel = material("深色钢管", (0.05, 0.05, 0.05))
rusty = material("爬梯", (0.25, 0.20, 0.16))
dark = material("窗洞与门洞", (0.03, 0.032, 0.035))
bronze = material("铭牌", (0.03, 0.085, 0.055))
lens = material("透镜", (0.55, 0.62, 0.55))

tower = Part()
tower.shell(BODY, 96)
# 门的四周加厚的一片墙面，顶边中间略高；中间的几格只在门楣以上才有，下面是门
SPREAD = 38
turns = np.linspace(-SPREAD, SPREAD, 25)
k = len(tower.v)
for turn in turns:
    foot, top = 3.9 if abs(turn) < 18 else 1.07, 4.98 - 0.38 * abs(turn) / SPREAD
    for z, proud in ((foot, -0.1), (foot, 0.07), (top, 0.07), (top, -0.1)):
        tower.v.append(bearing(DOOR - turn, radius_at(z) + proud, z))
for i in range(k, len(tower.v) - 4, 4):
    tower.face(i + 1, i + 5, i + 6, i + 2, smooth=True)
    tower.face(i + 2, i + 6, i + 7, i + 3)
tower.face(k, k + 1, k + 2, k + 3)
tower.face(*reversed(range(len(tower.v) - 4, len(tower.v))))
tower.build("塔身", white)

head = Part()
head.shell(
    [(2.415, 19.68), (2.43, 19.76), (2.50, 19.83), (2.50, 20.12), (2.40, 20.22), (2.40, 20.60), (2.46, 20.92), (2.67, 21.28), (2.83, 21.60), (2.88, 21.86)],
    96,
)
head.shell([(2.88, 21.86), (2.97, 21.96), (2.97, 22.24), (2.92, 22.28), (2.92, 22.42), (3.0, 22.52), (3.0, 22.95), (0, 22.95)], 96)
head.build("腰线与回廊", white)

rail = Part()
railing(rail, 2.95, 22.95, 24.30, 104, (23.08,), 0.013, 52)
rail.build("回廊栏杆", steel)

drum = Part()
drum.shell([(1.96, 22.95), (1.96, 25.10), (2.06, 25.18), (2.06, 25.33), (0, 25.33)], 48)
sweep(drum, [(1.82, 25.33), (1.86, 25.33), (1.86, 28.20), (1.82, 28.20)], *DARK, 12)
drum.build("灯笼座与遮光板", white)
frames = Part()
lattice(frames, 1.90, (25.33, 26.27, 27.18, 28.20), 16, 0.03, DOOR)
for z in (26.27, 27.18):
    railing(frames, 1.92, z, z, 0, (), 0.022, 16)
for z in (25.33, 26.27):
    catwalk(frames, 1.95, 2.18, z, 64, 16)
frames.build("灯室的斜格与走道", white)
ladder = Part()
for side in (-0.2, 0.2):
    ladder.tube(bearing(282, 2.36, 22.95) + bearing(192, side, 0), bearing(282, 2.05, 28.2) + bearing(192, side, 0), 0.03, 5)
for i in range(18):
    r, z = 2.36 - 0.31 * i / 18, 22.95 + 5.25 * i / 18
    ladder.tube(bearing(282, r, z) + bearing(192, -0.2, 0), bearing(282, r, z) + bearing(192, 0.2, 0), 0.015, 4)
ladder.build("爬梯", rusty)

# 灯室里被灯照亮的内壁：遮光板的背面、地面与顶棚
inside = Part()
sweep(inside, [(1.78, 25.35), (1.80, 25.35), (1.80, 28.17), (1.78, 28.17)], *DARK, 12)
inside.shell([(1.82, 25.34), (0, 25.35)], 16)
inside.shell([(0, 28.13), (1.82, 28.15)], 16)
inside.build("灯室的内壁", lining)

optic = Part()
optic.shell([(0.50, 25.5), (0.86, 26.0), (0.92, 26.35), (0.92, 27.4), (0.80, 27.75), (0.45, 28.08)], 24)
optic.build("透镜", lens)

dome = Part()
dome.shell([(1.82, 28.16), (2.00, 28.20), (2.02, 28.36), (1.90, 28.50)], 16)
dome.shell(
    [(1.92, 28.46), (1.83, 28.80), (1.71, 29.13), (1.53, 29.44), (1.30, 29.70), (1.05, 29.90), (0.72, 30.06), (0.58, 30.10), (0.58, 30.46), (0.46, 30.58)],
    48,
)
dome.shell([(0.46, 30.58), (0.31, 30.64), (0.27, 30.74), (0.33, 30.88), (0.34, 31.02), (0.26, 31.20), (0.15, 31.28), (0, 31.30)], 24)
dome.build("圆顶", white)

holes, stones = Part(), Part()


def window(front, z, radius, tall, wide, slab, length, thick=0.08):
    """上下各压一条石头的窗；石头顺着墙面弯。"""
    half = degrees(asin(wide / 2 / radius(z)))
    reach = degrees(asin(length / 2 / radius(z)))
    for part, low, high, a, proud in (
        (holes, z - tall / 2, z + tall / 2, half, 0.012),
        (stones, z + tall / 2, z + tall / 2 + slab, reach, thick),
        (stones, z - tall / 2 - slab, z - tall / 2, reach, thick),
    ):
        r0, r1 = radius(low), radius(high)
        sweep(part, [(r0 - 0.1, low), (r0 + proud, low), (r1 + proud, high), (r1 - 0.1, high)], front - a, front + a, 6)


for z in WINDOWS:
    window(DOOR, z, radius_at, 1.06, 0.61, 0.27, 1.20)
window(DOOR + 141, 1.75, lambda z: 6.62, 1.45, 0.75, 0.42, 1.40)
holes.block(outward(DOOR + 186) * 2.48, outward(DOOR + 186), 0.45, 0.44, 20.95, 21.8)
stones.build("窗上下的石条", stone)

entrance = Part()
# 正门：两侧收分的门柱、门楣与山花
for side in (-1, 1):
    post = [(0.60, SUNK), (1.24, SUNK), (0.99, 3.25), (0.60, 3.25)]
    plate(entrance, DOOR, [(side * u, z) for u, z in post][::side], 2.9, 3.50)
plate(entrance, DOOR, [(-0.61, 2.965), (0.61, 2.965), (0.61, 3.25), (-0.61, 3.25)], 2.9, 3.50)
plate(entrance, DOOR, [(-1.0, 3.25), (1.0, 3.25), (1.08, 3.40), (-1.08, 3.40)], 2.9, 3.57)
plate(entrance, DOOR, [(-1.08, 3.40), (1.08, 3.40), (1.20, 3.60), (-1.20, 3.60)], 2.8, 3.66)
plate(entrance, DOOR, [(-1.295, 3.60), (1.295, 3.60), (1.295, 3.86), (0, 4.09), (-1.295, 3.86)], 2.6, 3.80)
# 附属房两翼的门
for middle in (-5.10, 5.10):
    for side in (-1, 1):
        post = [(0.56, SUNK), (1.10, SUNK), (0.89, 2.48), (0.56, 2.48)]
        plate(entrance, DOOR, [(middle + side * u, z) for u, z in post][::side], 0, FRONT + 0.13)
    plate(entrance, DOOR, [(middle + u, z) for u, z in ((-1.0, 2.48), (1.0, 2.48), (1.0, 2.68), (0, 2.77), (-1.0, 2.68))], 0, FRONT + 0.24)
    plate(holes, DOOR, [(middle + u, z) for u, z in ((-0.56, 0.34), (0.56, 0.34), (0.56, 2.48), (-0.56, 2.48))], 0, FRONT + 0.02)
entrance.build("门框", aged)
plate(holes, DOOR, [(-0.60, 0.54), (0.60, 0.54), (0.60, 2.965), (-0.60, 2.965)], 2.9, 3.44)
holes.block(outward(150) * 1.96, outward(150), 0.62, 0.05, 22.97, 24.65)
holes.build("窗洞与门洞", dark)
plaque = Part()
plate(plaque, DOOR, [(-0.29, 3.67), (0.29, 3.67), (0.29, 3.83), (0, 3.90), (-0.29, 3.83)], 3.7, 3.825)
plaque.build("铭牌", bronze)

# 塔脚两层石座，在正门前断开
base = Part()
for radius, high in ((4.20, 1.09), (4.54, 0.34)):
    gap = degrees(asin(1.15 / radius))
    loop = [(3.0, SUNK), (radius, SUNK), (radius, high), (3.0, high)]
    sweep(base, loop, DOOR + gap, DOOR + 94, 14)
    sweep(base, loop, DOOR - 94, DOOR - gap, 14)
steps = outward(DOOR)
base.block(steps * 3.2, steps, 1.40, 0.9, SUNK, 0.50)
base.block(steps * 3.4, steps, 2.38, 1.9, SUNK, 0.34)
base.block(steps * 3.4, steps, 3.0, 2.5, SUNK, 0.16)
for middle in (-5.10, 5.10):
    aside = bearing(DOOR - 90, middle, 0)
    base.block(aside + steps * 0.3, steps, 2.3, 1.5, SUNK, 0.32)
    base.block(aside + steps * 0.3, steps, 2.7, 2.2, SUNK, 0.16)
base.build("石座与台阶", plinth)


def annex(name, tone, radius, ahead, low, high):
    """绕在塔后的半圈与朝前的平整切口；檐口以上随屋面向塔身升高。"""
    inner = 2.6
    lift = [z + (LEAN * (radius - inner) if z > 3 else 0) for z in (low, high)]
    part = Part()
    sweep(part, [(inner, lift[0]), (radius, low), (radius, high), (inner, lift[1])], DOOR + 90, DOOR + 270, 48)
    for side in (-1, 1):
        plate(part, DOOR, [(side * inner, lift[0]), (side * radius, low), (side * radius, high), (side * inner, lift[1])][::side], 0, ahead)
    part.build("附属房的" + name, tone)


annex("墙脚", plinth, 6.74, FRONT + 0.08, SUNK, 0.47)
annex("墙", white, 6.62, FRONT, 0.47, 3.34)
annex("檐下线脚", trim, 6.70, FRONT + 0.08, 3.34, 3.51)
annex("女儿墙", white, 6.76, FRONT + 0.12, 3.51, 3.96)
annex("压顶", trim, 6.80, FRONT + 0.15, 3.96, 4.02)
annex("屋面", roofing, 6.56, FRONT, 4.02, 4.03)

export_model("inubosaki-lighthouse", "犬吠埼灯台", 31.30)
