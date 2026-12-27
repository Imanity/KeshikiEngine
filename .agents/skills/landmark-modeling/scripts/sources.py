# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow>=11"]
# ///
"""查一座地标的地图轮廓与可用的实拍照片，写到 .cache/landmarks-refs/<id>/。

uv run sources.py <id> --at 纬度 经度 [--radius 400] [--search 词]... [--category 维基共享资源的类别]...
    [--title 文件名]... [--get 3,8,12]

得到 osm.json（四周的要素，坐标换算成以给定坐标为原点的东、北，米）、photos.json（出处与许可）、
photos/（宽 1280 的小图）和 photos.jpg（带编号的总览）。只列出允许改作的许可。
每张约需 12 秒，多了便放到后台下载。
"""

import argparse
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw
from place import folder_of, to_local

AGENT = {"User-Agent": "landmark-research/1.0"}
COMMONS = "https://commons.wikimedia.org/w/api.php"
OVERPASS = "https://overpass-api.de/api/interpreter"
WIDTH = 1280
# 维基共享资源限制自动下载的频率，更密会回 429
PAUSE_S = 11
FREE = re.compile(r"^(CC0|CC BY(-SA)? \d|Public domain|PD)", re.I)
FIELDS = "LicenseShortName|Artist|DateTimeOriginal"


def fetch(url, data=None):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, AGENT), timeout=60) as reply:
                return reply.read()
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 504):
                raise
            time.sleep(PAUSE_S * (attempt + 1))
    raise RuntimeError(f"多次重试仍未成功：{url}")


def query(**fields):
    url = COMMONS + "?" + urllib.parse.urlencode({"action": "query", "format": "json", **fields})
    for attempt in range(4):
        reply = json.loads(fetch(url))
        # 检索服务繁忙时回的是 200，当作没有结果会漏掉照片
        if "error" not in reply:
            return reply.get("query", {})
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(reply["error"])


def map_features(at, radius):
    around = f"(around:{radius},{at[0]},{at[1]})"
    kinds = "".join(
        f"nwr{around}[{tag}];"
        for tag in ("building", "man_made", "historic", "tourism", '"natural"~"rock|stone|cliff|coastline|arch"', '"place"~"islet"')
    )
    found = json.loads(fetch(OVERPASS, urllib.parse.urlencode({"data": f"[out:json][timeout:50];({kinds});out tags center geom;"}).encode()))
    features = []
    for element in found["elements"]:
        parts = [element, *element.get("members", [])]
        outlines = [[to_local(at, p["lat"], p["lon"]) for p in part["geometry"] if p] for part in parts if part.get("geometry")]
        middle = element.get("center") or element
        features.append({
            "osm": f"{element['type']}/{element['id']}",
            "tags": element.get("tags", {}),
            **({"at": to_local(at, middle["lat"], middle["lon"])} if "lat" in middle else {}),
            "outlines": outlines,
        })
    return features


def photos(at, radius, words, categories, titles):
    info = {"prop": "imageinfo|coordinates", "colimit": "max", "iiprop": "url|size|extmetadata", "iiextmetadatafilter": FIELDS}
    lists = [{"generator": "geosearch", "ggscoord": f"{at[0]}|{at[1]}", "ggsradius": min(radius * 3, 10_000), "ggsnamespace": 6, "ggslimit": 100}]
    lists += [{"generator": "search", "gsrsearch": word, "gsrnamespace": 6, "gsrlimit": 50} for word in words]
    lists += [{"generator": "categorymembers", "gcmtitle": f"Category:{name}", "gcmtype": "file", "gcmlimit": 100} for name in categories]
    lists += [{"titles": f"File:{title}"} for title in titles]
    found = {}
    for each in lists:
        try:
            pages = query(**each, **info).get("pages", {})
        except RuntimeError as error:
            # 检索词常因服务繁忙而失败，按坐标、类别与标题查不受影响
            print("这一项没有查到，稍后可以重试：", each, error)
            continue
        for page in pages.values():
            if "imageinfo" not in page:
                print("没有这张照片：", page["title"])
                continue
            image = page["imageinfo"][0]
            about = {key: value["value"] for key, value in image.get("extmetadata", {}).items()}
            license = about.get("LicenseShortName", "")
            if not FREE.match(license) or image["width"] < 800 or not re.search(r"\.(jpe?g|png|tiff?)$", page["title"], re.I):
                continue
            spot = page.get("coordinates", [None])[0]
            found[page["title"]] = {
                "title": page["title"].removeprefix("File:"),
                "page": image["descriptionurl"],
                "author": re.sub(r"<[^>]*>", "", about.get("Artist", "")).strip(),
                "license": license,
                "taken": about.get("DateTimeOriginal", "")[:19],
                "size": [image["width"], image["height"]],
                "url": image["url"].split("?")[0],
                # 有的是相机的位置，有的是所摄之物的位置，不可当作机位的真值
                "at": spot and to_local(at, spot["lat"], spot["lon"]),
            }
    return sorted(found.values(), key=lambda photo: photo["title"])


