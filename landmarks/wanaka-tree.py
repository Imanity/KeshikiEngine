"""瓦纳卡孤树：立在湖水里的一棵爆竹柳。原点在树脚的水面。

形体取 2020 年锯去、后来又失去低垂大枝以后的样子。大枝在两张方向相差约 36° 的照片里逐条认出，
由两条视线相交求得位置；细枝由较新的一张描出，前后按另一张里的枝条求得，互相遮住的细梢是补长的。
结果存在 measured 中。
"""

from math import atan2, cos, exp, radians

from landmark_blender import Part, export_model, material
from tree import grown, leaves, limb, rooted

NAME = "wanaka-tree"
# 树脚伸到水面以下，米
ROOT = 0.6
# 树干在这么高处弯成横卧的一段，以上照原样
BEND = 1.1


def flare(out, height):
    """树脚张开，东北与西南两边伸得远，宽度由两张照片量得。"""
    around = atan2(out[1], out[0]) - radians(65)
    return 1 + 2.6 * exp(-max(0, height) / 0.28) * (0.5 + 0.5 * cos(2 * around))


bark, foliage = Part(), Part()
limbs, sprigs = grown(NAME)
for way, radii in limbs:
    stands = way[0][2] < 0.3
    if stands:
        way, radii = rooted(way, radii, ROOT, BEND)
    limb(bark, way, radii, flare if stands else None)
leaves(foliage, sprigs, 7)
bark.build("枝干", material("柳树皮", (0.115, 0.1, 0.08)))
foliage.build("叶簇", material("柳叶", (0.085, 0.12, 0.03)))
export_model(NAME, "瓦纳卡孤树", 6)
