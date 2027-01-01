# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["numpy>=2", "scipy>=1.14", "opencv-python-headless>=4.10"]
# ///
"""把成品模型与实拍照片对齐：求出每张照片的相机，画出叠图，报告轮廓差多少。

uv run align.py add <id> <照片名> <photos.json 中的标题> --at 东 北 上 --look 方位角 仰角 --focal 像素
        [--point 说明 x y 东 北 上]… [--time 2018-01-13T05:29Z] [--check]
    登记一张照片：目测的机位，与几个认得准的点；--time 为拍摄的时刻，UTC，截图对照时光线才相同；
    --check 为只作复核、不用来修改模型
uv run align.py outline <id> <照片名> --box 左 上 右 下 [--inside x,y …] [--outside x,y …] [--holes]
        [--skip 左 上 右 下]… [--darker 亮度] [--closed 像素]
    描出照片中地标的轮廓与透空处，记入登记文件，并画出 <照片名>-outline.jpg 供核对；
    栅栏、树与别的房子挡住的几块以 --skip 去掉；逆光的剪影以 --darker
    按亮度分开更准，低于它的（0–255）便是地标；树以 --closed 取枝头连成的外形，落叶期拍的
    另在登记中写 "leafless": true，叶簇便不计入
uv run align.py fit <id> [照片名 …]
    由标注的点与轮廓求相机，结果写回登记文件，并画出 <照片名>-fit.jpg

uv run align.py pick <id> <照片名> x,y …
    照片上的点落在模型的哪里

登记文件为 landmarks/photos/<id>.json，格式见 ../references/photo-alignment.md。像素坐标一律以
宽 1280 的小图为准。坐标为以地标为原点的东、北、上，米，与成品 public/data/landmarks/<id>.bin 相同。
"""

import argparse
import gzip
import json
import re
from concurrent.futures import ProcessPoolExecutor
from functools import partial

import cv2
import numpy as np
from place import ROOT, folder_of
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

# 描轮廓与取样的间隔，像素
SAMPLE_PX = 5
# 轮廓与标注点相差这么多像素以内按平方计，更大的多半是认错了地方
SOFT_PX = 3
ROUNDS = 40
# 叶簇的贴图中，叶子伸到方片的一半的多少，见 src/core/forest/sprays.ts
LEAFY = 0.86
# 沿模型的最长边至少布这么多点
DOTS = 200


def registry(name):
    folder = ROOT / "landmarks" / "photos"
    folder.mkdir(exist_ok=True)
    return folder / f"{name}.json"


def save(name, record):
    text = json.dumps(record, ensure_ascii=False, indent=2)
    # 一串坐标写在同一行，便于阅读
    text = re.sub(r"\[\s+([-\d.,\s]+?)\s+\]", lambda m: "[" + re.sub(r"\s+", " ", m[1]) + "]", text)
    text = re.sub(r"\],\s+\[(?=[-\d])", "], [", text)
    registry(name).write_text(text + "\n", "utf-8", newline="\n")


def leafy(name, positions, triangles, leafless):
    """树的叶簇：落叶期的照片不计；其余的缩成菱形，贴图上的叶子只占方片正中的一圈。"""
    catalog = json.loads((ROOT / "src/core/buildings/landmarks.json").read_text("utf-8"))
    parts = next((each["parts"] for each in catalog if each["id"] == name), [])
    ends = np.cumsum([part["vertices"] for part in parts])
    for part, end in zip(parts, ends):
        if "leaves" not in part:
            continue
        start = end - part["vertices"]
        inside = (triangles[:, 0] >= start) & (triangles[:, 0] < end)
        if leafless:
            triangles = triangles[~inside]
            continue
        cards = positions[start:end].reshape(-1, 4, 3)
        middle = cards.mean(1, keepdims=True)
        positions[start:end] = (middle + LEAFY * ((cards + np.roll(cards, -1, axis=1)) / 2 - middle)).reshape(-1, 3)
    return positions, triangles


def without(name, triangles, omitted):
    """去掉与地标连成一片的沙滩、草坡之类：omitted 为它们在 landmarks.json 的 parts 中的次序，由 0 起。"""
    catalog = json.loads((ROOT / "src/core/buildings/landmarks.json").read_text("utf-8"))
    ends = np.cumsum([part["vertices"] for part in next(each["parts"] for each in catalog if each["id"] == name)])
    return triangles[~np.isin(np.searchsorted(ends, triangles[:, 0], "right"), omitted)]


