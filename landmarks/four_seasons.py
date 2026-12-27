"""幣舞桥上「道东的四季」四尊铜像：姿态由照片求得，衣物、发型与底座照着照片塑出。

原作：「春」舟越保武、「夏」佐藤忠良、「秋」柳原义达、「冬」本乡新。人像面朝 -y，x 向它自己的左侧。
各关节的位置以身高为 1，由各个方向的照片联合求解。
"""

import numpy as np
from clay import Clay
from figure import BODY, BONES, Pose, bone

FACES = BODY["f"].astype(int)
REST = BODY["v"].astype(float)
WEIGHTS = np.zeros((len(REST), len(BONES)))
np.put_along_axis(WEIGHTS, BODY["wi"].astype(int), BODY["ww"] / 255.0, 1)

SPRING = {
    "neck": (0.005, 0.046, 0.833),
    "waist": (0.013, 0.056, 0.601),
    "hip.R": (-0.079, 0.050, 0.467),
    "hip.L": (0.050, 0.020, 0.461),
    "shoulder.R": (-0.090, 0.105, 0.767),
    "shoulder.L": (0.097, 0.011, 0.764),
    "elbow.R": (-0.108, 0.130, 0.600),
    "wrist.R": (-0.167, 0.127, 0.452),
    "elbow.L": (0.134, 0.068, 0.584),
    "wrist.L": (0.172, 0.021, 0.463),
    "knee.R": (-0.070, -0.003, 0.262),
    "ankle.R": (-0.045, 0.049, 0.043),
    "toe.R": (-0.082, -0.069, 0.012),
    "knee.L": (0.028, 0.059, 0.235),
    "ankle.L": (0.035, 0.117, 0.032),
    "toe.L": (0.061, 0.090, 0.019),
}
SUMMER = {
    "neck": (-0.018, 0.073, 0.749),
    "waist": (0.007, 0.048, 0.543),
    "hip.R": (-0.042, 0.035, 0.448),
    "hip.L": (0.083, 0.032, 0.476),
    "shoulder.R": (-0.096, 0.033, 0.696),
    "shoulder.L": (0.079, -0.033, 0.782),
    "elbow.R": (-0.252, 0.074, 0.667),
    "wrist.R": (-0.238, 0.001, 0.825),
    "elbow.L": (0.124, -0.121, 0.860),
    "wrist.L": (-0.008, -0.147, 0.943),
    "knee.R": (-0.075, -0.024, 0.223),
    "ankle.R": (-0.090, -0.093, 0.061),
    "toe.R": (-0.135, -0.211, -0.019),
    "knee.L": (0.049, 0.057, 0.225),
    "ankle.L": (0.011, 0.072, 0.035),
    "toe.L": (0.011, -0.001, 0.013),
}
AUTUMN = {
    "neck": (-0.032, 0.021, 0.825),
    "waist": (-0.008, 0.031, 0.616),
    "hip.R": (-0.069, 0.059, 0.505),
    "hip.L": (0.050, 0.014, 0.517),
    "shoulder.R": (-0.111, 0.001, 0.792),
    "shoulder.L": (0.074, 0.061, 0.795),
    "elbow.R": (-0.107, 0.055, 0.605),
    "wrist.R": (-0.082, 0.105, 0.448),
    "elbow.L": (0.091, 0.098, 0.634),
    "wrist.L": (0.124, -0.062, 0.642),
    "knee.R": (-0.076, 0.041, 0.299),
    "ankle.R": (-0.049, 0.055, 0.030),
    "toe.R": (-0.032, -0.111, -0.023),
    "knee.L": (0.048, -0.023, 0.292),
    "ankle.L": (0.048, 0.074, 0.049),
    "toe.L": (0.072, 0.030, -0.008),
}
WINTER = {
    "neck": (0.032, 0.066, 0.822),
    "waist": (0.037, 0.050, 0.631),
    "hip.R": (-0.059, 0.058, 0.514),
    "hip.L": (0.063, 0.096, 0.505),
    "shoulder.R": (-0.081, -0.003, 0.795),
    "shoulder.L": (0.078, -0.000, 0.798),
    "elbow.R": (-0.264, 0.066, 0.874),
    "wrist.R": (-0.154, -0.034, 1.016),
    "elbow.L": (0.094, -0.040, 0.964),
    "wrist.L": (-0.064, 0.020, 0.992),
    "knee.R": (-0.030, 0.060, 0.304),
    "ankle.R": (0.004, 0.072, 0.027),
    "toe.R": (0.025, -0.092, -0.051),
    "knee.L": (0.063, 0.128, 0.293),
    "ankle.L": (0.060, 0.226, 0.024),
    "toe.L": (0.093, 0.206, -0.007),
}

