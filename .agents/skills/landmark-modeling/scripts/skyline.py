# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10"]
# ///
"""按照片中的天际线修正实测高程：一米一格的高程会把尖细的岩柱削低几米，照片里却看得分明。

uv run skyline.py <id> [--least 米] [--most 倍数]

用到登记文件 landmarks/photos/<id>.json 中 use 为 fit、写有 skyline 的照片，相机须已求得：
    "skyline": {"darker": 60, "boxes": [[左, 上, 右, 下], …]}
每个框内，由上往下第一个比 darker（0–255）暗的地方便是岩石的顶；框的下沿画在海平线与近处的石块之上，
左右避开背后的山与树。同一座岩柱在同一列上的高度按比例增减，不超过其余照片所见的轮廓。

原高程保持不变，差值记为 landmarks/measured/<id>.npz 中的 raised（厘米），建模时由 rock.measured 加上，
因而可以反复运行。并画出 <照片名>-skyline.jpg：黄线为照片，红线为修正前，绿线为修正后。
"""

import argparse
import json

import cv2
import numpy as np
from align import pack, project, read, registry, write
from place import ROOT, folder_of
from scipy import ndimage

ROUNDS = 25
# 相机与柱身的位置总有些误差，轮廓两侧各放宽几个像素，细柱才不会被削得更细
SLACK_PX = 1
# 只有几个像素高的暗点是飞鸟或噪声
LEAST_PX = 4


def skyline(image, darker, boxes):
    """各列中岩石的顶在哪一行；框内没有岩石的取下沿，框外为 NaN。"""
    dark = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) < darker
    rows = np.full(image.shape[1], np.nan)
    for left, top, right, bottom in boxes:
        part = dark[top:bottom, left:right]
        solid = ndimage.minimum_filter1d(part.astype(np.uint8), LEAST_PX, axis=0, origin=-(LEAST_PX // 2), mode="nearest") > 0
        rows[left:right] = np.where(solid.any(0), top + solid.argmax(0), bottom)
    return rows


class View:
    """一张照片看各格岩石：在哪一列，顶到多高才与天际线相接。"""

    def __init__(self, photo, folder, east, north):
        self.image = read(folder / photo["file"])
        size = (self.image.shape[1], self.image.shape[0])
        self.rows = skyline(self.image, photo["skyline"]["darker"], photo["skyline"]["boxes"])
        p = pack(photo["camera"])
        flat = np.column_stack([east, north, np.zeros_like(east)])
        low, depth = project(p, flat, size)
        high, _ = project(p, flat + (0, 0, 10), size)
        self.low, self.rise = low[:, 1], (low[:, 1] - high[:, 1]) / 10
        column = np.nan_to_num(low[:, 0], nan=-1)
        self.seen = (depth > 1) & (column >= 0) & (column < size[0] - 1)
        self.column = np.where(self.seen, column, 0).astype(int)
        # 一格在近处占好几列
        self.wide = np.where(self.seen, np.exp(p[6]) / np.maximum(depth, 1) / 2, 0)
        # 滤波不识 NaN，先换成很大的数
        eased = ndimage.minimum_filter1d(np.nan_to_num(self.rows, nan=1e6), 2 * SLACK_PX + 1)
        eased = np.where(np.isnan(self.rows), np.nan, eased)
        self.need = np.where(self.seen, (self.low - eased[self.column]) / self.rise, np.nan)

    def top_of(self, height):
        """高程在各列上的天际线。"""
        rows = np.full(self.image.shape[1], np.inf)
        line = self.low - self.rise * height
        for cell in np.flatnonzero(self.seen):
            left, right = int(self.column[cell] - self.wide[cell]), int(self.column[cell] + self.wide[cell]) + 1
            rows[max(left, 0) : right] = np.minimum(rows[max(left, 0) : right], line[cell])
        return rows


def correct(height, owner, views, most):
    """height 为各格的高度，owner 为它属于哪座岩柱。"""
    start = height.copy()
    hull = np.nanmin([np.where(np.isnan(view.need), np.inf, view.need) for view in views], 0)
    hull = np.clip(hull, start / most, start * most)
    height = np.minimum(height, hull)
    for _ in range(ROUNDS):
        for view in views:
            inside = np.flatnonzero(~np.isnan(view.need))
            # 同一座岩柱、同一列中最接近天际线的一格还差多少，其余的按同样的比例增高；列宽取一格所占的
            wide = max(1, np.median(view.wide[inside]) * 2)
            key = owner[inside] * 10_000 + (view.column[inside] / wide).astype(int)
            _, group = np.unique(key, return_inverse=True)
            short = np.full(group.max() + 1, np.inf)
            np.minimum.at(short, group, view.need[inside] / height[inside])
            grown = height[inside] * np.maximum(short[group], 1)
            height[inside] = np.minimum(height[inside] * 0.5 + grown * 0.5, hull[inside])
    return height


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("id")
    parser.add_argument("--least", type=float, default=3, help="高于此的才算岩柱，米")
    parser.add_argument("--most", type=float, default=1.7, help="至多增高或削低到几倍")
    options = parser.parse_args()
    photos = json.loads(registry(options.id).read_text("utf-8"))["photos"]
    photos = {name: photo for name, photo in photos.items() if photo["use"] == "fit" and "skyline" in photo}
    file, folder = ROOT / "landmarks" / "measured" / f"{options.id}.npz", folder_of(options.id)
    data = dict(np.load(file))
    height = data["height"] / 100
    tall = height > options.least
    owners, count = ndimage.label(tall)
    rows, columns = np.nonzero(tall)
    views = {name: View(photo, folder, data["x"][columns], data["y"][rows]) for name, photo in photos.items()}
    before, owner = height[tall], owners[tall]
    after = correct(before.astype(float), owner, list(views.values()), options.most)

    raised = np.zeros(height.shape, np.int16)
    raised[tall] = np.round((after - before) * 20) * 5
    np.savez_compressed(file, **{**data, "raised": raised})
    for each in range(1, count + 1):
        mine = owner == each
        peak = np.flatnonzero(mine)[after[mine].argmax()]
        if mine.sum() > 8:
            print(f"({data['x'][columns[peak]]:.0f}, {data['y'][rows[peak]]:.0f}) 顶高 {before[mine].max():.1f} → {after[mine].max():.1f} m")
    for name, view in views.items():
        image, inside = view.image.copy(), ~np.isnan(view.rows)
        line = {"before": view.top_of(before), "after": view.top_of(after)}
        for rows_of, color in ((line["before"], (60, 60, 255)), (view.rows, (0, 255, 255)), (line["after"], (80, 255, 80))):
            for x in np.flatnonzero(inside & np.isfinite(rows_of)):
                cv2.circle(image, (int(x), int(min(rows_of[x], image.shape[0] - 1))), 0, color, 2)
        write(folder / f"{name}-skyline.jpg", image)
        # 天际线贴着框下沿的列没有岩石，不计
        rock = inside & (view.rows < np.nanmax(view.rows) - 3)
        gaps = [np.median(np.abs(line[key][rock] - view.rows[rock])) for key in ("before", "after")]
        print(f"{name}：天际线偏差的中位 {gaps[0]:.1f} → {gaps[1]:.1f} 像素")


if __name__ == "__main__":
    main()