def download(chosen, folder):
    folder.mkdir(exist_ok=True)
    for photo in chosen:
        file = folder / (re.sub(r'[<>:"/\\|?*]', "_", photo["title"]).rsplit(".", 1)[0] + ".jpg")
        photo["file"] = f"photos/{file.name}"
        if file.exists():
            continue
        name = photo["url"].rsplit("/", 1)[1]
        small = photo["url"].replace("/commons/", "/commons/thumb/") + f"/{WIDTH}px-{name}"
        file.write_bytes(fetch(small if photo["size"][0] > WIDTH else photo["url"]))
        print(f"已下载：{photo['title']}", flush=True)
        time.sleep(PAUSE_S)


def overview(chosen, folder, columns=4, width=480):
    height = int(width * 0.75) + 14
    sheet = Image.new("RGB", (columns * width, height * math.ceil(len(chosen) / columns)))
    for number, photo in enumerate(chosen):
        image = Image.open(folder / photo["file"]).convert("RGB")
        image.thumbnail((width, height - 14))
        corner = (number % columns * width, number // columns * height)
        sheet.paste(image, (corner[0], corner[1] + 14))
        ImageDraw.Draw(sheet).text((corner[0] + 3, corner[1] + 1), f"{photo['number']} {photo['license']}", fill="white")
    sheet.save(folder / "photos.jpg", quality=85)


parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("id")
parser.add_argument("--at", type=float, nargs=2, required=True)
parser.add_argument("--radius", type=int, default=400)
parser.add_argument("--search", action="append", default=[])
parser.add_argument("--category", action="append", default=[])
parser.add_argument("--title", action="append", default=[], help="已知的文件名，不带 File:")
parser.add_argument("--get", default="", help="下载上一次列出的哪几张，以逗号分隔的编号；不给出时只列出")
options = parser.parse_args()

folder = folder_of(options.id)
listed = folder / "photos.json"
if options.get and listed.exists():
    # 每次检索的结果略有出入，重新检索则编号对不上
    found = json.loads(listed.read_text("utf-8"))
    chosen = [photo for photo in found if str(photo["number"]) in options.get.split(",")]
    download(chosen, folder / "photos")
    overview(chosen, folder)
    listed.write_text(json.dumps(found, ensure_ascii=False, indent=1), "utf-8")
    raise SystemExit

features = map_features(options.at, options.radius)
(folder / "osm.json").write_text(json.dumps(features, ensure_ascii=False, indent=1), "utf-8")
for feature in features:
    name = feature["tags"].get("name")
    if name:
        print("地图：", feature["osm"], name, feature.get("at"), {k: v for k, v in feature["tags"].items() if not k.startswith(("name", "addr", "note"))})

found = photos(options.at, options.radius, options.search, options.category, options.title)
for number, photo in enumerate(found):
    photo["number"] = number
    print(f"{number:02} {photo['title']} | {photo['license']} | {photo['author'][:24]} | {photo['taken']} | {photo['at']}")
listed.write_text(json.dumps(found, ensure_ascii=False, indent=1), "utf-8")
print(folder)