def load_mesh(name, water=None, leafless=False, omitted=()):
    """water 为水面的海拔：以下的部分看不见，压到水面上，轮廓便止于水线。"""
    data = gzip.decompress((ROOT / f"public/data/landmarks/{name}.bin").read_bytes())
    vertices, indices = np.frombuffer(data, "<u4", 2, 8)
    positions = np.frombuffer(data, "<f4", vertices * 6, 32).reshape(-1, 6)[:, :3].astype(float)
    if water is not None:
        positions[:, 2] = np.maximum(positions[:, 2], water)
    triangles = np.frombuffer(data, "<u4", indices, 32 + vertices * 24).reshape(-1, 3)
    return leafy(name, positions, without(name, triangles, omitted) if omitted else triangles, leafless)


def dots_on(positions, triangles):
    """沿各条棱密布的点：轮廓上的一点须找得到对应的空间位置，而塔身的竖棱可以长达十几米。"""
    edges = np.unique(np.sort(np.vstack([triangles[:, [0, 1]], triangles[:, [1, 2]], triangles[:, [2, 0]]]), 1), axis=0)
    start, end = positions[edges[:, 0]], positions[edges[:, 1]]
    step = np.ptp(positions, axis=0).max() / DOTS
    pieces = np.ceil(np.linalg.norm(end - start, axis=1) / step).astype(int)
    parts = [positions]
    for count in np.unique(pieces[pieces > 1]):
        chosen = pieces == count
        t = np.arange(1, count)[:, None, None] / count
        parts.append(((1 - t) * start[chosen] + t * end[chosen]).reshape(-1, 3))
    return np.vstack(parts)


def pack(camera):
    return np.array([*camera["at"], camera["azimuth"], camera["altitude"], camera["roll"], np.log(camera["focalPx"])])


def unpack(p):
    keys = ("azimuth", "altitude", "roll")
    return {
        "at": [round(float(v), 2) for v in p[:3]],
        **{key: round(float(v), 3) for key, v in zip(keys, p[3:6])},
        "focalPx": round(float(np.exp(p[6])), 1),
    }


def ahead(p):
    azimuth, altitude = np.radians(p[3:5])
    return np.array([np.sin(azimuth) * np.cos(altitude), np.cos(azimuth) * np.cos(altitude), np.sin(altitude)])


def level_with(p, x, size):
    """画面中横坐标 x 处的海平线在哪一行：无穷远处略低于水平，折射已计入（Bomford 1980，k = 0.13）。"""
    azimuth = np.radians(p[3]) + np.arctan((x - size[0] / 2) / np.exp(p[6]))
    dip = np.sqrt(2 * max(p[2], 0.1) * (1 - 0.13) / 6.371e6)
    far = p[:3] + 1e6 * np.array([np.sin(azimuth), np.cos(azimuth), -dip])
    return project(p, far[None], size)[0][0, 1]


def project(p, points, size):
    """返回像素坐标与沿光轴的距离。"""
    azimuth, roll = np.radians(p[[3, 5]])
    axis = ahead(p)
    right = np.array([np.cos(azimuth), -np.sin(azimuth), 0])
    down = np.cross(axis, right)
    right, down = right * np.cos(roll) + down * np.sin(roll), down * np.cos(roll) - right * np.sin(roll)
    offset = points - p[:3]
    depth = offset @ axis
    scale = np.exp(p[6]) / np.where(depth > 0.1, depth, np.nan)
    return np.column_stack([size[0] / 2 + scale * (offset @ right), size[1] / 2 + scale * (offset @ down)]), depth


def off_horizon(photo, p):
    """标注的海平线比应在之处低多少像素；没有标注时为空。"""
    if "horizon" not in photo:
        return []
    x, y = photo["horizon"]
    return [y - level_with(p, x, photo["size"])]


def close(mask, gap):
    """树冠取枝头连成的外形：不足 gap 像素的空隙不算。"""
    return cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (gap, gap))) if gap else mask