# 各肢段相对基础人体的长与粗，由照片求得
SPRING_SIZES = {
    "spine": (0.985, 0.925),
    "neck": (1.055, 1.077),
    "head": (0.965, 0.965),
    "upperarm": (1.080, 0.959),
    "lowerarm": (1.146, 1.028),
    "hand": (0.934, 0.934),
    "upperleg": (1.040, 1.013),
    "lowerleg": (0.925, 1.072),
    "foot": (1.029, 1.029),
}
SUMMER_SIZES = {
    "spine": (0.978, 1.051),
    "neck": (1.039, 1.032),
    "head": (1.005, 1.005),
    "upperarm": (1.086, 1.022),
    "lowerarm": (1.152, 1.022),
    "hand": (0.975, 0.975),
    "upperleg": (1.008, 0.877),
    "lowerleg": (0.857, 0.957),
    "foot": (1.024, 1.024),
}
AUTUMN_SIZES = {
    "spine": (1.011, 1.094),
    "neck": (1.021, 1.051),
    "head": (1.000, 1.000),
    "upperarm": (1.048, 0.955),
    "lowerarm": (1.076, 1.030),
    "hand": (0.986, 0.986),
    "upperleg": (1.021, 0.999),
    "lowerleg": (0.971, 1.015),
    "foot": (1.074, 1.074),
}
WINTER_SIZES = {
    "spine": (0.907, 0.935),
    "neck": (0.948, 1.110),
    "head": (0.996, 0.996),
    "upperarm": (1.187, 1.022),
    "lowerarm": (1.239, 1.039),
    "hand": (0.972, 0.972),
    "upperleg": (0.998, 0.936),
    "lowerleg": (1.090, 0.945),
    "foot": (0.967, 0.967),
}


def share(*names):
    """各点随这些骨头而动的比例。"""
    return WEIGHTS[:, [i for i, name in enumerate(BONES) if name.startswith(names)]].sum(1)


ON_HEAD = share("head")
ON_ARM = share("shoulder", "upperarm", "lowerarm", "wrist", "finger")


def step(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def normals(v):
    a, b, c, d = (v[FACES[:, k]] for k in range(4))
    each = np.cross(c - a, d - b)
    total = np.zeros_like(v)
    for k in range(4):
        np.add.at(total, FACES[:, k], each)
    return total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-12)


NORMAL = normals(REST)
SKULL = np.array((0, -0.028, 0.935))
# 发际线：由正面 0° 绕到脑后 180° 的高度
HAIRLINE = ((0, 35, 60, 80, 100, 125, 180), (0.973, 0.969, 0.955, 0.944, 0.934, 0.905, 0.893))


def hair(thickness, strands=0, line=HAIRLINE, curl=0.0):
    """头发：发际线以上沿法线垫高，strands 为向后梳的发丝条数，curl 为卷曲的起伏。"""
    d = REST - SKULL
    around = np.degrees(np.arctan2(np.abs(d[:, 0]), -d[:, 1]))
    amount = step((REST[:, 2] - np.interp(around, *line)) / 0.009) * step((ON_HEAD - 0.2) / 0.4)
    wave = np.zeros(len(REST))
    if strands:
        wave += 0.0016 * np.sin(strands * np.arctan2(REST[:, 0], REST[:, 2] - 0.925))
    if curl:
        x, y, z = (REST * 210).T
        wave += curl * (np.sin(x + 2 * np.sin(z * 0.7)) * np.sin(z + 1.7 * np.sin(y * 0.8)) + 0.5 * np.sin(1.9 * y + z))
    return (amount * (thickness + wave))[:, None] * NORMAL


def crease(v, start, end, width, height, front=True):
    """贴身的布上一道细褶：正面投影上由 start 到 end 的一条线，两端渐隐。"""
    p, a, b = v[:, [0, 2]], np.array(start), np.array(end)
    t = (p - a) @ (b - a) / ((b - a) @ (b - a))
    away = np.linalg.norm(p - a - np.clip(t, 0, 1)[:, None] * (b - a), axis=1)
    facing = step((NORMAL[:, 1] * (-1 if front else 1) - 0.15) / 0.45)
    return height * np.exp(-((away / width) ** 2)) * step(np.minimum(t, 1 - t) * 6 + 0.35) * facing * (1 - step(ON_ARM * 2 - 0.4))


