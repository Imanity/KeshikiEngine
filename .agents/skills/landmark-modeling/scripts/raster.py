"""测量坐标与以地标为原点的东、北之间的换算，以及从 GeoTIFF 取样；供 survey.py 与 shore.py 使用。"""

import numpy as np
import rasterio
from place import metres_per_degree
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.windows import from_bounds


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


def read_raster(path, epsg, at, easts, norths, bands):
    """在各格中心取样：影像取平均，高程双线性插值。"""
    # 网址上不必列目录；本机文件则要列，才读得到旁边的 .tfw
    remote = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"} if "://" in str(path) else {}
    with rasterio.Env(**remote), rasterio.open(path) as file:
        crs = file.crs or epsg
        if crs is None:
            raise SystemExit(f"{path} 没有注明坐标系，请给出 --epsg")
        _, to_map = frame(crs, at)
        x, y = np.meshgrid(easts, norths)
        e, n = to_map(x, y)
        margin = 2 * max(file.res)
        window = from_bounds(e.min() - margin, n.min() - margin, e.max() + margin, n.max() + margin, file.transform)
        coarse = max(1, (easts[1] - easts[0]) / file.res[0])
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
