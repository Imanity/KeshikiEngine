"""国土地理院的瓦片：1 m 高程（DEM1A）与航空照片，供 survey.py --gsi 与 shore.py 使用。

两者都列在「基本測量成果以外で出典の記載のみで利用可能なもの」，注明出处即可加工、发布：
https://maps.gsi.go.jp/development/ichiran.html
高程取自航空激光测量，去掉了建筑与树木，礁石大多仍在；水面没有数据。许多地方只有 5 m 的，
礁石的形体不用它代替，只由 shore.py 用来量岸上的海拔。
"""

import io
import math
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from place import to_geographic

SERVER = "https://cyberjapandata.gsi.go.jp/xyz"
AGENT = {"User-Agent": "landmark-research/1.0"}
TILE = 256


def tile(path):
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{SERVER}/{path}", headers=AGENT), timeout=30) as reply:
            return np.asarray(Image.open(io.BytesIO(reply.read())).convert("RGB")).astype("f8")
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        return None


def pixels(at, easts, norths, zoom):
    """网格各点在该级瓦片图上的位置，像素。"""
    east, north = np.meshgrid(easts, norths)
    latitude, longitude = to_geographic(at, east, north)
    world = 2**zoom * TILE
    return (longitude + 180) / 360 * world, (1 - np.arcsinh(np.tan(np.radians(latitude))) / math.pi) / 2 * world


def mosaic(layer, extension, zoom, x, y):
    """盖住网格的一片瓦片，以及它左上角的位置；没有的瓦片为 NaN。"""
    left, top = int(x.min() - 1) // TILE, int(y.min() - 1) // TILE
    columns, rows = int(x.max() + 1) // TILE - left + 1, int(y.max() + 1) // TILE - top + 1
    sheet = np.full((rows * TILE, columns * TILE, 3), np.nan)
    spots = [(i, j) for i in range(columns) for j in range(rows)]
    with ThreadPoolExecutor(4) as pool:
        found = pool.map(lambda s: tile(f"{layer}/{zoom}/{left + s[0]}/{top + s[1]}.{extension}"), spots)
        for (i, j), image in zip(spots, found):
            if image is not None:
                sheet[j * TILE : (j + 1) * TILE, i * TILE : (i + 1) * TILE] = image
    return sheet, left * TILE, top * TILE


def interpolate(sheet, column, row):
    """双线性插值，只用有数据的几处；最近的一处没有数据时，结果也没有。"""
    column, row = column - 0.5, row - 0.5
    c, r = np.floor(column).astype(int), np.floor(row).astype(int)
    total, weights = 0, 0
    for dr in (0, 1):
        for dc in (0, 1):
            value = sheet[r + dr, c + dc]
            weight = np.abs(1 - dr - (row - r)) * np.abs(1 - dc - (column - c))
            weight = np.where(np.isnan(value).reshape(*weight.shape, -1).any(-1), 0, weight)
            spread = weight.reshape(weight.shape + (1,) * (value.ndim - 2))
            total, weights = total + np.nan_to_num(value) * spread, weights + weight
    known = weights >= 0.5
    spread = np.where(known, weights, np.nan).reshape(weights.shape + (1,) * (total.ndim - 2))
    return total / spread


def elevation(at, easts, norths, layer="dem1a_png", zoom=17):
    x, y = pixels(at, easts, norths, zoom)
    sheet, left, top = mosaic(layer, "png", zoom, x, y)
    count = sheet @ (65536, 256, 1)
    # 约定见 https://maps.gsi.go.jp/development/demtile.html
    metres = np.where(count == 2**23, np.nan, np.where(count > 2**23, count - 2**24, count) * 0.01)
    return interpolate(metres, x - left, y - top)


def photograph(at, axes):
    zoom = 18
    x, y = pixels(at, axes, axes, zoom)
    sheet, left, top = mosaic("seamlessphoto", "jpg", zoom, x, y)
    return np.nan_to_num(interpolate(sheet, x - left, y - top)).clip(0, 255).astype("u1")
