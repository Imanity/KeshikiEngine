"""はるにれの木：十勝川河滩上的孤榆，两株的树干长成了一体。原点在树脚的地面。

主枝与看得见的小枝由一张落叶期的照片逐条描出，各处的前后由另一张相差约 92° 的夏季照片的剪影求得；
互相遮住的小枝，在两张剪影都允许的空处补长。结果存在 measured 中。
"""

from math import atan2, exp, sin

from landmark_blender import Part, export_model, material
from tree import grown, leaves, limb, rooted

NAME = "toyokoro-harunire"
# 树根伸到地面以下，米
ROOT = 0.35


def buttress(out, height):
    """树根处张开，几条板根之间凹进去。"""
    around = atan2(out[1], out[0])
    return 1 + 0.62 * exp(-max(0, height) / 0.28) * (1 + 0.35 * sin(5 * around + 0.8))


bark, foliage = Part(), Part()
limbs, sprigs = grown(NAME)
for way, radii in limbs:
    stands = way[0][2] < 0.3
    if stands:
        way, radii = rooted(way, radii, ROOT)
    limb(bark, way, radii, buttress if stands else None)
leaves(foliage, sprigs, 7)
bark.build("枝干", material("榆树皮", (0.135, 0.12, 0.1)))
foliage.build("叶簇", material("榆叶", (0.06, 0.09, 0.028)))
export_model(NAME, "はるにれの木", 17)
