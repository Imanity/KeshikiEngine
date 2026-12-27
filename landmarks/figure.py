"""摆出一尊人像：基础人体按关节的位置转到所要的姿态。人像面朝 -y，x 向它自己的左侧，z 向上。"""

from math import cos, radians, sin
from pathlib import Path

import numpy as np

BODY = np.load(Path(__file__).parent / "figures" / "body.npz")
BONES = [str(name) for name in BODY["bones"]]
PARENT = BODY["parent"].astype(int)
HEAD, TAIL = BODY["head"].astype(float), BODY["tail"].astype(float)
SPINE = ("spine05", "spine04", "spine03", "spine02", "spine01")
NECK = ("neck01", "neck02", "neck03")
FINGERS = [[f"finger{i}-{j}" for j in (1, 2, 3)] for i in range(1, 6)]


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def frame(first, second):
    """以 first 为第一轴、second 大致为第二轴的正交基，按列排。"""
    a = unit(first)
    b = unit(np.asarray(second, float) - a * np.dot(second, a))
    return np.stack([a, b, np.cross(a, b)], 1)


def turning(before, after):
    """把一对方向转到另一对方向。"""
    return frame(*after) @ frame(*before).T


def spin(axis, degrees):
    x, y, z = unit(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    a = radians(degrees)
    return np.eye(3) + sin(a) * k + (1 - cos(a)) * k @ k


def between(a, b, share):
    """两个转动之间，按比例取一个。"""
    d = a.T @ b
    angle = np.degrees(np.arccos(np.clip((np.trace(d) - 1) / 2, -1, 1)))
    if angle < 1e-4:
        return a
    return a @ spin((d[2, 1] - d[1, 2], d[0, 2] - d[2, 0], d[1, 0] - d[0, 1]), angle * share)


def bone(name):
    return BONES.index(name)


def rest(a, b):
    return HEAD[bone(b)] - HEAD[bone(a)]


GROUPS = {"spine": ("spine", "root", "pelvis", "clavicle", "shoulder01"), "hand": ("wrist", "finger"), "foot": ("foot", "toe")}


def spread(amounts):
    """把按肢段给出的数分到各骨头上。"""
    names = {name.split(".")[0] for name in BONES}
    return {n: value for key, value in amounts.items() for n in names if n.startswith(GROUPS.get(key, key))}


class Pose:
    """joints 为各关节的位置（右侧 R 左侧 L，单位随意），只取它们之间的方向；长短由 stretch 与 girth 给出，
    即各肢段沿自身方向、垂直于自身方向的伸缩。head 为头的左转、低头与侧倾，lean 为整尊向左、向前倾，度；
    hands 为手指与掌心的朝向，不给则顺着前臂；curls 为手指弯曲的度数，五指相同时给一个数。"""

    def __init__(self, joints, stretch, girth, head, hands, curls, lean):
        self.stretch = spread(stretch)
        self.girth = self.stretch | spread(girth)
        at = {name: np.asarray(p, float) for name, p in joints.items()}
        self.turns, self.base = {}, np.zeros(3)
        hips = at["hip.L"] - at["hip.R"]
        waist = (at["hip.L"] + at["hip.R"]) / 2
        across = at["shoulder.L"] - at["shoulder.R"]
        chest, belly = at["neck"] - at["waist"], at["waist"] - waist
        up, left = (0, 0, 1), (1, 0, 0)
        pelvis = turning((left, up), (hips, belly))
        thorax = turning((up, left), (chest, across))
        self.turns["root"] = pelvis
        for i, name in enumerate(SPINE):
            self.turns[name] = between(pelvis, thorax, (i + 0.5) / 4.2 if i < 4 else 1)
        yaw, pitch, roll = head
        skull = spin(up, yaw) @ spin(left, pitch) @ spin((0, 1, 0), roll)
        for i, name in enumerate(NECK):
            self.turns[name] = between(thorax, skull, (i + 1) / 4)
        self.turns["head"] = skull
        for side in "RL":
            self.leg(side, at, pelvis)
            self.arm(side, at, thorax, hands.get(side), curls[side])
        tilt = spin((0, 1, 0), lean[0]) @ spin((1, 0, 0), lean[1])
        self.turns = {name: tilt @ turn for name, turn in self.turns.items()}

    def leg(self, side, at, pelvis):
        hip, knee, ankle, toe = (at[f"{n}.{side}"] for n in ("hip", "knee", "ankle", "toe"))
        self.turns[f"pelvis.{side}"] = pelvis
        ahead = (toe - ankle) * (1, 1, 0)
        names = [f"{n}.{side}" for n in ("upperleg01", "lowerleg01", "foot", "toe1-1")]
        front = (0, -1, 0)
        for start, end, bones in (
            (knee - hip, rest(names[0], names[1]), ("upperleg01", "upperleg02")),
            (ankle - knee, rest(names[1], names[2]), ("lowerleg01", "lowerleg02")),
        ):
            for name in bones:
                self.turns[f"{name}.{side}"] = turning((end, front), (start, ahead))
        sole = rest(names[2], names[3])
        self.turns[names[2]] = turning((sole, (0, 0, 1)), (toe - ankle, (0, 0, 1)))
        self.turns[names[3]] = self.turns[names[2]]

    def arm(self, side, at, thorax, hand, curl):
        shoulder, elbow, wrist = (at[f"{n}.{side}"] for n in ("shoulder", "elbow", "wrist"))
        names = [f"{n}.{side}" for n in ("clavicle", "upperarm01", "lowerarm01", "wrist", "finger3-1")]
        collar, upper, lower, palm = (rest(a, b) for a, b in zip(names, names[1:]))
        lift = unit(elbow - shoulder)
        # 抬起手臂时锁骨跟着抬起
        root = unit(thorax @ collar)
        raised = max(0.0, float(np.dot(lift, thorax @ np.array((0, 0, 1)))) + 0.3) * 0.42
        girdle = turning((collar, (0, 1, 0)), (root + raised * (thorax @ np.array((0, 0, 1))), thorax @ np.array((0, 1, 0))))
        self.turns[f"clavicle.{side}"] = girdle
        self.turns[f"shoulder01.{side}"] = girdle
        hinge, bend = np.cross(upper, lower), np.cross(elbow - shoulder, wrist - elbow)
        high = turning((upper, hinge), (elbow - shoulder, bend))
        low = turning((lower, hinge), (wrist - elbow, bend))
        self.turns[f"upperarm01.{side}"] = between(turning((upper, (0, 1, 0)), (elbow - shoulder, girdle @ np.array((0, 1, 0)))), high, 0.5)
        self.turns[f"upperarm02.{side}"] = high
        self.turns[f"lowerarm01.{side}"] = low
        # 掌心的朝向：中指指根的方向与食指、小指指根连线的叉积
        knuckles = rest(f"finger2-1.{side}", f"finger5-1.{side}")
        inside = np.cross(palm, knuckles) * (1 if side == "R" else -1)
        fist = low if hand is None else turning((palm, inside), hand)
        self.turns[f"wrist.{side}"] = fist
        self.turns[f"lowerarm02.{side}"] = between(low, fist, 0.45)
        curl = [curl] * 5 if np.isscalar(curl) else curl
        for finger, amount in zip(FINGERS, curl):
            along = rest(f"{finger[0]}.{side}", f"{finger[1]}.{side}")
            gather = np.eye(3)
            if finger is FINGERS[0]:
                axis = np.cross(along, knuckles + inside)
            else:
                axis = np.cross(palm, inside)
                # 基础人体张着手指，并拢大半
                flat = along - unit(inside) * (along @ unit(inside))
                gather = between(np.eye(3), turning((flat, inside), (palm, inside)), 0.75)
            for j, name in enumerate(finger):
                self.turns[f"{name}.{side}"] = fist @ spin(axis, amount * (j + 0.9)) @ gather

    def plant(self, feet, support):
        """让两只脚踩在 0 上：feet 为各脚的 (脚尖朝向, 脚跟抬起的度数)，support 一侧的腿站直。"""
        self.place()
        sizes = self.stretch
        targets = {}
        for side, (yaw, heel) in feet.items():
            foot, toe = bone(f"foot.{side}"), bone(f"toe1-1.{side}")
            flat = spin((0, 0, 1), yaw)
            self.turns[BONES[toe]] = flat
            self.turns[BONES[foot]] = flat @ spin((1, 0, 0), heel)
            ball = self.turns[BONES[foot]] @ (HEAD[toe] - HEAD[foot]) * sizes.get("foot", 1)
            targets[side] = np.array([*self.heads[foot][:2], HEAD[toe][2] * sizes.get("foot", 1) - ball[2]])
        lengths = [np.linalg.norm(rest(f"{a}.R", f"{b}.R")) * sizes.get(a, 1) for a, b in (("upperleg01", "lowerleg01"), ("lowerleg01", "foot"))]
        whole = sum(lengths)
        hip = self.heads[bone(f"upperleg01.{support}")]
        away = np.linalg.norm((targets[support] - hip)[:2])
        lift = targets[support][2] + np.sqrt((0.997 * whole) ** 2 - away**2) - hip[2]
        for side, target in targets.items():
            hip = self.heads[bone(f"upperleg01.{side}")] + (0, 0, lift)
            ahead = spin((0, 0, 1), feet[side][0] * 0.7) @ np.array((0, -1.0, 0))
            reach = min(np.linalg.norm(target - hip), 0.998 * whole)
            toward = unit(target - hip)
            bend = unit(ahead - toward * (ahead @ toward))
            half = (lengths[0] ** 2 - lengths[1] ** 2 + reach**2) / (2 * reach)
            knee = hip + toward * half + bend * np.sqrt(max(lengths[0] ** 2 - half**2, 0))
            for start, a, b, c in ((knee - hip, "upperleg01", "lowerleg01", "upperleg02"), (hip + toward * reach - knee, "lowerleg01", "foot", "lowerleg02")):
                turn = turning((rest(f"{a}.{side}", f"{b}.{side}"), (0, -1, 0)), (start, ahead))
                self.turns[f"{a}.{side}"] = self.turns[f"{c}.{side}"] = turn
        self.base = np.array((0, 0, lift))
        self.place()

    def carry(self, name, points):
        """原姿态中随着某根骨头的点，摆好之后在哪里。"""
        i = bone(name)
        return (np.asarray(points, float) - HEAD[i]) @ self.matrices[i].T + self.heads[i]

    def place(self):
        """由各骨头的转动与伸缩，求它们的矩阵与起点。"""
        matrices, heads = [], []
        for i, name in enumerate(BONES):
            up, key = PARENT[i], name.split(".")[0]
            along = unit(TAIL[i] - HEAD[i])
            thick = self.girth.get(key, 1)
            grow = np.eye(3) * thick + (self.stretch.get(key, 1) - thick) * np.outer(along, along)
            matrices.append(self.turns[name] @ grow)
            heads.append(self.base if up < 0 else heads[up] + matrices[up] @ (HEAD[i] - HEAD[up]))
        self.matrices, self.heads = np.array(matrices), np.array(heads)

    def skin(self, body):
        """蒙皮：body 为原姿态的顶点，返回摆好之后的。"""
        index, weight = BODY["wi"].astype(int), BODY["ww"].astype(float)
        weight /= weight.sum(1, keepdims=True)
        moved = np.einsum("nkij,nkj->nki", self.matrices[index], body[:, None] - HEAD[index]) + self.heads[index]
        return (moved * weight[..., None]).sum(1)
