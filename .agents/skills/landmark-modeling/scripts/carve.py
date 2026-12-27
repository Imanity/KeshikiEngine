# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10", "matplotlib>=3.9"]
# ///
"""没有高程实测时，由照片的天际轮廓、航拍的水线与影子推算礁石的高度。

uv run carve.py <id> [--step 米] [--smooth 米]

先以 joint.py 求出各张照片的相机与太阳，并描好轮廓。每一格取下列上限中最低的一个：
    照片    不高于 use 为 fit 的每一张照片中的天际轮廓
    影子    立在那里的一柱岩石，影子须落在航拍的影子（shade）或陆地（shore）以内；另有别的年份的航拍时，
            列在 shades 中，每幅给出 sun 与 area
    崖壁    由水线往里每 1 米至多升高 cliff 米
    高程图  survey.npz 中粗略的高程乘以 dem 中的倍数再加余量，约束照片看不到的背面
    坡面    caps 中每组 [东, 北, 高] 连成的面，用于照片中看得见、却不在天际线上的坡面
登记文件的坐标均为以地标为原点的东、北、上，米。结果写入 landmarks/measured/<id>.npz，
并画出 carve.png；各照片的天际线低了多少一并报告，低得多说明上限定得过严。
"""

import argparse
import json

import cv2
import numpy as np
from align import pack, project, registry
from place import ROOT, folder_of
from scipy.interpolate import LinearNDInterpolator, RegularGridInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter

HIGHEST_M = 400


def cover(polygons, x, y):
    """各格是否在多边形以内。"""
    step = x[1] - x[0]
    mask = np.zeros((len(y), len(x)), np.uint8)
    for polygon in polygons:
        cv2.fillPoly(mask, [np.rint((np.array(polygon) - [x[0], y[0]]) / step * 16).astype(np.int32)], 1, cv2.LINE_8, 4)
    return mask.astype(bool)


def skyline(photo):
    """每一列像素中轮廓最高的一行；轮廓以外为画面底端，即没有岩石。partial 的只描了一部分，
    其余为画面顶端，不作限制；hidden 中的各段横坐标被近处的东西挡住，也不作限制。"""
    bottom = photo["size"][1]
    line = np.full(photo["size"][0], float(bottom))
    for piece in photo["outline"]:
        piece = np.array(piece, float)
        for (x0, y0), (x1, y1) in zip(piece, piece[1:]):
            columns = np.arange(int(np.ceil(min(x0, x1))), int(np.floor(max(x0, x1))) + 1)
            rows = np.full(len(columns), min(y0, y1)) if x0 == x1 else y0 + (columns - x0) * (y1 - y0) / (x1 - x0)
            columns, rows = columns[(columns >= 0) & (columns < len(line))], rows[(columns >= 0) & (columns < len(line))]
            line[columns] = np.minimum(line[columns], rows)
    if photo.get("partial"):
        line[line >= bottom] = 0
    for left, right in photo.get("hidden", []):
        line[left:right] = 0
    return line


def under_skyline(photo, east, north):
    """不高出照片中的天际线，各格至多多高。"""
    p, line = pack(photo["camera"]), skyline(photo)
    height = np.zeros(east.shape)
    for _ in range(4):
        # 相机有滚转，抬高时像点也会左右移动，因此逐步逼近
        here, _ = project(p, np.stack([east, north, height], -1).reshape(-1, 3), photo["size"])
        above, _ = project(p, np.stack([east, north, height + 1], -1).reshape(-1, 3), photo["size"])
        column = np.clip(np.nan_to_num(here[:, 0], nan=-1), -1, len(line))
        outside = (column < 0) | (column > len(line) - 1)
        height += ((here[:, 1] - np.interp(column, np.arange(len(line)), line)) / (here[:, 1] - above[:, 1])).reshape(east.shape)
    # 画面以外的一无所知，不作限制
    return np.where(outside.reshape(east.shape), HIGHEST_M, height)


def under_shadow(allowed, x, y, east, north, sun):
    """影子不落出 allowed，各格至多多高。"""
    azimuth, tangent = np.radians(sun["azimuth"]), np.tan(np.radians(sun["altitude"]))
    step = x[1] - x[0]
    height = np.full(east.shape, float(HIGHEST_M))
    open_yet = np.ones(east.shape, bool)
    for reach in np.arange(0, HIGHEST_M / tangent, step / 2):
        column = np.rint((east - reach * np.sin(azimuth) - x[0]) / step).astype(int)
        row = np.rint((north - reach * np.cos(azimuth) - y[0]) / step).astype(int)
        inside = (column >= 0) & (row >= 0) & (column < len(x)) & (row < len(y))
        dark = np.ones(east.shape, bool)
        dark[inside] = allowed[row[inside], column[inside]]
        left = open_yet & ~dark
        height[left] = reach * tangent
        open_yet &= dark
    return height