def silhouette(pixels, triangles, size, gap=0):
    """模型遮住的像素。"""
    mask = np.zeros((size[1], size[0]), np.uint8)
    corners = pixels[triangles]
    seen = np.isfinite(corners).all((1, 2)) & (np.abs(corners) < 2e4).all((1, 2))
    for triangle in np.rint(corners[seen] * 16).astype(np.int32):
        cv2.fillConvexPoly(mask, triangle, 255, cv2.LINE_8, 4)
    return close(mask, gap)


def contours_of(mask, least=0):
    found, _ = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    return [c[:, 0] for c in found if cv2.contourArea(c) >= least]


def resample(line, closed):
    """沿折线每隔 SAMPLE_PX 取一点，并给出法线。"""
    line = np.array(line, float)
    if closed:
        line = np.vstack([line, line[:1]])
    lengths = np.hypot(*np.diff(line, axis=0).T)
    along = np.r_[0, np.cumsum(lengths)]
    steps = np.arange(0, along[-1], SAMPLE_PX)
    points = np.column_stack([np.interp(steps, along, line[:, k]) for k in (0, 1)])
    piece = np.clip(np.searchsorted(along, steps, "right") - 1, 0, len(lengths) - 1)
    tangent = np.diff(line, axis=0)[piece] / np.maximum(lengths[piece], 1e-9)[:, None]
    return points, np.column_stack([-tangent[:, 1], tangent[:, 0]])


def annotated(photo):
    """标注的轮廓；outline 为不封口的折线，holes 为封口的。"""
    lines = [(line, False) for line in photo.get("outline", [])] + [(line, True) for line in photo.get("holes", [])]
    if not lines:
        return np.empty((0, 2)), np.empty((0, 2))
    parts = [resample(*line) for line in lines]
    return np.vstack([p for p, _ in parts]), np.vstack([n for _, n in parts])


def soften(gap):
    """偏差大的只按一次方计。"""
    return np.sign(gap) * SOFT_PX * np.sqrt(2 * (np.sqrt(1 + (gap / SOFT_PX) ** 2) - 1))


def fit(photo, mesh):
    size, start = photo["size"], pack(photo["camera"])
    trust = photo.get("trust", {})
    # 没有说明把握多大时，几乎不加约束
    spread = np.array([*[trust.get("atM", 200)] * 2, trust.get("upM", trust.get("atM", 200)), 180, 90, trust.get("rollDegrees", 3), trust.get("focal", 1)])
    points = photo.get("points", [])
    marks = np.array([m["pixel"] for m in points], float).reshape(-1, 2)
    places = np.array([m["at"] for m in points], float).reshape(-1, 3)
    held = lambda p: (p - start) / spread
    samples, normals = annotated(photo)
    # 标注的点认得准，但只有几个；轮廓上的取样多而常有认错的。两者的分量须相当
    known = len(points) + ("horizon" in photo)
    weight = max(1, np.sqrt(len(samples) / max(1, known) / 2))
    at_marks = lambda p: weight * np.r_[np.nan_to_num(project(p, places, size)[0] - marks, nan=1e3).ravel(), off_horizon(photo, p)]
    solve = lambda f, p: least_squares(f, p, x_scale=[1, 1, 1, 0.1, 0.1, 0.1, 0.01]).x
    p = start
    if known:
        p = solve(lambda q: np.r_[at_marks(q), held(q)], p)
    vertices, triangles = mesh
    dots = dots_on(vertices, triangles)
    for _ in range(ROUNDS if len(samples) else 0):
        edge = np.vstack(contours_of(silhouette(project(p, vertices, size)[0], triangles, size, photo.get("closedPx", 0))))
        pixels, _ = project(p, dots, size)
        inside = np.isfinite(pixels).all(1)
        shown = np.flatnonzero(inside)
        _, nearest = cKDTree(edge).query(samples)
        gap, vertex = cKDTree(pixels[shown]).query(edge[nearest])
        used = gap < 4
        if used.sum() < 10:
            raise SystemExit("起始的相机离得太远，轮廓对不上；请先标注几个点")
        solid, target, normal = dots[shown[vertex[used]]], samples[used], normals[used]
        # 顶点未必恰在轮廓上，扣去它与轮廓的偏差
        slack = ((edge[nearest] - pixels[shown[vertex]])[used] * normal).sum(1)
        across = lambda q: soften(np.nan_to_num(((project(q, solid, size)[0] - target) * normal).sum(1) + slack, nan=1e3))
        after = solve(lambda q: np.r_[across(q), at_marks(q), held(q)], p)
        moved = np.abs(project(after, solid, size)[0] - project(p, solid, size)[0]).max()
        p = after
        if moved < 0.05:
            break
    return p


