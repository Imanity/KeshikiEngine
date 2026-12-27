"""角岛灯台：各层标高与粗细由灯光会的断面图量取，朝向与细部取自照片。原点在塔轴与地面的交点。"""

import numpy as np
from landmark_blender import Part, export_model, material, outward
from lighthouse import backing, bearing, catwalk, half_disc, lattice, masonry, niches, plate, prism, railing, sweep

# 门朝东南；附属房在塔后绕半圈
DOOR = 128
# 灯只照向海面，朝陆地的一侧以白板遮住
DARK = 52, 172
# 眼前 100 m 以内的地面画成平坡，台地边上会比实际低几米；基础加深到接得住
SUNK = -4.0
FLOOR = 0.46
# 石砌塔身的底与顶：半径、高度
FOOT, NECK = (2.97, FLOOR), (2.44, 18.47)
# 檐托的外缘：半径、高度
FLARE = [(2.47, 18.90), (2.50, 19.20), (2.60, 19.81), (2.69, 20.16), (2.85, 20.68)]
WINDOWS = [(3.87, 5.13), (7.90, 9.16), (12.07, 13.33), (16.20, 17.46)]


def radius_at(z):
    return float(np.interp(z, (FOOT[1], NECK[1]), (FOOT[0], NECK[0])))


# 石块的深浅各占多少
GRANITE = {"浅色的花岗岩": (0.45, (0.46, 0.45, 0.415)), "花岗岩": (0.35, (0.42, 0.41, 0.375)), "深色的花岗岩": (0.20, (0.385, 0.375, 0.34))}
tones = [material(name, rgb) for name, (_, rgb) in GRANITE.items()]
pale, granite, dull = tones
shade = material("龛里的花岗岩", (0.31, 0.305, 0.29))
seam = material("石缝", (0.24, 0.235, 0.22))
white = material("白漆", (0.78, 0.78, 0.76))
lining = material("内壁的白漆", (0.70, 0.70, 0.68))
steel = material("深色钢管", (0.07, 0.07, 0.07))
dark = material("窗洞与门洞", (0.035, 0.035, 0.035))
door = material("棕色铁门", (0.13, 0.075, 0.045))
bronze = material("通风罩", (0.20, 0.15, 0.09))
eaves = material("檐口", (0.27, 0.235, 0.18))
felt = material("屋面", (0.17, 0.185, 0.215))
lens = material("透镜", (0.55, 0.62, 0.55))

for part, tone in zip(masonry([share for share, _ in GRANITE.values()], radius_at, FLOOR, NECK[1], 50, 18, 12), tones):
    part.build("塔身 · " + tone.name, tone)
joints = Part()
backing(joints, radius_at, FLOOR, NECK[1])
joints.build("塔身的石缝", seam)

base = Part()
base.shell([(3.10, SUNK), (3.10, 0.38), (2.98, FLOOR), (2.4, FLOOR)], 64)
base.shell([(2.42, 18.40), (2.53, 18.47), (2.53, 18.83), (2.47, 18.90), (2.3, 18.90)], 64)
base.build("塔脚与腰线", pale)

piers, backs, reveals = Part(), Part(), Part()
niches(piers, backs, reveals, 16, FLARE, lambda z: 2.45, 18.90, 19.95, 20.62, 0.6, turn=DOOR)
piers.shell([(2.84, 20.62), (2.93, 20.85), (2.94, 21.20)], 64)
piers.build("檐托", granite)
backs.build("龛底", shade)
reveals.build("龛侧", shade)

deck = Part()
deck.shell([(2.94, 21.20), (3.03, 21.37), (3.03, 22.23), (0, 22.23)], 64)
deck.build("回廊", dull)

rail = Part()
railing(rail, 2.89, 22.23, 23.47, 60, ())
rail.build("回廊栏杆", steel)

drum = Part()
drum.shell([(2.02, 22.23), (2.02, 24.22), (2.10, 24.31), (0, 24.31)], 48)
sweep(drum, [(1.80, 24.31), (1.86, 24.31), (1.86, 27.53), (1.80, 27.53)], *DARK, 12)
drum.build("灯笼座与遮光板", white)
frames = Part()
lattice(frames, 1.91, (24.31, 25.35, 26.41, 27.53), 16, 0.028, DOOR)
for r, z in ((2.05, 26.41),):
    railing(frames, r, z, z, 0, (), 0.022, 16)
