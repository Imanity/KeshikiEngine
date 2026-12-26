# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10"]
# ///
"""联合平差：没有高程实测时，由多张照片与航拍中的影子，一并求出相机、特征点的位置与太阳的方向。

uv run joint.py <id> [--without 照片名 …]

用到登记文件 landmarks/photos/<id>.json 中的这几项，格式见 ../references/photo-alignment.md：
    marks       特征点的位置。有 looseM 的只是初值，待求；没有的取自航拍，不动
    photos      use 为 fit 的照片中，points 里只写 what 与 pixel 的点；horizon 为海平线上的一点
    shadow      航拍中影子的末端落在海面何处
求得的相机、特征点与太阳写回登记文件。--without 去掉某张再解一次，结果不写回，用来看解是否稳当。
"""

import argparse
import json

import numpy as np
from align import pack, project, level_with, registry, save, unpack
from scipy.optimize import least_squares

# 特征点在照片中认得准到几个像素；固定的点取自水线，浪与潮水使它更模糊
FREE_PX, FIXED_PX = 1.5, 5
HORIZON_PX = 1
SOFT = 3

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("id")
parser.add_argument("--without", nargs="*", default=[])
options = parser.parse_args()
record = json.loads(registry(options.id).read_text("utf-8"))
marks, shadow = record["marks"], record.get("shadow", {})
free = [name for name, mark in marks.items() if "looseM" in mark]
photos = {k: v for k, v in record["photos"].items() if v.get("use", "fit") == "fit" and k not in options.without}

guessed = np.array([marks[name].get("guess", marks[name]["at"]) for name in free], float)
loose = np.array([marks[name]["looseM"] for name in free], float)
starts = np.array([pack(photo["camera"]) for photo in photos.values()])
spread = np.array([[*[t.get("atM", 60)] * 2, t.get("upM", 3), 90, 45, t.get("rollDegrees", 1), t.get("focal", 0.03)] for t in (photo.get("trust", {}) for photo in photos.values())])
sun = record.get("sun", {"azimuth": 0, "altitude": 45})
reach = 1 / np.tan(np.radians(sun["altitude"]))
# 每高 1 米，影子向东、向北伸出多远
cast = -reach * np.array([np.sin(np.radians(sun["azimuth"])), np.cos(np.radians(sun["azimuth"]))])
start = np.r_[guessed.ravel(), cast, starts.ravel()]
n = 3 * len(free)


def split(q):
    return q[:n].reshape(-1, 3), q[n : n + 2], q[n + 2 :].reshape(-1, 7)


def gaps(q):
    """各项偏差，附带以像素、米计的说明。"""
    spots, cast, cameras = split(q)
    where = {**{name: mark["at"] for name, mark in marks.items()}, **dict(zip(free, spots))}
    parts, notes = [((spots - guessed) / np.c_[loose, loose, 4 * loose]).ravel()], {}
    for name, (east, north, sure) in shadow.items():
        gap = np.array(where[name][:2]) + where[name][2] * cast - (east, north)
        parts.append(gap / sure)
        notes[f"影尖 {name}"] = gap.round(1).tolist()
    for (key, photo), p, first, wide in zip(photos.items(), cameras, starts, spread):
        known = [m for m in photo["points"] if m["what"] in where]
        off = project(p, np.array([where[m["what"]] for m in known], float), photo["size"])[0] - [m["pixel"] for m in known]
        sure = np.array([FREE_PX if m["what"] in free else FIXED_PX for m in known])[:, None]
        parts += [np.arcsinh(off / sure / SOFT).ravel() * SOFT, (p - first) / wide]
        notes[key] = {m["what"]: np.round(gap, 1).tolist() for m, gap in zip(known, off)}
        if "horizon" in photo:
            x, y = photo["horizon"]
            parts.append([(level_with(p, x, photo["size"]) - y) / HORIZON_PX])
    return np.concatenate(parts), notes


answer = least_squares(lambda q: gaps(q)[0], start, x_scale="jac", max_nfev=3000)
spots, cast, cameras = split(answer.x)
deviation = np.sqrt(np.diag(np.linalg.pinv(answer.jac.T @ answer.jac)))[:n].reshape(-1, 3)
for name, spot, sure in zip(free, spots, deviation):
    print(f"{name}：东 {spot[0]:.1f} 北 {spot[1]:.1f} 高 {spot[2]:.1f} m；标准差 {sure.round(1).tolist()}")
    marks[name].setdefault("guess", marks[name]["at"])
    marks[name]["at"] = spot.round(2).tolist()
if shadow:
    record["sun"] = {
        "azimuth": round(float(np.degrees(np.arctan2(*-cast)) % 360), 2),
        "altitude": round(float(np.degrees(np.arctan(1 / np.hypot(*cast)))), 2),
    }
    print("太阳", record["sun"])
for key, note in gaps(answer.x)[1].items():
    print(key, note)
if not options.without:
    for photo, p in zip(photos.values(), cameras):
        photo["camera"] = unpack(p)
    save(options.id, record)
