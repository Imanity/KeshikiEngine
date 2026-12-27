# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["laspy[lazrs]>=2.5", "rasterio>=1.4", "pyproj>=3.7", "numpy>=2", "scipy>=1.14", "matplotlib>=3.9", "pillow>=11"]
# ///
"""把实测的点云或高程、正射影像裁成以地标为原点的网格，写到 .cache/landmarks-refs/<id>/survey.npz，并画出 survey.png。

uv run survey.py <id> --at 纬度 经度 --reach 60 --step 0.5 --points a.las --image ortho.tif --epsg 6676
uv run survey.py <id> --at 纬度 经度 --reach 250 --step 1 --height dsm.tif --image https://…/ortho.tif
uv run survey.py <id> --at 纬度 经度 --reach 250 --step 1 --gsi    日本，取国土地理院的 1 m 高程与航空照片，见 gsi.py

加上 --keep 西 东 南 北（米）时，另把这一范围的高程与颜色存为 landmarks/measured/<id>.npz，供建模脚本读取并入库；
高程以厘米的整数保存，精确到 5 cm；海面为 0，--gsi 中没有高程的水面为 -100。

文件可以是本机路径，或支持分段读取的网址（只下载所需的一块）。文件自带坐标系时不必给 --epsg。
各处的数据源见 ../references/survey-sources.md，下载大文件前先征得用户同意。

结果中 x、y 为各列、各行的东、北坐标，米；行由南向北。height 为每格的最高处，lowest 为最低处（海拔，米，
没有数据处为 NaN），count 为点数，color 为正射影像或点云的颜色。points 为原点附近的点（东、北、海拔、红绿蓝）。
"""

import argparse
import math

import gsi
import numpy as np
from place import ROOT, folder_of, metres_per_degree
from pyproj import Transformer

# 原点四周这么远以内的点原样留下，供量取塔身等细部，米
CLOSE_M = 30
# 低于此高度的当作海面，米
SEA_M = 0.8
LEAST_ROCK_M = 3