catwalk(frames, 2.10, 2.42, 24.33, 64, 16)
catwalk(frames, 1.95, 2.14, 25.35, 48, 16)
frames.build("灯室的斜格与走道", white)

# 灯室里被灯照亮的内壁：遮光板的背面、地面与顶棚
inside = Part()
sweep(inside, [(1.76, 24.33), (1.78, 24.33), (1.78, 27.50), (1.76, 27.50)], *DARK, 12)
inside.shell([(1.80, 24.32), (0, 24.33)], 16)
inside.shell([(0, 27.45), (1.80, 27.47)], 16)
inside.build("灯室的内壁", lining)

optic = Part()
optic.shell([(0.50, 24.6), (0.86, 25.2), (0.92, 25.6), (0.92, 26.8), (0.80, 27.2), (0.45, 27.5)], 24)
optic.build("透镜", lens)

dome = Part()
dome.shell([(2.05, 27.50), (2.05, 27.66), (1.90, 27.70)], 16)
dome.shell(
    [(1.90, 27.68), (1.83, 27.77), (1.74, 28.12), (1.61, 28.47), (1.50, 28.64), (1.38, 28.81), (1.25, 28.98), (1.03, 29.15), (0.76, 29.33), (0.60, 29.36), (0.60, 29.46), (0.40, 29.52), (0.28, 29.60), (0.28, 29.80), (0.20, 29.98), (0.0, 30.08)],
    48,
)
dome.build("圆顶", white)

openings = Part()
for low, high in WINDOWS:
    toward = outward(DOOR + 180)
    openings.block(toward * (radius_at(low) - 0.12), toward, 0.36, 0.28, low, high)

out = outward(DOOR)
side = outward(DOOR + 90)
porch = Part()
porch.block(out * 2.40, out, 1.92, 1.36, SUNK, 3.10)
porch.block(out * 2.50, out, 2.05, 1.40, 3.10, 3.22)
porch.block(out * 2.52, out, 2.25, 1.70, 3.22, 3.57)
plate(porch, DOOR, [(-1.125, 3.57), (1.125, 3.57), (0, 3.86)], 1.67, 3.37)
porch.block(out * 3.25, out, 1.45, 0.45, SUNK, 0.30)
porch.block(out * 3.42, out, 1.85, 0.55, SUNK, 0.15)
porch.build("门廊与台阶", granite)
# 灯笼座上通往回廊的小门
openings.block(outward(33) * 1.95, outward(33), 0.60, 0.20, 22.30, 23.55)
openings.block(out * 2.95, out, 0.95, 0.30, FLOOR, 2.71)
openings.build("窗洞与门洞", dark)

# 附属房的圆心在塔心后方四分之一米；各部分依次为外半径、正面在圆心前多远
back = bearing(DOOR, -0.25, 0)


def annex(name, tone, radius, ahead, low, high):
    part = Part()
    prism(part, [back + corner for corner in half_disc(radius, DOOR, ahead)], low, high)
    part.build("附属房的" + name, tone)


walls = Part()
courses = np.linspace(0.28, 3.09, 9)
for low, high in zip(courses, courses[1:]):
    prism(walls, [back + corner for corner in half_disc(6.26, DOOR, 0.28)], low + 0.012, high - 0.012)
walls.build("附属房的石墙", granite)
annex("石缝", seam, 6.23, 0.25, SUNK, 3.09)
annex("墙脚", pale, 6.36, 0.38, SUNK, 0.28)
annex("檐口", eaves, 6.74, 0.78, 3.09, 3.40)
annex("屋面", felt, 6.62, 0.66, 3.40, 3.42)
hood = Part()
hood.block(side * 4.40 + out * 0.2, out, 0.60, 0.36, 1.58, 2.15)
hood.build("附属房的通风罩", bronze)
gate = Part()
gate.block(side * -4.58 + out * 0.03, out, 0.94, 0.06, 0.60, 2.36)
gate.build("附属房的铁门", door)

export_model("tsunoshima-lighthouse", "角岛灯台", 30.08)
