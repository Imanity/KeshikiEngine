# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "pillow>=11"]
# ///
"""量取地标旁边岸上的海拔，写入 landmarks/<id>.json 的 shore；引擎以它代替粗略的全球高程。

uv run shore.py <id> 西 东 南 北 [--step 10] [--model 西 东 南 北] [--water 海拔]

范围以地标坐标为原点，米，须盖住常用的机位与地标之间的水面。取自国土地理院的 5 m 高程，只有日本可用；
没有数据的是水面，记为 0，河与湖用 --water 给出水面的海拔；--model 圈出模型自己带着的那片岸，
也记为水面，免得地形从模型里戳出来。写入后须再运行 build.mjs。
"""

import argparse
import json

import numpy as np
from gsi import elevation
from place import ROOT

# 每格取这么多乘这么多处求平均，免得正好落在护岸的边上
FINER = 4

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("id")
parser.add_argument("box", nargs=4, type=int, metavar=("西", "东", "南", "北"))
parser.add_argument("--step", type=int, default=10)
parser.add_argument("--model", nargs=4, type=int, metavar=("西", "东", "南", "北"))
parser.add_argument("--water", type=float, default=0)
given = parser.parse_args()

west, east, south, north = given.box
path = ROOT / "landmarks" / f"{given.id}.json"
recipe = json.loads(path.read_text("utf-8"))


def spots(first, last):
    """各格中的取样处；每行一格。"""
    centers = np.arange(first, last + 0.01, given.step)
    return centers[:, None] + ((np.arange(FINER) + 0.5) / FINER - 0.5) * given.step


easts, norths = spots(west, east), spots(south, north)[::-1]
fine = elevation((recipe["latitude"], recipe["longitude"]), easts.ravel(), norths.ravel(), "dem5a_png", 15)
cells = fine.reshape(len(norths), FINER, len(easts), FINER).transpose(0, 2, 1, 3).reshape(len(norths), len(easts), -1)
land = np.isfinite(cells)
# 一半以上是水面的，算作水面
levels = np.where(land.mean(-1) > 0.5, np.nansum(cells, -1) / np.maximum(land.sum(-1), 1), given.water)
if given.model:
    left, right, low, high = given.model
    x, y = np.meshgrid(easts.mean(1), norths.mean(1))
    levels[(x >= left) & (x <= right) & (y >= low) & (y <= high)] = given.water
if (levels == given.water).all():
    raise SystemExit("这里没有 5 m 高程")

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
