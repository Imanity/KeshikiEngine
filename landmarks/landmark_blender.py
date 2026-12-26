"""各座地标共用的米制网格与导出。"""

from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

OUTPUT = Path(__file__).resolve().parents[1] / ".cache" / "landmarks"


def point(r, a, z):
    return Vector((r * cos(a), r * sin(a), z))


def outward(bearing):
    """方位角（度，自北向东）所指的水平方向。"""
    return Vector((sin(tau * bearing / 360), cos(tau * bearing / 360), 0))


def angles(n):
    return (tau * i / n for i in range(n))


class Part:
    """构件分组保存，几何在世界坐标中生成，导出时只做一次轴转换。"""

    def __init__(self):
        self.v, self.f, self.smooth = [], [], []

    def face(self, *indices, smooth=False):
        self.f.append(indices)
        self.smooth.append(smooth)

    def tube(self, start, end, r, n=8, cap=True):
        start, end = Vector(start), Vector(end)
        axis = (end - start).normalized()
        u = axis.cross(Vector((0, 0, 1) if abs(axis.z) < 0.95 else (0, 1, 0))).normalized()
        v = axis.cross(u)
        k = len(self.v)
        for c in (start, end):
            self.v.extend(c + r * (u * cos(a) + v * sin(a)) for a in angles(n))
        for i in range(n):
            j = (i + 1) % n
            self.face(k + i, k + j, k + j + n, k + i + n, smooth=True)
        if cap:
            self.face(*reversed(range(k, k + n)))
            self.face(*range(k + n, k + 2 * n))

    def shell(self, profile, n=48, close=False):
        # 逆时针截面依次给出 (半径, 高度)，同高台阶保留硬边。
        k = len(self.v)
        for r, z in profile:
            self.v.extend(point(r, a, z) for a in angles(n))
        for t in range(len(profile) if close else len(profile) - 1):
            p = (t + 1) % len(profile)
            a, b = k + n * t, k + n * p
            for i in range(n):
                j = (i + 1) % n
                self.face(a + i, a + j, b + j, b + i, smooth=profile[t][1] != profile[p][1])
        if not close:
            self.face(*reversed(range(k, k + n)))
            self.face(*range(len(self.v) - n, len(self.v)))

    def block(self, middle, ahead, width, depth, low, high):
        """竖直的方块：middle 为俯视的中心，ahead 为正面的朝向，depth 沿这个方向。"""
        ahead = Vector((ahead[0], ahead[1], 0)).normalized()
        side = Vector((-ahead.y, ahead.x, 0))
        k = len(self.v)
        for z in (low, high):
            for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                self.v.append(Vector((middle[0], middle[1], z)) + ahead * (u * depth / 2) + side * (w * width / 2))
        self.face(k + 3, k + 2, k + 1, k)
        self.face(k + 4, k + 5, k + 6, k + 7)
        for i in range(4):
            j = (i + 1) % 4
            self.face(k + i, k + j, k + j + 4, k + i + 4)

    def hoop(self, r, z, height, width, n=48):
        lo, hi = z - height / 2, z + height / 2
        self.shell([(r - width, lo), (r, lo), (r, hi), (r - width, hi)], n, True)

    def build(self, name, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.f)
        mesh.update()
        if mesh.validate():
            raise ValueError("无效网格 " + name)
        for polygon, smooth in zip(mesh.polygons, self.smooth):
            polygon.use_smooth = smooth
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        obj["material"] = material.name
        obj["color"] = material.diffuse_color[:3]
        bpy.context.collection.objects.link(obj)
        return obj


def material(name, rgb):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    if mat.node_tree:
        shader = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if shader:
            shader.inputs["Base Color"].default_value = mat.diffuse_color
    return mat


def export_model(name, title, height):
    bpy.context.scene["credit"] = f"{title} · Tamatamatori · CC BY 4.0"
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.clip_end = max(1000, height * 6)
            view.region_3d.view_distance = height * 17 / 12
            view.region_3d.view_location = (0, 0, height / 2)
            view.region_3d.view_rotation = Vector((1, 1.7, -0.15)).to_track_quat("-Z", "Y")
            view.shading.color_type = "MATERIAL"
            view.overlay.show_overlays = False
    OUTPUT.mkdir(exist_ok=True, parents=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / (name + ".blend")))
    result = bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / (name + ".glb")),
        export_format="GLB",
        export_yup=True,
        export_normals=True,
        # 材质只有名称与底色，记在构件的附加属性中；连同材质导出会打乱顶点的次序
        export_materials="NONE",
        export_extras=True,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_copyright="Tamatamatori | CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",
    )
    if "FINISHED" not in result:
        raise RuntimeError("GLB 导出失败")
