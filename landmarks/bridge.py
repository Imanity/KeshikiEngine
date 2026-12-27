"""桥共用的构件：沿中线扫出的桥面与栏杆，以及两点之间的杆件。"""

from bisect import bisect_right

from mathutils import Vector

UP = Vector((0, 0, 1))


class Line:
    """登记里的桥面中线。里程由起点沿水平方向量，t 向左为正。"""

    def __init__(self, points):
        self.points = [Vector(p) for p in points]
        ahead = [(b - a).to_2d().normalized() for a, b in zip(self.points, self.points[1:])]
        self.ahead = ahead
        self.marks = [0.0]
        for a, b in zip(self.points, self.points[1:]):
            self.marks.append(self.marks[-1] + (b - a).to_2d().length)
        self.length = self.marks[-1]
        # 转弯处取前后两段的平均方向，才不会断开
        joints = [(a + b).normalized() for a, b in zip(ahead, ahead[1:])]
        self.turns = [ahead[0], *joints, ahead[-1]]

    def at(self, s, t=0.0, dz=0.0):
        """里程 s、向左 t、高出桥面 dz 的一点。"""
        i = min(max(bisect_right(self.marks, s) - 1, 0), len(self.ahead) - 1)
        share = (s - self.marks[i]) / (self.marks[i + 1] - self.marks[i])
        middle = self.points[i].lerp(self.points[i + 1], share)
        toward = self.turns[i].lerp(self.turns[i + 1], share).normalized()
        return middle + Vector((-toward.y * t, toward.x * t, dz))

    def toward(self, s):
        return (self.at(min(s + 1, self.length)) - self.at(max(s - 1, 0))).to_2d().normalized()

    def stations(self, start, end):
        return [start, *(m for m in self.marks if start + 0.5 < m < end - 0.5), end]


def sweep(part, line, start, end, ring, caps=True):
    """沿中线扫过的截面。ring 为 (t, dz)，顺着前进的方向看顺时针；dz 前加 "=" 的为绝对高度。"""
    stations = line.stations(start, end)
    n, first = len(ring), len(part.v)
    for s in stations:
        for t, dz in ring:
            corner = line.at(s, t, 0 if isinstance(dz, str) else dz)
            if isinstance(dz, str):
                corner.z = float(dz[1:])
            part.v.append(corner)
    for i in range(len(stations) - 1):
        a, b = first + i * n, first + (i + 1) * n
        for k in range(n):
            j = (k + 1) % n
            part.face(a + k, a + j, b + j, b + k)
    if caps:
        part.face(*range(first + n - 1, first - 1, -1))
        part.face(*range(len(part.v) - n, len(part.v)))


def strip(part, line, start, end, left, right, dz):
    """朝上的一条，例如路面与标线。"""
    first = len(part.v)
    stations = line.stations(start, end)
    for s in stations:
        part.v.extend((line.at(s, left, dz), line.at(s, right, dz)))
    for i in range(len(stations) - 1):
        a = first + 2 * i
        part.face(a, a + 1, a + 3, a + 2)


def beam(part, start, end, width, depth, side):
    """两点之间的箱形杆件：width 沿 side，depth 在杆件与 side 之外的第三个方向。"""
    start, end, side = Vector(start), Vector(end), Vector(side).normalized()
    along = (end - start).normalized()
    side = (side - along * side.dot(along)).normalized()
    over = along.cross(side)
    k = len(part.v)
    for middle in (start, end):
        for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            part.v.append(middle + side * (u * width / 2) + over * (v * depth / 2))
    part.face(k + 3, k + 2, k + 1, k)
    part.face(k + 4, k + 5, k + 6, k + 7)
    for i in range(4):
        j = (i + 1) % 4
        part.face(k + i, k + j, k + j + 4, k + i + 4)


def column(part, middle, ahead, bottom, top, low, high, cut=0.0):
    """上下两端大小可以不同的墩：bottom 与 top 为 (顺桥向, 横桥向) 的长度，cut 为抹去的棱角。"""
    ahead = Vector((ahead[0], ahead[1], 0)).normalized()
    side = UP.cross(ahead)
    k = len(part.v)
    corners = 8 if cut else 4
    for (length, width), z in ((bottom, low), (top, high)):
        x, y = length / 2, width / 2
        ring = (
            [(x, -y + cut), (x, y - cut), (x - cut, y), (-x + cut, y), (-x, y - cut), (-x, -y + cut), (-x + cut, -y), (x - cut, -y)]
            if cut
            else [(x, -y), (x, y), (-x, y), (-x, -y)]
        )
        for u, v in ring:
            part.v.append(Vector((middle[0], middle[1], z)) + ahead * u + side * v)
    part.face(*range(k + corners - 1, k - 1, -1))
    part.face(*range(k + corners, k + 2 * corners))
    for i in range(corners):
        j = (i + 1) % corners
        part.face(k + i, k + j, k + j + corners, k + i + corners)


def posts(part, line, start, end, every, t, low, high, size):
    """栏杆的立柱。"""
    count = max(1, round((end - start) / every))
    for i in range(count + 1):
        s = start + (end - start) * i / count
        part.block(line.at(s, t).to_2d(), line.toward(s), size, size, line.at(s, t).z + low, line.at(s, t).z + high)