def lacking(photo, east, north, height):
    """模型的天际线比照片低多少米：逐段比较，每段约宽一格。"""
    p, line = pack(photo["camera"]), skyline(photo)
    pixels, depth = project(p, np.stack([east, north, height], -1).reshape(-1, 3), photo["size"])
    land = height.ravel() > 0
    scale = np.median(depth[land]) / np.exp(p[6])
    wide = max(1, int(round(1.5 * (east[0, 1] - east[0, 0]) / scale)))
    bins = (pixels[land, 0] // wide).astype(int)
    count = photo["size"][0] // wide
    top = np.full(count + 1, np.inf)
    np.minimum.at(top, np.clip(bins, 0, count), pixels[land, 1])
    seen = np.array([line[k * wide : (k + 1) * wide].mean() for k in range(count)])
    used = (seen > 1) & (seen < photo["size"][1] - 1) & np.isfinite(top[:count])
    return np.arange(count)[used] * wide, (top[:count] - seen)[used] * scale


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("id")
    parser.add_argument("--step", type=float, default=1)
    parser.add_argument("--smooth", type=float, default=0.8, help="平滑的半径，米；岩石只有几米高时须小些")
    options = parser.parse_args()
    record = json.loads(registry(options.id).read_text("utf-8"))
    file = folder_of(options.id) / "survey.npz"
    # 只用来取颜色与粗略的高程，两样都不用时可以没有
    survey = np.load(file) if file.exists() else None
    shore = record["shore"]
    shades = [{"sun": record["sun"], "area": record["shade"]}] if "shade" in record else []
    shades += record.get("shades", [])
    corners = np.array([corner for polygon in shore for corner in polygon])
    low, high = np.floor(corners.min(0)) - 6, np.ceil(corners.max(0)) + 6
    x, y = (np.arange(low[k], high[k] + options.step / 2, options.step) for k in (0, 1))
    east, north = np.meshgrid(x, y)
    land = cover(shore, x, y)
    photos = {k: v for k, v in record["photos"].items() if v.get("use", "fit") == "fit" and v.get("outline")}

    limits = {f"照片 {k}": under_skyline(photo, east, north) for k, photo in photos.items()}
    for number, shade in enumerate(shades):
        # 影子可以伸出岩体所在的范围
        far = np.array([corner for polygon in shade["area"] for corner in polygon])
        wide_x, wide_y = (np.arange(min(low[k], far[:, k].min()) - 5, max(high[k], far[:, k].max()) + 5, options.step) for k in (0, 1))
        allowed = cover(shore + shade["area"], wide_x, wide_y)
        limits[f"影子 {number}"] = under_shadow(allowed, wide_x, wide_y, east, north, shade["sun"])
    limits["崖壁"] = 2 + record.get("cliff", 4) * distance_transform_edt(land) * options.step
    if "dem" in record:
        rough = RegularGridInterpolator((survey["y"], survey["x"]), np.nan_to_num(survey["height"]))
        limits["高程图"] = rough((north, east)) * record["dem"]["times"] + record["dem"]["plusM"]
    for number, cap in enumerate(record.get("caps", [])):
        cap = np.array(cap, float)
        limits[f"坡面 {number}"] = np.nan_to_num(LinearNDInterpolator(cap[:, :2], cap[:, 2])(east, north), nan=HIGHEST_M)

    names, stack = list(limits), np.stack(list(limits.values()))
    height = np.where(land, np.maximum(stack.min(0), 0.5), 0)
    # 各个上限的交界是硬折的棱，岩石不会如此
    smooth = gaussian_filter(height, options.smooth / options.step)
    height = np.where(land, smooth, 0)
    decided = np.bincount(stack.argmin(0)[land], minlength=len(names)) / land.sum()
    print("由谁决定：", "，".join(f"{name} {share:.0%}" for name, share in zip(names, decided)))
    for key, photo in record["photos"].items():
        if photo.get("outline"):
            columns, gap = lacking(photo, east, north, height)
            worst = columns[np.argsort(-np.abs(gap))[:3]].tolist()
            print(f"{key}（{photo.get('use', 'fit')}）天际线低 {np.median(gap):.1f} m（中位），两成至八成 {np.percentile(gap, 20):.1f}…{np.percentile(gap, 80):.1f}，最差处的横坐标 {worst}")

    color = {}
    if survey is not None:
        columns = np.abs(survey["x"][:, None] - x[::2]).argmin(0)
        rows = np.abs(survey["y"][:, None] - y[::2]).argmin(0)
        color["color"] = survey["color"][rows][:, columns]
    file = ROOT / f"landmarks/measured/{options.id}.npz"
    file.parent.mkdir(exist_ok=True)
    np.savez_compressed(file, x=x.astype("f4"), y=y.astype("f4"), height=np.rint(height * 20).astype("i2") * 5, **color)
    print(f"最高 {height.max():.1f} m；{file}：{file.stat().st_size / 1024:.0f} KB")
    draw(x, y, height, stack.argmin(0), names, folder_of(options.id) / "carve.png")


def draw(x, y, height, decided, names, file):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    extent = (x[0], x[-1], y[0], y[-1])
    figure, axes = plt.subplots(1, 3, figsize=(30, 11))
    gy, gx = np.gradient(height, y, x)
    shaded = np.clip((1 + 0.7 * gx - 0.7 * gy) / np.sqrt(1 + gx**2 + gy**2) / 1.5, 0, 1)
    axes[0].imshow(height, origin="lower", extent=extent, cmap="nipy_spectral")
    axes[0].contour(x, y, height, levels=range(5, 400, 5), colors="white", linewidths=0.4)
    axes[1].imshow(np.where(height > 0, shaded, 1), origin="lower", extent=extent, cmap="gray")
    axes[2].imshow(np.where(height > 0, decided, -1), origin="lower", extent=extent, cmap="tab20")
    axes[2].set_title(" ".join(f"{i}:{'photo ' + n[3:] if n.startswith('照片') else ['shadow', 'cliff', 'dem', 'cap'][['影', '崖', '高', '坡'].index(n[0])]}" for i, n in enumerate(names)), fontsize=9)
    for a in axes:
        a.grid(alpha=0.25)
    plt.tight_layout()
    plt.savefig(file, dpi=60)


if __name__ == "__main__":
    main()