def outline(v, z, bins, reach=0.012):
    """高度 z 附近的一圈：逐方向的实际半径与外包的半径，以及圈心。"""
    ring = v[np.abs(v[:, 2] - z) < reach][:, :2]
    middle = (ring.min(0) + ring.max(0)) / 2
    d = ring - middle
    turn = np.arange(bins) * 2 * np.pi / bins
    toward = np.stack([np.cos(turn), np.sin(turn)], 1)
    support = (d @ toward.T).max(0)
    # 支撑函数换成外包轮廓上的半径
    facing = toward @ toward.T
    hull = np.where(facing > 0.05, support[None, :] / np.maximum(facing, 0.05), 9).min(1)
    where = np.round(np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi) * bins).astype(int) % bins
    actual = np.zeros(bins)
    np.maximum.at(actual, where, np.linalg.norm(d, axis=1))
    known = np.flatnonzero(actual)
    actual = np.interp(np.arange(bins), known, actual[known], period=bins)
    return middle, np.minimum(actual, hull), hull


def between_feet(pose, x=0.0, y=0.0):
    """两脚中央，再挪开 (x, y)。"""
    spots = [pose.heads[bone(f"{name}.{side}")] for name in ("foot", "toe1-1") for side in "RL"]
    return np.mean(spots, axis=0)[:2] + (x, y)


def pedestal(middle, radii, layers, height, top=0.0, lumps=0.0, sides=40, power=2.0, turn=0.0):
    """铜像自带的底座：layers 为由下往上各层的 (半径倍数, 高度比例)，power 越大越方。"""
    t = np.arange(sides) * 2 * np.pi / sides
    c, s = np.cos(t), np.sin(t)
    unit = (np.abs(c) ** power + np.abs(s) ** power) ** (-1 / power)
    a, b = np.cos(turn), np.sin(turn)
    rings = []
    for grow, level in layers:
        rough = 1 + lumps * (np.sin(3 * t + 5 * level) + 0.7 * np.sin(5 * t - 3 * level + 1) + 0.5 * np.sin(8 * t + 9 * level))
        x, y = radii[0] * unit * c * grow * rough, radii[1] * unit * s * grow * rough
        rings.append(np.stack([middle[0] + a * x - b * y, middle[1] + b * x + a * y, np.full(sides, top - height * (1 - level))], 1))
    stand = Clay()
    stand.rings(rings)
    return stand.v[0], stand.f


def finish(clay, pose, stand, height, triangles, detail):
    """烤成一尊，按总高换成米，铜底座的底面落在 0、中心落在原点。detail 为需要多留些面的骨头。"""
    spots = [(pose.heads[bone(name)], reach) for name, reach in detail]

    def focus(points):
        near = [np.clip(1.5 - np.linalg.norm(points - at, axis=1) / reach, 0, 1) for at, reach in spots]
        return np.max(near, axis=0)

    v, f, n = clay.bake(0.0014, triangles, focus, smooth=2)
    base, sides = stand
    low = base[:, 2].min()
    middle = np.array((*(base.min(0) + base.max(0))[:2] / 2, low))
    grow = height / (v[:, 2].max() - low)
    return ((v - middle) * grow, f, n), ((base - middle) * grow, sides)


DETAIL = (("head", 0.085), ("wrist.R", 0.05), ("wrist.L", 0.05), ("foot.R", 0.05), ("foot.L", 0.05))


def calm(v):
    """胸前与腹下抹平，只留大的形。"""
    v = v.copy()
    spots = [np.array((0.0, v[(np.abs(v[:, 0]) < 0.01) & (np.abs(v[:, 2] - 0.48) < 0.03), 1].mean(), 0.482))]
    for side in (-1, 1):
        bust = np.flatnonzero((v[:, 0] * side > 0.01) & (np.abs(v[:, 0]) < 0.08) & (np.abs(v[:, 2] - 0.73) < 0.05))
        spots.append(v[bust[v[bust, 1].argmin()]])
    soft = np.zeros(len(v))
    for spot, reach in zip(spots, (0.036, 0.016, 0.016)):
        soft = np.maximum(soft, 1 - step(np.linalg.norm(v - spot, axis=1) / reach - 0.3))
    ends = np.concatenate([FACES[:, [k, (k + 1) % 4]] for k in range(4)])
    ends = np.concatenate([ends, ends[:, ::-1]])
    count = np.bincount(ends[:, 0], minlength=len(v))[:, None]
    for _ in range(60):
        around = np.zeros_like(v)
        np.add.at(around, ends[:, 0], v[ends[:, 1]])
        v += (around / count - v) * (0.6 * soft)[:, None]
    return v


