"""把几个互相穿插的实体融成一尊连续的塑像：体素重构，抹平，再精简到所要的面数。"""

import bmesh
import bpy
import numpy as np
from mathutils.kdtree import KDTree


class Clay:
    def __init__(self):
        self.v, self.f, self.count = [], [], 0

    def add(self, vertices, faces):
        self.v.append(np.asarray(vertices, float))
        self.f.extend([int(i) + self.count for i in face] for face in faces)
        self.count += len(vertices)

    def rings(self, rings):
        """一圈圈等点数的截面连成实体，两端封口；由下往上时逆时针给出。"""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        faces = [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(m - 1) for k in range(n)]
        self.add(rings.reshape(-1, 3), [*faces, list(range(n))[::-1], list(range((m - 1) * n, m * n))])

    def tube(self, path, radii, sides=12, squash=None):
        """沿路径的圆管，半径逐点给出；squash 为 (方向, 比例)，把截面沿这个方向压扁。"""
        path = np.asarray(path, float)
        radii = np.broadcast_to(np.asarray(radii, float), len(path))
        along = np.gradient(path, axis=0)
        along /= np.linalg.norm(along, axis=1, keepdims=True)
        side = np.cross(along[0], (0, 0, 1) if abs(along[0][2]) < 0.9 else (0, 1, 0))
        rings = []
        for p, a, r in zip(path, along, radii):
            side = side - a * (side @ a)
            side /= np.linalg.norm(side)
            over = np.cross(a, side)
            t = np.arange(sides) * 2 * np.pi / sides
            ring = r * (np.cos(t)[:, None] * side + np.sin(t)[:, None] * over)
            if squash:
                ring -= np.outer(ring @ np.asarray(squash[0], float), squash[0]) * (1 - squash[1])
            rings.append(p + ring)
        self.rings(rings)

    def bake(self, voxel, triangles, focus, care=0.4, smooth=1):
        """融合并精简，返回顶点、面与法线。focus 给出各点的重要程度（0 到 1），care 为它的分量。

        法线取自精简之前的细网格，面少了，眉眼与衣褶的明暗仍在。
        """
        mesh = bpy.data.meshes.new("clay")
        mesh.from_pydata(np.concatenate(self.v).tolist(), [], self.f)
        shape = bpy.data.objects.new("clay", mesh)
        bpy.context.collection.objects.link(shape)
        remesh = shape.modifiers.new("remesh", "REMESH")
        remesh.mode, remesh.voxel_size = "VOXEL", voxel
        soften = shape.modifiers.new("smooth", "SMOOTH")
        soften.factor, soften.iterations = 0.5, smooth
        self.settle(shape)
        self.largest(shape.data)
        fine = shape.data
        points = np.empty(len(fine.vertices) * 3)
        fine.vertices.foreach_get("co", points)
        points = points.reshape(-1, 3)
        normals = np.empty(len(points) * 3)
        fine.vertex_normals.foreach_get("vector", normals)
        normals = normals.reshape(-1, 3)
        tree = KDTree(len(points))
        for i, p in enumerate(points):
            tree.insert(p, i)
        tree.balance()
        group = shape.vertex_groups.new(name="focus")
        # 权重到 1 的点一个也不肯合并，会把别处的面挤光
        weight = np.round(focus(points) * 0.8, 1)
        for level in np.unique(weight):
            group.add(np.flatnonzero(weight == level).tolist(), float(level), "REPLACE")
        fine.calc_loop_triangles()
        reduce = shape.modifiers.new("reduce", "DECIMATE")
        reduce.ratio = triangles / len(fine.loop_triangles)
        reduce.vertex_group, reduce.invert_vertex_group, reduce.vertex_group_factor = "focus", True, care
        reduce.use_collapse_triangulate = True
        self.settle(shape)
        coarse = np.array([v.co for v in shape.data.vertices])
        faces = [tuple(p.vertices) for p in shape.data.polygons]
        bpy.data.objects.remove(shape)
        return coarse, faces, normals[[tree.find(p)[1] for p in coarse]]

    @staticmethod
    def settle(shape):
        done = bpy.data.meshes.new_from_object(shape.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        shape.modifiers.clear()
        shape.data = done

    @staticmethod
    def largest(mesh):
        """只留最大的一块，去掉口腔、眼窝里封住的空腔。"""
        root = list(range(len(mesh.vertices)))

        def find(i):
            while root[i] != i:
                root[i] = root[root[i]]
                i = root[i]
            return i

        for edge in mesh.edges:
            a, b = (find(i) for i in edge.vertices)
            root[a] = b
        owner = np.array([find(i) for i in range(len(root))])
        main = np.bincount(owner).argmax()
        shape = bmesh.new()
        shape.from_mesh(mesh)
        shape.verts.ensure_lookup_table()
        bmesh.ops.delete(shape, geom=[shape.verts[i] for i in np.flatnonzero(owner != main)], context="VERTS")
        shape.to_mesh(mesh)
        shape.free()