def compare(photo, mesh, p):
    """标注的轮廓到模型轮廓的距离，像素；并折合成地标处的米数。"""
    size = photo["size"]
    pixels, depth = project(p, mesh[0], size)
    mask = silhouette(pixels, mesh[1], size, photo.get("closedPx", 0))
    report = {"distanceM": round(float(np.median(depth)), 1)}
    scale = np.median(depth) / np.exp(p[6])
    samples, _ = annotated(photo)
    if len(samples):
        gap, _ = cKDTree(np.vstack(contours_of(mask))).query(samples)
        worst = np.percentile(gap, 95)
        report["outline"] = {"medianPx": round(float(np.median(gap)), 2), "p95Px": round(float(worst), 2), "p95M": round(float(worst * scale), 2)}
    if photo.get("points"):
        places = np.array([m["at"] for m in photo["points"]], float)
        gaps = np.hypot(*(project(p, places, size)[0] - [m["pixel"] for m in photo["points"]]).T)
        report["points"] = [round(float(g), 1) for g in gaps]
    if "horizon" in photo:
        report["horizon"] = round(float(off_horizon(photo, p)[0]), 1)
    return report, mask, pixels


def draw(photo, image, mask, pixels, file):
    canvas = cv2.addWeighted(image, 0.75, np.zeros_like(image), 0, 0)
    cv2.drawContours(canvas, [c[:, None] for c in contours_of(mask)], -1, (60, 60, 255), 1, cv2.LINE_AA)
    for key, closed in (("outline", False), ("holes", True)):
        for line in photo.get(key, []):
            cv2.polylines(canvas, [np.rint(line).astype(np.int32)], closed, (0, 230, 255), 1, cv2.LINE_AA)
    for number, mark in enumerate(photo.get("points", [])):
        spot = np.rint(mark["pixel"]).astype(int)
        cv2.drawMarker(canvas, spot, (0, 255, 0), cv2.MARKER_CROSS, 14, 1)
        cv2.putText(canvas, str(number), spot + [6, -4], cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 0), 1, cv2.LINE_AA)
    write(file, canvas)


# OpenCV 自己的读写不认得非 ASCII 的路径
def read(name, photo):
    """小图；登记了 barrel 的先校正镜头的桶形畸变，此后各像素坐标都以校正后的为准。"""
    image = cv2.imdecode(np.fromfile(folder_of(name) / photo["file"], np.uint8), cv2.IMREAD_COLOR)
    if "barrel" not in photo:
        return image
    height, width = image.shape[:2]
    reach = max(width, height) / 2
    lens = np.array([[reach, 0, width / 2], [0, reach, height / 2], [0, 0, 1]])
    return cv2.undistort(image, lens, np.array([photo["barrel"], 0, 0, 0]))


def write(file, image):
    cv2.imencode(file.suffix, image, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tofile(file)


def trace(image, box, inside, outside):
    """以 GrabCut 分出地标：框外必是背景，inside、outside 为补充的提示点。"""
    mask = np.full(image.shape[:2], cv2.GC_BGD, np.uint8)
    left, top, right, bottom = box
    mask[top:bottom, left:right] = cv2.GC_PR_BGD
    middle = [int(left + (right - left) * 0.3), int(top + (bottom - top) * 0.4), int(left + (right - left) * 0.7), bottom]
    if not inside:
        mask[middle[1] : middle[3], middle[0] : middle[2]] = cv2.GC_PR_FGD
    for spots, kind in ((inside, cv2.GC_FGD), (outside, cv2.GC_BGD)):
        for spot in spots:
            cv2.circle(mask, spot, 6, kind, -1)
            if kind == cv2.GC_FGD:
                around = np.zeros_like(mask)
                cv2.circle(around, spot, 40, 1, -1)
                mask[(around == 1) & (mask == cv2.GC_PR_BGD)] = cv2.GC_PR_FGD
    cv2.grabCut(image, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
    solid = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8) * 255
    return cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))