# 手指照塑像加粗一点，不然抹平以后只剩尖刺
THICKER = 0.0017 * share("finger")[:, None] * NORMAL


def cast(joints, sizes, feet, relief, **turns):
    """摆好姿态，两只脚踩在 0 上，由右脚承重。sizes 为各肢段的 (长, 粗)。"""
    pose = Pose(joints, *({name: size[k] for name, size in sizes.items()} for k in (0, 1)), **turns)
    pose.plant(feet, "R")
    v = pose.skin(calm(REST) + relief + THICKER)
    clay = Clay()
    clay.add(v, FACES)
    return pose, v, clay


def fist(clay, pose, side, radius):
    """握拳时把手心填实。"""
    middle = (pose.heads[bone(f"finger3-1.{side}")] + pose.heads[bone(f"finger3-3.{side}")] + pose.heads[bone(f"finger2-2.{side}")]) / 3
    t = np.linspace(-1, 1, 9)
    ahead = pose.heads[bone(f"finger2-1.{side}")] - pose.heads[bone(f"finger5-1.{side}")]
    clay.tube(middle + np.outer(t, ahead) * 0.62, radius * np.sqrt(np.maximum(1 - (t * 0.97) ** 2, 0.05)), 14)


def spring(height, triangles):
    """「春」：薄布由右肩斜缠到脚踝，右膝以下露在外面，长发束在颈后。"""
    cloth = np.zeros(len(REST))
    for start, end, width, size in (
        ((-0.055, 0.825), (0.02, 0.735), 0.006, 0.006),
        ((-0.068, 0.815), (0.005, 0.72), 0.005, 0.004),
        ((-0.04, 0.83), (0.03, 0.755), 0.004, 0.004),
        ((0.0, 0.72), (0.085, 0.655), 0.005, 0.005),
        ((-0.01, 0.70), (0.08, 0.62), 0.005, 0.004),
        ((0.02, 0.735), (0.095, 0.70), 0.005, 0.005),
        ((-0.06, 0.70), (-0.05, 0.56), 0.004, 0.0025),
        ((-0.03, 0.69), (-0.02, 0.57), 0.004, 0.0025),
        ((0.05, 0.63), (0.02, 0.53), 0.005, 0.003),
        ((-0.07, 0.56), (-0.075, 0.40), 0.004, 0.003),
        ((-0.05, 0.50), (-0.06, 0.34), 0.004, 0.0025),
    ):
        cloth += crease(REST, start, end, width, size) + crease(REST, start, end, width, size * 0.8, front=False)
    # 布的上缘：右肩整个盖住，斜着落到左腋下
    neckline = np.interp(REST[:, 0], (-0.06, -0.045, -0.02, 0.012, 0.05, 0.1), (0.9, 0.838, 0.79, 0.752, 0.742, 0.74))
    cloth += 0.0035 * step((neckline - REST[:, 2]) / 0.004) * step((0.35 - ON_ARM) / 0.2) * (REST[:, 2] > 0.3)
    relief = hair(0.007, strands=13) + cloth[:, None] * NORMAL
    hands = {"R": ((-0.45, -0.1, -0.88), (0.5, -0.6, -0.2)), "L": ((0.3, -0.1, -0.95), (-0.75, -0.6, -0.1))}
    pose, v, clay = cast(SPRING, SPRING_SIZES, {"R": (-20, 0), "L": (46, 0)}, relief, head=(-28, 2, 2), lean=(1.7, 3.2), hands=hands, curls={"R": 12, "L": 12})
    wrap(clay, pose, v[ON_ARM < 0.1])
    tail = [(0, 0.015, 0.916), (0, 0.034, 0.916), (0, 0.047, 0.902), (0, 0.047, 0.878), (0, 0.039, 0.854), (0, 0.030, 0.834)]
    clay.tube(pose.carry("head", tail), (0.011, 0.012, 0.017, 0.017, 0.012, 0.004), squash=(pose.matrices[bone("head")] @ (0, 1, 0), 0.8))
    stand = pedestal(between_feet(pose, 0.02, 0.0), (0.139, 0.139), ((1.2, 0), (1.18, 0.15), (1.04, 0.92), (0.98, 1)), 0.075, 0.003, 0.004)
    return finish(clay, pose, stand, height, triangles, DETAIL)


