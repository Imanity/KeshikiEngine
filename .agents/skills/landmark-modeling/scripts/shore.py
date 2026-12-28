# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["numpy>=2", "pillow>=11", "rasterio>=1.4", "pyproj>=3.7"]
# ///
"""量取地标旁边岸上的海拔，写入 landmarks/<id>.json 的 shore；引擎以它代替粗略的全球高程。

uv run shore.py <id> 西 东 南 北 [--step 10] [--model 西 东 南 北 [海拔]]… [--water 海拔]
            [--under='东,北 东,北 …'] [--height dem.tif --epsg 2193]

范围以地标坐标为原点，米，须盖住常用的机位与地标之间的水面。缺省取国土地理院的 5 m 高程，只有日本可用；
别处以 --height 给出去掉了建筑与植被的高程，可以是本机的 GeoTIFF，或支持分段读取的网址。
没有数据的是水面，记为 0，河与湖用 --water 给出水面的海拔；--model 圈出模型自己带着的那片岸，
也记为水面，免得地形从模型里戳出来；模型带着的是一座小丘时，另给一个低于四周的海拔。
模型带着的地弯弯曲曲、一侧是沙滩一侧是海时，改用 --under 给出它的轮廓（一个多边形）：其下由四周的海拔补齐，再低 1 m，处处不高于实测的。写入后须再运行 build.mjs。
"""

import argparse
import json

import numpy as np
from gsi import elevation
from place import ROOT
from raster import read_raster

# 每格取这么多乘这么多处求平均，免得正好落在护岸的边上
FINER = 4
# 高出水面不到这么多的也算水面，米
SEA_M = 0.3

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("id")
parser.add_argument("box", nargs=4, type=int, metavar=("西", "东", "南", "北"))
parser.add_argument("--step", type=int, default=10)
parser.add_argument("--model", action="append", default=[], nargs="+", type=int, metavar=("西", "东 南 北 [海拔]"))
parser.add_argument("--under", metavar="'东,北 东,北 …'")
parser.add_argument("--water", type=float, default=0)
parser.add_argument("--height")
parser.add_argument("--epsg", type=int)
given = parser.parse_args()

west, east, south, north = given.box
path = ROOT / "landmarks" / f"{given.id}.json"
recipe = json.loads(path.read_text("utf-8"))


def spots(first, last):
    """各格中的取样处；每行一格。"""
    centers = np.arange(first, last + 0.01, given.step)
    return centers[:, None] + ((np.arange(FINER) + 0.5) / FINER - 0.5) * given.step


easts, norths = spots(west, east), spots(south, north)[::-1]
at = recipe["latitude"], recipe["longitude"]
if given.height:
    fine = read_raster(given.height, given.epsg, at, easts.ravel(), norths.ravel(), [1])[0]
    # 有的高程把海面也填成接近 0 的数
    fine[fine < given.water + SEA_M] = np.nan
else:
    fine = elevation(at, easts.ravel(), norths.ravel(), "dem5a_png", 15)
cells = fine.reshape(len(norths), FINER, len(easts), FINER).transpose(0, 2, 1, 3).reshape(len(norths), len(easts), -1)
land = np.isfinite(cells)
# 一半以上是水面的，算作水面
levels = np.where(land.mean(-1) > 0.5, np.nansum(cells, -1) / np.maximum(land.sum(-1), 1), given.water)
x, y = np.meshgrid(easts.mean(1), norths.mean(1))
for left, right, low, high, *under in given.model:
    levels[(x >= left) & (x <= right) & (y >= low) & (y <= high)] = under[0] if under else given.water
if given.under:
    ring = np.array([[float(v) for v in corner.split(",")] for corner in given.under.split()])
    ends = np.roll(ring, -1, axis=0)
    with np.errstate(divide="ignore"):
        slant = (ends[:, 0] - ring[:, 0]) / (ends[:, 1] - ring[:, 1])
    crossed = (ring[:, 1] > y[..., None]) != (ends[:, 1] > y[..., None])
    covered = (crossed & (x[..., None] < ring[:, 0] + (y[..., None] - ring[:, 1]) * slant)).sum(-1) % 2 == 1
    surveyed = np.where(levels > given.water, levels, np.inf)
    levels[covered] = np.nan
    while np.isnan(levels).any():
        around = np.stack([np.pad(levels, 1, constant_values=np.nan)[1 + r : 1 + r + len(levels), 1 + c : 1 + c + levels.shape[1]] for r, c in ((0, 1), (0, -1), (1, 0), (-1, 0))])
        known = ~np.isnan(around)
        mean = np.where(known, around, 0).sum(0) / np.maximum(known.sum(0), 1)
        levels = np.where(np.isnan(levels) & known.any(0), mean, levels)
    # 比四周、也比模型的表面低 1 m，模型的边缘才不会与地形交叠，沟壑中的地形才不会戳出来
    levels[covered] = np.maximum(np.minimum(levels, surveyed)[covered] - 1, given.water)
if (levels == given.water).all():
    raise SystemExit("这里没有高程")

for row, line in zip(norths.mean(1), levels):
    print(f"{row:6.0f}" + "".join(f"{value:6.1f}" if value != given.water else "     ·" for value in line))
recipe["shore"] = {
    "west": west,
    "north": round(norths[0].mean()),
    "stepM": given.step,
    "columns": len(easts),
    "elevationsM": levels.ravel().round(1).tolist(),
}
path.write_text(json.dumps(recipe, ensure_ascii=False, indent=2) + "\n", "utf-8", newline="\n")