def shaded(image, box, limit):
    """逆光时地标是一片剪影，比天与海都暗。"""
    left, top, right, bottom = box
    solid = np.zeros(image.shape[:2], np.uint8)
    solid[top:bottom, left:right] = (cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)[top:bottom, left:right] < limit) * np.uint8(255)
    return cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))


def visible(contour, box, hidden):
    """去掉沿框边的一段，那是人为截断的，不是地标的轮廓；也去掉前景挡住的几块。"""
    x, y = contour[:, 0].T
    inner = (x > box[0] + 2) & (x < box[2] - 3) & (y > box[1] + 2) & (y < box[3] - 3)
    for left, top, right, bottom in hidden:
        inner &= ~((x >= left) & (x <= right) & (y >= top) & (y <= bottom))
    if inner.all():
        # 首尾相同的折线化简时会丢掉起点附近的几点，因此分成两段
        half = len(contour) // 2
        return [contour[: half + 1], np.vstack([contour[half:], contour[:1]])]
    # 从框边处开始数，免得把一段分成两截
    first = int(np.argmin(inner))
    contour, inner = np.roll(contour, -first, axis=0), np.roll(inner, -first)
    edges = np.flatnonzero(np.diff(np.r_[False, inner, False]))
    return [contour[a:b] for a, b in edges.reshape(-1, 2) if b - a > 20]


def add(options, record):
    """登记一张照片：出处取自 photos.json，相机为目测的起点。"""
    known = json.loads((folder_of(options.id) / "photos.json").read_text("utf-8"))
    source = next((each for each in known if each["title"] == options.title), None)
    if source is None:
        raise SystemExit("photos.json 中没有这张照片")
    file = f"photos/{re.sub(r'[<>:\"/\\\\|?*]', '_', options.title).rsplit('.', 1)[0]}.jpg"
    record["photos"][options.photo] = {
        **{key: source[key] for key in ("title", "page", "author", "license")},
        "file": file,
        **({"time": options.time} if options.time else {}),
        "use": "check" if options.check else "fit",
        "camera": {"at": options.at, "azimuth": options.look[0], "altitude": options.look[1], "roll": 0, "focalPx": options.focal},
        "points": [{"what": what, "pixel": [float(a), float(b)], "at": [float(c), float(d), float(e)]} for what, a, b, c, d, e in options.point],
    }