# 「春」裙布的下缘，由她的左侧起绕过背后：(角度, 高度)
HEM = ((0, 40, 90, 135, 180, 225, 255, 270, 290, 310, 335, 360), (0.05, 0.055, 0.12, 0.2, 0.262, 0.268, 0.2, 0.15, 0.1, 0.07, 0.05, 0.05))


def wrap(clay, pose, legs, bins=240, top=0.56):
    """两腿之间绷开的裙布：截面取双腿的外包，向内收一点，绷开处起竖褶。"""
    turn = np.arange(bins) * 360 / bins
    hem = np.interp(turn, *HEM) + 0.004 * np.sin(np.radians(turn * 5)) + 0.0025 * np.sin(np.radians(turn * 9 + 40))
    knee, ankle = pose.heads[bone("lowerleg01.L")], pose.heads[bone("foot.L")]
    near = legs[np.linalg.norm(legs[:, :2] - knee[:2], axis=1) < 0.075]
    calf = near[np.abs(near[:, 2] - knee[2]) < 0.015]
    levels = np.linspace(0.035, top, 54)
    rows = []
    for z in levels:
        # 小腿往后收，布却由膝处垂下
        fall = np.clip((knee[2] - z) / (knee[2] - ankle[2]), 0, 1)
        hung = calf + (ankle - knee) * (fall * 0.55, fall * 0.8, 0)
        hung[:, 2] = z
        middle, actual, hull = outline(np.concatenate([legs, hung]) if fall > 0 else legs, z, bins)
        gap = step((hull - actual) / 0.02)
        r = actual + (hull - actual) * 0.82
        r = np.convolve(np.r_[r[-8:], r, r[:8]], np.hanning(19)[1:-1] / np.hanning(19).sum(), "valid")
        # 长褶由胯下垂到下缘，越往下越深
        fold = np.sin(np.radians(turn * 26)) + 0.6 * np.sin(np.radians(turn * 15 + 50) + 2 * z)
        deep = step((top - z) / 0.22)
        r += 0.004 + (0.0042 * gap + 0.0014) * deep * fold - 0.012 * step((z - top + 0.09) / 0.09)
        a = np.radians(turn)
        rows.append(np.stack([middle[0] + r * np.cos(a), middle[1] + r * np.sin(a)], 1))
    rows = np.array(rows)
    for _ in range(4):
        rows[1:-1] = (rows[:-2] + 2 * rows[1:-1] + rows[2:]) / 4

    def ring(z, grow=1.0):
        at = np.interp(z, levels, np.arange(len(levels)))
        low = np.minimum(at.astype(int), len(levels) - 2)
        k = np.arange(bins)
        flat = rows[low, k] + (rows[low + 1, k] - rows[low, k]) * (at - low)[:, None]
        middle = flat.mean(0)
        return np.column_stack([middle + (flat - middle) * grow, z])

    inside = [ring(hem + 0.045, 0.6), ring(hem + 0.022, 0.86), ring(hem + 0.003, 0.96)]
    clay.rings([*inside, *(ring(hem + 0.006 + (top - hem - 0.006) * t) for t in np.linspace(0, 1, 46))])


def along(points, count):
    """过各点的平滑曲线（Catmull-Rom）。"""
    p = np.asarray(points, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for t in np.linspace(0, len(p) - 3 - 1e-9, count):
        i, s = int(t), t - int(t)
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s**2 + (3 * b - a - 3 * c + d) * s**3))
    return np.array(out)


