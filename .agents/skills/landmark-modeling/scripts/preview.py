"""在 Blender 中把模型画成图，供建模时快速查看；最终效果以引擎中的截图为准。

blender --background --factory-startup --python preview.py -- <id> 输出.png [照片名 …]

不给照片名时画四周四面与俯视；给出时用 landmarks/photos/<id>.json 中求得的相机，画幅与照片相同。
"""

import json
import sys
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[4]
name, output, *photos = sys.argv[sys.argv.index("--") + 1 :]
bpy.ops.wm.open_mainfile(filepath=str(ROOT / ".cache/landmarks" / f"{name}.blend"))
scene = bpy.context.scene
corners = np.array([body.matrix_world @ Vector(c) for body in scene.objects if body.type == "MESH" for c in body.bound_box])
low, high = corners.min(0), corners.max(0)
middle, reach = Vector((low + high) / 2), float(np.linalg.norm(high - low))


def look(azimuth, altitude, roll=0):
    a, b = radians(azimuth), radians(altitude)
    ahead = Vector((sin(a) * cos(b), cos(a) * cos(b), sin(b)))
    right = Vector((cos(a), -sin(a), 0))
    turn = Matrix((right, right.cross(ahead), -ahead)).transposed()
    return turn @ Matrix.Rotation(-radians(roll), 3, "Z"), ahead


camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.clip_end, camera.data.sensor_fit = 1e5, "HORIZONTAL"
scene.collection.objects.link(camera)
scene.camera = camera
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3.2
scene.collection.objects.link(sun)
scene.world = bpy.data.worlds.new("sky")
scene.world.color = (0.32, 0.38, 0.48)
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 16
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"


def shoot(file, turn, at, width, height, focal, sunlight):
    camera.matrix_world = Matrix.Translation(at) @ turn.to_4x4()
    camera.data.lens = focal / width * camera.data.sensor_width
    sun.rotation_euler = look(*sunlight)[0].to_euler()
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)


output = Path(output).resolve()
if photos:
    record = json.loads((ROOT / "landmarks/photos" / f"{name}.json").read_text("utf-8"))["photos"]
    # 相机记的是转到实地朝向之后的坐标，这里把它转回建模时的坐标
    recipe = json.loads((ROOT / "landmarks" / f"{name}.json").read_text("utf-8"))
    yaw, center = recipe["yawDegrees"], Vector((*recipe["center"], 0))
    for key in photos:
        photo = record[key]
        pose = photo["camera"]
        azimuth = pose["azimuth"] + yaw
        turn, _ = look(azimuth, pose["altitude"], pose["roll"])
        # 太阳在相机背后偏右 45°，高 35°
        shoot(output.with_stem(f"{output.stem}-{key}"), turn, center + Matrix.Rotation(-radians(yaw), 3, "Z") @ Vector(pose["at"]), *photo["size"], pose["focalPx"], (azimuth - 45, -35))
else:
    for key, azimuth, altitude in (("north", 180, -12), ("east", 270, -12), ("south", 0, -12), ("west", 90, -12), ("top", 0, -80)):
        turn, ahead = look(azimuth, altitude)
        shoot(output.with_stem(f"{output.stem}-{key}"), turn, middle - ahead * reach * 1.6, 900, 700, 900 * 1.5, (azimuth - 45, -35))