def outline(options, record):
    photo = record["photos"][options.photo]
    image = read(options.id, photo)
    photo["size"] = [image.shape[1], image.shape[0]]
    solid = trace(image, options.box, options.inside, options.outside) if options.darker is None else shaded(image, options.box, options.darker)
    if options.closed:
        photo["closedPx"] = options.closed
        solid = close(solid, options.closed)
    found, tree = cv2.findContours(solid, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    slim = lambda c, closed: cv2.approxPolyDP(c, 0.8, closed)[:, 0].tolist()
    photo["outline"], photo["holes"] = [], []
    for contour, (_, _, _, parent) in zip(found, tree[0]):
        area = cv2.contourArea(contour)
        if parent < 0 and area > 600:
            photo["outline"] += [slim(piece, False) for piece in visible(contour, options.box, options.skip)]
        elif options.holes and parent >= 0 and area > 60:
            photo["holes"].append(slim(contour, True))
    empty = np.zeros_like(solid)
    draw({**photo, "points": []}, image, empty, None, folder_of(options.id) / f"{options.photo}-outline.jpg")
    print(f"轮廓 {len(photo['outline'])} 段，透空 {len(photo['holes'])} 处")


def fit_one(name, key, record):
    """求一张照片的相机，返回补上结果的这一项。"""
    photo = record["photos"][key]
    # 潮位不同的照片各自给出水面的海拔
    mesh = load_mesh(name, photo.get("waterM", record.get("waterM")), photo.get("leafless", False), record.get("omitParts", ()))
    image = read(name, photo)
    photo["size"] = [image.shape[1], image.shape[0]]
    # 特征点的位置可以写在 marks 中，由各张照片共用
    marks = record.get("marks", {})
    placed = {**photo, "points": [{**marks.get(m["what"], {}), **m} for m in photo.get("points", [])]}
    p = fit(placed, mesh)
    photo["camera"] = unpack(p)
    photo["error"], mask, pixels = compare(placed, mesh, p)
    draw(photo, image, mask, pixels, folder_of(name) / f"{key}-fit.jpg")
    return photo


def fit_all(options, record):
    chosen = [key for key in record["photos"] if not options.photos or key in options.photos]
    # 各张互不相干，同时求解
    with ProcessPoolExecutor(min(8, len(chosen))) as pool:
        for key, photo in zip(chosen, pool.map(partial(fit_one, options.id, record=record), chosen)):
            record["photos"][key] = photo
            print(key, photo.get("use", "fit"), json.dumps(photo["camera"]), json.dumps(photo["error"]))


def pick(options, record):
    """照片上的一点落在模型的哪里：据此确定窗、门等细部的位置。"""
    photo = record["photos"][options.photo]
    p, (vertices, triangles) = pack(photo["camera"]), load_mesh(options.id, record.get("waterM"))
    a, b, c = (vertices[triangles[:, k]] for k in range(3))
    # 反解投影得到像素对应的视线，免得另写一套逆运算
    for x, y in options.pixels:
        aim = least_squares(lambda d: project(p, p[:3] + 100 * d / np.linalg.norm(d), photo["size"])[0].ravel() - [x, y], ahead(p)).x
        aim /= np.linalg.norm(aim)
        across = np.cross(aim, c - a)
        volume = ((b - a) * across).sum(1)
        with np.errstate(divide="ignore", invalid="ignore"):
            u = ((p[:3] - a) * across).sum(1) / volume
            turned = np.cross(p[:3] - a, b - a)
            v = turned @ aim / volume
            t = ((c - a) * turned).sum(1) / volume
            t = t[(u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)]
        if len(t) == 0:
            print(f"{x},{y} 没有落在模型上")
            continue
        east, north, up = p[:3] + t.min() * aim
        print(f"{x},{y} → 东 {east:.2f} 北 {north:.2f} 高 {up:.2f}；离原点 {np.hypot(east, north):.2f} m，方位 {np.degrees(np.arctan2(east, north)) % 360:.1f}°")


def spot(text):
    return tuple(int(v) for v in text.split(","))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    actions = parser.add_subparsers(dest="action", required=True)
    each = actions.add_parser("add")
    each.add_argument("id")
    each.add_argument("photo")
    each.add_argument("title")
    each.add_argument("--at", type=float, nargs=3, required=True)
    each.add_argument("--look", type=float, nargs=2, required=True)
    each.add_argument("--focal", type=float, required=True)
    each.add_argument("--point", nargs=6, action="append", default=[])
    each.add_argument("--time")
    each.add_argument("--check", action="store_true")
    each = actions.add_parser("outline")
    each.add_argument("id")
    each.add_argument("photo")
    each.add_argument("--box", type=int, nargs=4, required=True)
    each.add_argument("--inside", type=spot, nargs="*", default=[])
    each.add_argument("--outside", type=spot, nargs="*", default=[])
    each.add_argument("--skip", type=int, nargs=4, action="append", default=[], help="前景挡住的一块：左 上 右 下，可以重复")
    each.add_argument("--holes", action="store_true", help="也描出透空处，例如拱门")
    each.add_argument("--darker", type=int, help="逆光的剪影：比这个亮度暗的便是地标")
    each.add_argument("--closed", type=int, help="树冠：不足这么多像素的空隙不算，取枝头连成的外形")
    each = actions.add_parser("fit")
    each.add_argument("id")
    each.add_argument("photos", nargs="*")
    each = actions.add_parser("pick")
    each.add_argument("id")
    each.add_argument("photo")
    each.add_argument("pixels", type=spot, nargs="+")
    options = parser.parse_args()
    file = registry(options.id)
    record = json.loads(file.read_text("utf-8")) if file.exists() else {"photos": {}}
    {"add": add, "outline": outline, "fit": fit_all, "pick": pick}[options.action](options, record)
    if options.action != "pick":
        save(options.id, record)


if __name__ == "__main__":
    main()