def braid(clay, path, radius, pitch):
    """三股辫。"""
    path = along(path, 90)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    ahead = np.gradient(path, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.cross(ahead, (0, 1, 0))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    over = np.cross(ahead, side)
    for k in range(3):
        phase = 2 * np.pi * (run / pitch + k / 3)
        strand = path + radius * (np.sin(phase)[:, None] * side * 0.62 + np.sin(2 * phase)[:, None] * over * 0.42)
        clay.tube(strand, radius * 0.62, 8)


def sleeve(clay, start, end, radius, sag, seed):
    """褪到手臂上的衣袖：绕臂一圈圈的皱褶。"""
    t = np.linspace(0, 1, 70)[:, None]
    path = start + (end - start) * t + np.array((0, 0, -sag)) * np.sin(np.pi * t)
    ahead = (end - start) / np.linalg.norm(end - start)
    side = np.cross(ahead, (0, 1, 0))
    side /= np.linalg.norm(side)
    over = np.cross(ahead, side)
    a = np.arange(48) * 2 * np.pi / 48
    # 皱褶横着绕臂，疏密深浅都不规则；朝下的一侧更松
    chance = np.random.default_rng(seed)
    waves = [(chance.uniform(2, 13), chance.integers(-2, 3), chance.uniform(0, 2 * np.pi)) for _ in range(16)]
    rings = []
    for p, s in zip(path, t[:, 0]):
        warp = s + 0.035 * np.sin(a + 7 * s) + 0.02 * np.sin(2 * a - 11 * s)
        crumple = sum(np.sin(2 * np.pi * f * warp + k * a + q) / (1 + f / 6) for f, k, q in waves) / 4
        ring = np.cos(a)[:, None] * side + np.sin(a)[:, None] * over
        slack = np.maximum(-ring[:, 2], 0) * (0.012 * np.sin(np.pi * s) + 0.004 * np.sin(9 * s + seed))
        r = radius * (0.86 + 0.12 * np.sin(np.pi * s) ** 0.6) + 0.0042 * crumple + slack
        rings.append(p + r[:, None] * ring)
    clay.rings(rings)


def summer(height, triangles):
    """「夏」：衣衫褪到两臂与背后，右手拽着辫梢，左臂举过头顶。"""
    hands = {"R": ((-0.25, -0.35, 0.9), (0.75, -0.6, 0.0)), "L": ((-0.80, -0.42, 0.42), (-0.35, 0.2, -0.9))}
    curls = {"R": (20, 58, 64, 64, 60), "L": -4}
    pose, v, clay = cast(SUMMER, SUMMER_SIZES, {"R": (-32, 0), "L": (0, 0)}, hair(0.005, curl=0.0016), head=(6, -2, 3), lean=(1.0, 3.2), hands=hands, curls=curls)
    spot = lambda name: pose.heads[bone(name)]
    grip = (spot("finger3-1.R") + spot("finger3-3.R") + spot("finger4-2.R") + spot("wrist.R")) / 4
    nape = pose.carry("head", [(-0.02, 0.02, 0.905)])[0]
    tip = grip + np.array(((-0.030, -0.010, 0.004), (-0.044, -0.012, 0.034)))
    braid(clay, (nape, nape + (grip - nape) * 0.28 + (0, 0.012, -0.022), nape + (grip - nape) * 0.62 + (0, 0.008, -0.022), grip, *tip), 0.0115, 0.05)
    torso = v[ON_ARM < 0.3]
    arms = {}
    for side, (start, end, radius) in {"R": (0.2, 0.93, 0.036), "L": (0.16, 0.93, 0.038)}.items():
        a, b = spot(f"upperarm01.{side}"), spot(f"lowerarm01.{side}")
        arms[side] = (a, b)
        sleeve(clay, a + (b - a) * start, a + (b - a) * end, radius, 0.010, 3 if side == "R" else 8)

    def behind(x, z):
        near = torso[(np.abs(torso[:, 0] - x) < 0.012) & (np.abs(torso[:, 2] - z) < 0.012)]
        return near[:, 1].max() if len(near) > 2 else np.nan

    # 背后连着两只衣袖的一片：由两臂搭到肩胛，垂到肋下，两边的衣角探出身侧
    ends = [a + (b - a) * reach for (a, b), reach in ((arms["R"], 0.6), (arms["L"], 0.42))]
    u = np.linspace(0, 1, 72)
    across = (0, 0.24, 0.5, 0.78, 1)
    x = np.interp(u, across, (ends[0][0], -0.1, 0.0, 0.088, ends[1][0] - 0.012))
    high = np.interp(u, across, (ends[0][2], 0.705, 0.73, 0.76, ends[1][2]))
    low = np.interp(u, (0, 0.2, 0.3, 0.5, 0.7, 0.8, 1), (ends[0][2] - 0.06, 0.605, 0.61, 0.625, 0.625, 0.632, ends[1][2] - 0.05))
    rows = []
    for w in np.linspace(0, 1, 22):
        z = high + (low - high) * w
        depth = np.array([behind(*spot) for spot in zip(x, z)])
        depth[[0, -1]] = ends[0][1] + 0.02, ends[1][1] + 0.02
        known = ~np.isnan(depth)
        y = np.interp(u, u[known], depth[known])
        for _ in range(3):
            y[1:-1] = np.maximum((y[:-2] + 2 * y[1:-1] + y[2:]) / 4, np.where(known, depth, -1)[1:-1])
        ripple = 0.004 * np.sin(38 * u + 4 * w) + 0.003 * np.sin(67 * u - 6 * w)
        tucked = x - 0.03 * w * step((u - 0.72) / 0.28)
        rows.append(np.stack([tucked, y + 0.012 + ripple + 0.006 * w, z + 0.005 * w * np.sin(31 * u)], 1))
    sheet = np.array(rows)
    clay.rings([np.concatenate([sheet[:, i] + (0, 0.005, 0), sheet[::-1, i] - (0, 0.006, 0)]) for i in range(len(u))])
    fist(clay, pose, "R", 0.0135)
    stand = pedestal(between_feet(pose, 0.02, 0.015), (0.182, 0.182), ((0.97, 0), (1, 0.2), (0.99, 0.7), (0.93, 0.92), (0.7, 1), (0.3, 1.03)), 0.08, 0.003, 0.005)
    return finish(clay, pose, stand, height, triangles, (*DETAIL, ("finger3-2.R", 0.05)))


def autumn(height, triangles):
    """「秋」：右臂垂在身后，左臂屈肘握拳，左脚跟抬起，短发卷曲。"""
    line = (HAIRLINE[0], (0.974, 0.968, 0.948, 0.930, 0.915, 0.893, 0.885))
    hands = {"L": ((0.55, -0.8, -0.04), (-0.6, -0.4, -0.7))}
    curls = {"R": 16, "L": (32, 76, 78, 78, 76)}
    pose, v, clay = cast(AUTUMN, AUTUMN_SIZES, {"R": (-6, 0), "L": (40, 24)}, hair(0.010, curl=0.0035, line=line), head=(12, -14, 3), lean=(-1.0, 3.8), hands=hands, curls=curls)
    fist(clay, pose, "L", 0.018)
    stand = pedestal(between_feet(pose, 0.0, 0.03), (0.215, 0.168), ((1.0, 0), (1.01, 0.15), (0.985, 0.42), (0.93, 0.7), (0.85, 0.9), (0.72, 1.0), (0.4, 1.02)), 0.09, 0.003, 0.012)
    return finish(clay, pose, stand, height, triangles, DETAIL)


def winter(height, triangles):
    """「冬」：仰头，右手举过头顶指向左侧，左臂横过额前，左腿往后撑住。"""
    line = (HAIRLINE[0], (0.965, 0.962, 0.952, 0.938, 0.918, 0.888, 0.872))
    hands = {"R": ((0.74, -0.52, 0.44), (0.35, -0.2, -0.85)), "L": ((-0.985, 0.08, -0.15), (-0.1, 0.2, -0.95))}
    curls = {"R": (24, 3, 64, 68, 68), "L": 16}
    pose, v, clay = cast(WINTER, WINTER_SIZES, {"R": (-4, 0), "L": (48, 0)}, hair(0.008, strands=9, line=line), head=(56, -23, 0), lean=(1.0, 0), hands=hands, curls=curls)
    clay.tube(pose.carry("head", [(0, 0.0, 0.915), (0, 0.006, 0.895), (0, 0.010, 0.872), (0, 0.012, 0.858)]), (0.030, 0.036, 0.031, 0.016), 16)
    stand = pedestal(between_feet(pose), (0.165, 0.125), ((1.03, 0), (0.99, 0.3), (1.03, 0.62), (0.98, 0.93), (0.92, 1.0)), 0.085, 0.004, 0.02, 26, 3.6, -0.7)
    return finish(clay, pose, stand, height, triangles, DETAIL)


SEASONS = {"spring": spring, "summer": summer, "autumn": autumn, "winter": winter}