def axes_of(reach, step):
    count = 2 * math.ceil(reach / step) + 1
    return (np.arange(count) - count // 2) * step


def frame(crs, at):
    """测量坐标与当地东、北之间的换算：平移，加上子午线收敛角与比例。"""
    forward = Transformer.from_crs(4326, crs, always_xy=True)
    e0, n0 = forward.transform(at[1], at[0])
    de, dn = np.subtract(forward.transform(at[1], at[0] + 1e-4), (e0, n0))
    north = metres_per_degree(at[0])[0] * 1e-4
    turn = complex(dn, de) / north  # 真北在图上的方向与长度

    def to_local(e, n):
        spot = ((n - n0) + 1j * (e - e0)) / turn
        return spot.imag, spot.real

    def to_map(x, y):
        spot = (y + 1j * x) * turn
        return e0 + spot.imag, n0 + spot.real

    return to_local, to_map


def read_points(paths, epsg, at, reach):
    import laspy

    found = []
    for path in paths:
        with laspy.open(path) as file:
            crs = epsg or file.header.parse_crs()
            if crs is None:
                raise SystemExit(f"{path} 没有注明坐标系，请给出 --epsg")
            to_local, _ = frame(crs, at)
            for chunk in file.chunk_iterator(2_000_000):
                x, y = to_local(np.asarray(chunk.x), np.asarray(chunk.y))
                near = (abs(x) < reach) & (abs(y) < reach)
                color = np.full((near.sum(), 3), 255.0)
                if "red" in chunk.point_format.dimension_names:
                    color = np.stack([np.asarray(chunk[band])[near] for band in ("red", "green", "blue")], 1) / 256
                found.append(np.column_stack([x[near], y[near], np.asarray(chunk.z)[near], color]))
    return np.concatenate(found).astype("f4")


def grid_points(points, axes, step):
    size = len(axes)
    column, row = (np.rint((points[:, k] - axes[0]) / step).astype(int) for k in (0, 1))
    inside = (column >= 0) & (row >= 0) & (column < size) & (row < size)
    cell, z = (row * size + column)[inside], points[inside, 2]
    count = np.bincount(cell, minlength=size**2)
    highest, lowest = np.full(size**2, -np.inf), np.full(size**2, np.inf)
    np.maximum.at(highest, cell, z)
    np.minimum.at(lowest, cell, z)
    color = np.stack([np.bincount(cell, points[inside, 3 + k], size**2) for k in range(3)], 1) / np.maximum(count, 1)[:, None]
    empty = count == 0
    highest[empty] = lowest[empty] = np.nan
    shape = (size, size)
    return highest.reshape(shape), lowest.reshape(shape), count.reshape(shape), color.reshape(*shape, 3).astype("u1")


def read_raster(path, epsg, at, axes, bands):
    """在各格中心取样：影像取平均，高程双线性插值。"""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds

    # 网址上不必列目录；本机文件则要列，才读得到旁边的 .tfw
    remote = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"} if "://" in str(path) else {}
    with rasterio.Env(**remote), rasterio.open(path) as file:
        crs = file.crs or epsg
        if crs is None:
            raise SystemExit(f"{path} 没有注明坐标系，请给出 --epsg")
        _, to_map = frame(crs, at)
        x, y = np.meshgrid(axes, axes)
        e, n = to_map(x, y)
        margin = 2 * max(file.res)
        window = from_bounds(e.min() - margin, n.min() - margin, e.max() + margin, n.max() + margin, file.transform)
        coarse = max(1, (axes[1] - axes[0]) / file.res[0])
        shape = (len(bands), round(window.height / coarse), round(window.width / coarse))
        gap = file.nodata if file.nodata is not None else 0
        data = file.read(bands, window=window, out_shape=shape, boundless=True, fill_value=gap, resampling=Resampling.average)
        data = data.astype("f4")
        if file.nodata is not None:
            data[data == file.nodata] = np.nan
        column = (e - (e.min() - margin)) / (window.width * file.res[0]) * shape[2] - 0.5
        row = ((n.max() + margin) - n) / (window.height * file.res[1]) * shape[1] - 0.5
        c0, r0 = (np.clip(np.floor(v).astype(int), 0, size - 2) for v, size in ((column, shape[2]), (row, shape[1])))
        fc, fr = column - c0, row - r0
        return (1 - fr) * ((1 - fc) * data[:, r0, c0] + fc * data[:, r0, c0 + 1]) + fr * (
            (1 - fc) * data[:, r0 + 1, c0] + fc * data[:, r0 + 1, c0 + 1]
        )


def fill_gaps(height):
    """由四邻逐圈补上没有数据的格子。"""
    while np.isnan(height).any():
        around = np.stack([np.roll(height, shift, axis) for axis in (0, 1) for shift in (-1, 1)])
        known = ~np.isnan(around)
        mean = np.where(known, around, 0).sum(0) / np.maximum(known.sum(0), 1)
        height = np.where(np.isnan(height) & known.any(0), mean, height)
    return height


def standing(height):
    """露出海面的各块中够高的；点云也测到了浪花，那些小而低的不是礁石。"""
    from scipy import ndimage

    blocks, count = ndimage.label(height >= SEA_M)
    peaks = ndimage.maximum(height, blocks, np.arange(count + 1))
    peaks[0] = 0
    return (peaks >= LEAST_ROCK_M)[blocks]


# 水面没有高程时记作这么低，米：与刚露出水面的滩地分得开
UNKNOWN_M = -1


def keep(survey, bounds, file):
    west, east, south, north = bounds
    columns = (survey["x"] >= west) & (survey["x"] <= east)
    rows = (survey["y"] >= south) & (survey["y"] <= north)
    height = survey["height"][rows][:, columns]
    # 国土地理院的高程不含浪花，低处的滩地也可信；别处的则只留够高的
    dry = height if survey["trusted"] else np.where(standing(fill_gaps(height)), fill_gaps(height), 0)
    sea = np.isnan(dry) | (dry == 0)
    # 颜色隔点取：岩石的明暗分不了那么细，文件却小得多
    color = survey["color"][rows][:, columns] * ~sea[..., None]
    file.parent.mkdir(exist_ok=True)
    np.savez_compressed(
        file,
        x=survey["x"][columns].astype("f4"),
        y=survey["y"][rows].astype("f4"),
        height=(np.rint(np.nan_to_num(dry, nan=UNKNOWN_M) * 20) * 5).astype("i2"),
        color=color[::2, ::2],
    )
    print(f"{file}：{file.stat().st_size / 1024:.0f} KB")


def draw(survey, file):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    shown = [key for key in ("height", "color") if key in survey]
    figure, panels = plt.subplots(1, len(shown), figsize=(11 * len(shown), 10), squeeze=False)
    extent = [survey["x"][0], survey["x"][-1], survey["y"][0], survey["y"][-1]]
    for panel, key in zip(panels[0], shown):
        image = panel.imshow(survey[key], origin="lower", extent=extent, cmap="terrain")
        panel.grid(alpha=0.35)
        panel.set_title(f"{key}, m; x = east, y = north")
        if key == "height":
            plt.colorbar(image, ax=panel, shrink=0.7)
    figure.tight_layout()
    figure.savefig(file, dpi=70)


parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("id")
parser.add_argument("--at", type=float, nargs=2, required=True)
parser.add_argument("--reach", type=float, default=60, help="向四边取多远，米")
parser.add_argument("--step", type=float, default=0.5, help="网格的间距，米")
parser.add_argument("--points", nargs="*", default=[])
parser.add_argument("--height")
parser.add_argument("--image")
parser.add_argument("--epsg", type=int)
parser.add_argument("--gsi", action="store_true")
parser.add_argument("--keep", type=float, nargs=4)
options = parser.parse_args()

axes = axes_of(options.reach, options.step)
survey = {"x": axes, "y": axes, "at": np.array(options.at), "trusted": options.gsi}
if options.gsi:
    survey["height"], survey["color"] = gsi.elevation(options.at, axes, axes), gsi.photograph(options.at, axes)
    if np.isnan(survey["height"]).all():
        raise SystemExit("这里没有 1 m 的高程")
if options.points:
    points = read_points(options.points, options.epsg, options.at, options.reach)
    survey["height"], survey["lowest"], survey["count"], survey["color"] = grid_points(points, axes, options.step)
    survey["points"] = points[(abs(points[:, :2]) < CLOSE_M).all(1)]
if options.height:
    survey["height"] = read_raster(options.height, options.epsg, options.at, axes, [1])[0]
if options.image:
    survey["color"] = np.nan_to_num(np.moveaxis(read_raster(options.image, options.epsg, options.at, axes, [1, 2, 3]), 0, -1)).clip(0, 255).astype("u1")
folder = folder_of(options.id)
np.savez_compressed(folder / "survey.npz", **survey)
draw(survey, folder / "survey.png")
if options.keep:
    keep(survey, options.keep, ROOT / f"landmarks/measured/{options.id}.npz")
if "height" in survey:
    row, column = np.unravel_index(np.nanargmax(survey["height"]), survey["height"].shape)
    print(f"最高处 {survey['height'][row, column]:.2f} m，在东 {axes[column]:.1f}、北 {axes[row]:.1f}")
print(folder / "survey.npz")
