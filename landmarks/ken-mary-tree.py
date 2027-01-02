"""ケンとメリーの木：美瑛丘上的一棵钻天杨，几根粗干由同一处直立而起。原点在树脚的地面。

大枝在三张落叶期的照片里逐条描出：同一天从正西与西南拍的两张，以及十年前从西北拍的一张，
前后的位置取使它在另两张里也落在枝条上的。细枝由大枝向上长向三张照片都有枝条的地方，
一根代表实际的一小束。结果存在 measured 中。
"""

from math import exp

from landmark_blender import Part, export_model, material
from tree import grown, leaves, limb, rooted

NAME = "ken-mary-tree"
# 树脚埋入地面以下，米；路边是一道斜坡
ROOT = 0.8


def flare(_, height):
    return 1 + 0.2 * exp(-max(0, height) / 0.7)


bark, foliage = Part(), Part()
limbs, sprigs = grown(NAME)
for way, radii in limbs:
    stands = way[0][2] < 0.3
    if stands:
        way, radii = rooted(way, radii, ROOT)
    limb(bark, way, radii, flare if stands else None)
leaves(foliage, sprigs, 11)
bark.build("枝干", material("杨树皮", (0.15, 0.125, 0.1)))
foliage.build("叶簇", material("杨叶", (0.06, 0.1, 0.03)))
export_model(NAME, "ケンとメリーの木", 6)
