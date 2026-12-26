"""各脚本共用：文件位置，与以地标为原点的东、北、上坐标。"""

import math
import sys
from pathlib import Path

# Windows 的控制台默认不是 UTF-8，遇到外文地名会出错
sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[4]
REFERENCES = ROOT / ".cache" / "landmarks-refs"

# WGS-84
SEMI_MAJOR_M = 6378137.0
ECCENTRICITY_2 = 0.00669437999014


def folder_of(name):
    """原始资料放在这里，不入库。"""
    folder = REFERENCES / name
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def metres_per_degree(latitude):
    """当地北向、东向每度的长度，米。"""
    phi = math.radians(latitude)
    w = math.sqrt(1 - ECCENTRICITY_2 * math.sin(phi) ** 2)
    north = SEMI_MAJOR_M * (1 - ECCENTRICITY_2) / w**3
    east = SEMI_MAJOR_M / w * math.cos(phi)
    return math.radians(north), math.radians(east)


def to_local(at, latitude, longitude):
    """经纬度换算成以 at 为原点的 [东, 北]，米；数公里以内足够精确。"""
    north, east = metres_per_degree(at[0])
    return [round((longitude - at[1]) * east, 2), round((latitude - at[0]) * north, 2)]


def to_geographic(at, east_m, north_m):
    north, east = metres_per_degree(at[0])
    return at[0] + north_m / north, at[1] + east_m / east
