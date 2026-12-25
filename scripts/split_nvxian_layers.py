#!/usr/bin/env python3
"""女仙立绘 -> LoongBones / DragonBones 分层部件（像素级保真 + 遮挡补全）。

核心原则
--------
1. 可见像素严格取自原图原位原色：先把每个不透明像素唯一分配给一个部件
   (owner map)，按原位叠回可逐像素还原原图。
2. 被遮挡区域按结构走向补全：每个部件有自己的完整 shape，shape 内但
   owner 不属于它的像素即为"被上层遮住的洞"，用调和扩散 + 材质纹理补全。
   补全只发生在原图不透明区域内，因此叠回时永远被上层可见像素覆盖，
   不改变原图外观。
3. 飘带是一条完整连续的带状部件，穿过头/袖/裙的段落全部补齐，不切碎。

输出：parts/*.png（裁紧 RGBA）+ positions.json + layers/*.png（全画布对位版）
     + _owner.png（归属可视化）+ _composite.png（叠回验证）
用法：/usr/local/bin/python3 scripts/split_nvxian_layers.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "public/assets/units/nvxian/base/nvxian_full.png"
OUT = ROOT / "public/assets/units/nvxian"
PARTS = OUT / "parts"
LAYERS = OUT / "layers"
SS = 2  # supersample for clean part boundaries

# ---------------------------------------------------------------- 材质判定
def material(rgb: np.ndarray) -> dict[str, np.ndarray]:
    r, g, b = (rgb[:, :, i].astype(np.float32) for i in range(3))
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / (mx + 1e-5)
    lum = (r * 0.3 + g * 0.59 + b * 0.11)
    skin = (r > 125) & (r > g * 1.025) & (g > b * 0.99) & (sat > 0.045) & (sat < 0.50) & (lum > 118)
    gold = (r > 120) & (g > 80) & (b < g * 0.88) & (sat > 0.17) & (lum > 90)
    blue = (b > r * 1.02) & (sat > 0.06)
    return {
        "skin": skin,
        "gold": gold,
        "dark": (lum < 118) & (sat < 0.55),
        # 白纱：低饱和亮色，明确排除肤色/金色/蓝布/深色，避免部件里混入异质碎片
        "gauze": (mn > 82) & (sat < 0.33) & (lum > 112) & ~skin & ~gold &
                 ~((b - r > 18) & (sat > 0.13)),
        "blue": blue,
        # 飘带专用：接近中性的亮白薄纱，严格排除淡金绣、淡蓝裙片、肤色与暗部
        "ribbon_white": (sat < 0.145) & (lum > 150) & (mn > 130) &
                        (b - r < 14) & ~skin & ~gold,
        "steel": (sat < 0.26) & (lum > 100) & (lum < 235) & (b >= r * 0.95),
    }


# ---------------------------------------------------------------- 形状原语
def smooth_path(pts, steps=8):
    """Catmull-Rom 平滑折线，返回 (N,2) 浮点坐标。"""
    p = np.array(pts, dtype=np.float64)
    out = []
    for i in range(len(p) - 1):
        p0, p1, p2, p3 = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        for s in range(steps):
            t = s / steps
            t2, t3 = t * t, t * t * t
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t +
                       (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                       (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(q)
    out.append(p[-1])
    return np.array(out)


def band(pts, steps=8):
    """中心线 (x,y,half_width) -> 平滑后的带状多边形。"""
    c = smooth_path([(x, y) for x, y, _ in pts], steps)
    w = np.interp(np.linspace(0, len(pts) - 1, len(c)),
                  np.arange(len(pts)), [q[2] for q in pts])
    tan = np.gradient(c, axis=0)
    n = np.stack([-tan[:, 1], tan[:, 0]], axis=1)
    n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-6)
    a, b = c + n * w[:, None], c - n * w[:, None]
    return [tuple(map(float, q)) for q in np.concatenate([a, b[::-1]])]


def mask_of(polys, size, ss=SS):
    """软边 mask（超采样绘制 + LANCZOS 下采样）。"""
    W, H = size
    m = Image.new("L", (W * ss, H * ss), 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon([(x * ss, y * ss) for x, y in poly], fill=255)
    return np.asarray(m.resize((W, H), Image.LANCZOS), dtype=np.float32) / 255.0


# ---------------------------------------------------------------- 部件形状
# 坐标为原图像素 (1280x1920)。shape 是"部件完整应占区域"，含被遮挡部分。
SHAPES: dict[str, list] = {}

SHAPES["sword"] = [
    band([(470, 828, 18), (432, 888, 18), (398, 950, 24), (340, 1035, 17),
          (260, 1140, 16), (160, 1280, 15), (80, 1392, 13), (36, 1448, 8)], steps=10),
    [(330, 900), (392, 910), (442, 958), (424, 1004), (368, 1012), (326, 968)],
]

SHAPES["crown"] = [
    [(655, 172), (700, 176), (725, 205), (748, 248), (798, 272), (798, 298),
     (742, 300), (722, 322), (688, 336), (648, 328), (618, 305), (572, 292),
     (572, 272), (628, 262), (640, 220)],
]

SHAPES["hair_front"] = [
    # 额前发际 + 发髻 + 两鬓（材质约束保证不抢脸）
    [(590, 292), (646, 268), (712, 268), (758, 306), (766, 400), (744, 500),
     (722, 540), (700, 430), (664, 372), (624, 388), (606, 470), (590, 400)],
    # 胸前两缕长发
    band([(628, 470, 13), (622, 560, 12), (615, 650, 11), (605, 750, 10)], steps=8),
    band([(728, 465, 14), (742, 560, 13), (752, 660, 12), (758, 770, 10)], steps=8),
]

SHAPES["head"] = [
    [(600, 348), (648, 328), (702, 334), (734, 368), (740, 420), (730, 470),
     (712, 498), (702, 522), (704, 562), (642, 562), (638, 518), (614, 492),
     (600, 448), (596, 392)],
]

# 手臂是肩窝到指尖的完整实心轮廓：被广袖遮住的段由补全逻辑接续
SHAPES["arm_l"] = [
    band([(556, 560, 33), (520, 650, 32), (480, 740, 31), (440, 830, 30),
          (408, 900, 29), (400, 955, 27)], steps=10),
]
SHAPES["arm_r"] = [
    band([(762, 560, 33), (790, 660, 32), (812, 760, 31), (828, 860, 30),
          (835, 960, 29), (830, 1020, 27)], steps=10),
]

SHAPES["leg_front"] = [
    [(572, 1265), (632, 1265), (640, 1420), (636, 1580), (646, 1690),
     (642, 1806), (576, 1806), (570, 1690), (578, 1580), (568, 1420)],
    [(548, 1630), (592, 1630), (592, 1700), (552, 1700)],
]

SHAPES["torso"] = [
    [(570, 500), (640, 482), (706, 482), (768, 510), (798, 570), (800, 700),
     (806, 780), (770, 838), (646, 852), (556, 826), (552, 700), (562, 570)],
    band([(666, 828, 17), (668, 900, 16), (668, 980, 14)], steps=8),  # 腰间流苏
]

SHAPES["sleeve_l"] = [
    [(486, 492), (568, 510), (576, 620), (536, 700), (480, 766), (430, 830),
     (390, 920), (340, 1030), (300, 1140), (272, 1200), (236, 1160), (244, 1020),
     (282, 890), (336, 782), (392, 676), (444, 566)],
]

SHAPES["sleeve_r"] = [
    [(736, 492), (798, 500), (850, 548), (900, 620), (952, 704), (1002, 800),
     (1036, 902), (1036, 1002), (1004, 1096), (952, 1176), (880, 1204),
     (816, 1156), (778, 1060), (742, 952), (716, 846), (706, 702), (716, 570)],
]

SHAPES["skirt"] = [
    [(540, 758), (812, 758), (872, 900), (942, 1060), (1012, 1260), (1042, 1500),
     (1012, 1682), (900, 1740), (700, 1750), (480, 1722), (278, 1700),
     (238, 1590), (268, 1380), (320, 1140), (388, 898), (470, 790)],
]

# 飘带：一条完整连续的白纱长披帛，从左到右绕出上环、右斜带、右下大回环、
# 腰前横带；被头/袖/裙遮住的段落全部由补全逻辑接续，绝不切碎。
SHAPES["ribbon"] = [
    band([(530, 760, 30), (500, 700, 30), (450, 640, 32), (420, 570, 34),
          (412, 510, 34), (428, 462, 36), (495, 442, 36), (575, 446, 34),
          (660, 448, 34), (748, 440, 34), (836, 418, 36), (926, 406, 38),
          (1014, 416, 38), (1082, 452, 36), (1110, 502, 34), (1088, 542, 32),
          (1018, 540, 32), (938, 516, 32), (862, 500, 30), (800, 542, 30),
          (752, 606, 30), (824, 652, 32), (892, 712, 34), (956, 792, 36),
          (1004, 884, 36), (1024, 984, 36), (1018, 1076, 36), (1100, 1130, 38),
          (1180, 1200, 40), (1230, 1300, 42), (1230, 1400, 40), (1170, 1470, 38),
          (1080, 1490, 36), (980, 1470, 34), (900, 1440, 32), (800, 1400, 30),
          (700, 1370, 30), (600, 1340, 30), (500, 1300, 30), (350, 1290, 30),
          (250, 1275, 30), (215, 1210, 30), (250, 1140, 30), (320, 1060, 30),
          (400, 1000, 28)], steps=10),
    # 左下大回环，与主带在腰前相连
    band([(350, 1290, 28), (250, 1350, 28), (215, 1450, 28), (190, 1530, 30),
          (215, 1600, 30), (300, 1640, 30), (400, 1610, 28), (450, 1550, 26)], steps=10),
    # 右中内层带，端部与主带右下环相接
    band([(700, 1120, 26), (790, 1160, 28), (884, 1198, 30), (980, 1218, 30),
          (1070, 1234, 30), (1150, 1250, 32)], steps=10),
]

# 后发：三条完整连续的发束，被身体遮住的段落补成深色发丝
SHAPES["hair_back"] = [
    band([(660, 300, 55), (700, 420, 60), (760, 560, 65), (820, 700, 65),
          (900, 830, 58), (980, 930, 42), (1050, 980, 22)], steps=10),
    band([(612, 320, 35), (600, 450, 38), (585, 600, 35), (575, 730, 26)], steps=10),
    band([(730, 330, 40), (760, 470, 45), (790, 620, 45), (830, 780, 38)], steps=10),
]

# 声明排除区：这些区域里的近白像素属于胸衣/裙摆金绣图案，不该被飘带
# 带形状顺带取走；飘带在此处改为补全，图案则完整留给下层部件。
CLAIM_EXCLUDE = {
    "ribbon": [
        [(548, 500), (800, 500), (832, 800), (780, 902), (558, 902), (528, 700)],
        [(348, 1380), (950, 1380), (1000, 1650), (850, 1722), (400, 1722), (278, 1600)],
    ],
}

# 层级（后 -> 前），决定补全像素彼此覆盖时的遮挡关系
DRAW_ORDER = ["hair_back", "ribbon", "skirt", "torso", "arm_l", "arm_r",
              "sleeve_l", "sleeve_r", "head", "hair_front", "crown",
              "leg_front", "sword"]
# 分配优先级：轮廓精确、材质专用的部件先占，宽泛实心轮廓后占。
# 与层级解耦是安全的——可见像素互不重叠，任意叠放都逐像素还原原图。
ORDER = ["sword", "crown", "hair_front", "head", "leg_front", "arm_l", "arm_r",
         "torso", "sleeve_l", "sleeve_r", "ribbon", "skirt", "hair_back"]

# 可选材质约束：只在该材质像素上生效（未列出 = 形状内全部像素）
MAT = {
    "hair_front": ["dark", "gauze"],
    "ribbon": "ribbon_white",
    "sleeve_l": ["gauze", "gold", "blue"],
    "sleeve_r": ["gauze", "gold", "blue"],
    "arm_l": ["skin", "gold"],
    "arm_r": ["skin", "gold"],
    "hair_back": "dark",
}


def build_owner(base: np.ndarray, alpha: np.ndarray):
    W, H = base.shape[1], base.shape[0]
    m = material(base)
    owner = np.full((H, W), -1, dtype=np.int16)
    ids = {k: i for i, k in enumerate(ORDER)}
    soft, claim = {}, {}
    for name in ORDER:
        s = mask_of(SHAPES[name], (W, H))
        soft[name] = s
        mm = MAT.get(name)
        c = (np.ones((H, W), bool) if mm is None else
             (m[mm] if isinstance(mm, str) else np.logical_or.reduce([m[k] for k in mm])))
        if name in CLAIM_EXCLUDE:
            c = c & (mask_of(CLAIM_EXCLUDE[name], (W, H)) < 0.5)
        claim[name] = c
        take = (s >= 0.5) & (alpha > 0) & (owner < 0) & c
        owner[take] = ids[name]
    # 清理飘带里孤立的近白小碎点（皮肤高光、金绣白底等），改归最近的其他部件；
    # 可见像素仍唯一归属，叠回不变，但飘带单体不再有零散杂物。
    rv = owner == ids["ribbon"]
    lab, _ = ndimage.label(rv, structure=np.ones((3, 3)))
    sizes = np.bincount(lab.ravel())
    small = np.isin(lab, [i for i in range(1, len(sizes)) if sizes[i] < 800])
    if small.any():
        gaps = (owner < 0) | rv
        _, ind = ndimage.distance_transform_edt(gaps, return_indices=True)
        owner[small] = owner[ind[0][small], ind[1][small]]

    # 兜底：材质感知的 shape 择优，其余吸附到最近已归属像素
    rest = (alpha > 0) & (owner < 0)
    stack = np.stack([soft[n] * claim[n] for n in ORDER])
    best = stack.argmax(0)
    conf = stack.max(0)
    sel = rest & (conf > 0.80)
    owner[sel] = best[sel]
    holes = owner < 0
    if holes.any():
        _, ind = ndimage.distance_transform_edt(holes, return_indices=True)
        nearest = owner[ind[0], ind[1]]
        owner[holes & (alpha > 0)] = nearest[holes & (alpha > 0)]
    # 吸附可能把金线/皮肤/深色等异质像素塞给飘带，改归最近的其他部件
    bad = (owner == ids["ribbon"]) & ~claim["ribbon"] & (alpha > 0)
    if bad.any():
        gaps = (owner < 0) | (owner == ids["ribbon"])
        _, ind = ndimage.distance_transform_edt(gaps, return_indices=True)
        owner[bad] = owner[ind[0][bad], ind[1][bad]]
    return owner, ids, soft


def owner_preview(owner, ids):
    palette = [
        (230, 80, 90), (250, 200, 70), (80, 90, 220), (245, 175, 150),
        (255, 130, 60), (200, 120, 255), (140, 220, 120), (60, 140, 210),
        (60, 220, 190), (170, 190, 240), (110, 160, 250), (120, 110, 200),
        (90, 90, 100),
    ]
    out = np.zeros((*owner.shape, 3), np.uint8)
    for name, i in ids.items():
        out[owner == i] = palette[i % len(palette)]
    out[owner < 0] = (35, 35, 40)
    return Image.fromarray(out)


# 补全材质基调（由可见像素统计得到，再与扩散结果融合）
BLEND = {
    "hair_back": 0.45, "hair_front": 0.45, "ribbon": 0.42,
    "sleeve_l": 0.40, "sleeve_r": 0.40, "skirt": 0.20,
    "torso": 0.20, "head": 0.30, "arm_l": 0.35, "arm_r": 0.35,
    "leg_front": 0.35, "crown": 0.15, "sword": 0.15,
}


def compute_holes(owner, ids, soft, alpha):
    """只补"会被更前层可见像素盖住"的洞 -> 叠回严格等于原图。"""
    vis = {n: owner == ids[n] for n in ORDER}
    holes = {}
    # 只有"更前层存在完全不透明的可见像素"的位置才补：这些补全在叠回时
    # 必然被该可见像素精确覆盖，保证组合结果逐像素等于原图。
    upper_opaque = np.zeros(alpha.shape, bool)
    for n in reversed(DRAW_ORDER):
        shape = soft[n] >= 0.5
        holes[n] = shape & (alpha > 0) & ~vis[n] & upper_opaque
        upper_opaque |= vis[n] & (alpha >= 240)
    # 飘带补全避开长剑：剑刃附近不填白纱，避免出现"第二把剑"的假象
    holes["ribbon"] &= ~ndimage.binary_dilation(vis["sword"], iterations=6)
    return vis, holes


def inpaint(name, base, alpha, vis, hole):
    """调和扩散 + 材质基调 + 细微纹理，填出连续自然的遮挡区（局部计算）。"""
    H, W = alpha.shape
    fill_rgb = np.zeros((H, W, 3), np.uint8)
    fill_a = np.zeros((H, W), np.uint8)
    if not hole.any():
        return fill_rgb, fill_a
    ys, xs = np.where(hole)
    x0, x1 = max(0, xs.min() - 70), min(W, xs.max() + 71)
    y0, y1 = max(0, ys.min() - 70), min(H, ys.max() + 71)
    rgb = base[y0:y1, x0:x1].astype(np.float32)
    v = vis[y0:y1, x0:x1]
    h = hole[y0:y1, x0:x1]
    # 材质基调：整个部件可见像素的中位色
    cols = base.astype(np.float32)[vis]
    tone = np.median(cols, axis=0) if len(cols) else np.array([190, 195, 205], np.float32)

    # 最近可见像素颜色传播：远处平滑收敛到材质基调，保证大遮挡区不塌陷成暗块
    _, ind = ndimage.distance_transform_edt(~v, return_indices=True)
    nearest = rgb[ind[0], ind[1]]
    dist = ndimage.distance_transform_edt(~v)
    far = np.clip(dist / 38.0, 0, 1)[:, :, None]
    # 局部色调为主：大遮挡区补出的布色与相邻可见区域同色系，衔接自然
    local_tone = ndimage.gaussian_filter(nearest, sigma=(30, 30, 0), mode="nearest")
    base_tone = 0.72 * local_tone + 0.28 * tone
    propagated = nearest * (1 - far) + base_tone * far
    for sig in (4.0, 9.0):
        propagated = ndimage.gaussian_filter(propagated, sigma=(sig, sig, 0), mode="nearest")
    k = BLEND.get(name, 0.25)
    fill = propagated * (1 - k) + base_tone * k

    # 沿到边界的距离做柔和明暗过渡（模拟布料/纱的转折面）
    ramp = np.clip(dist / 26.0, 0, 1)[:, :, None]
    fill = fill * (0.90 + 0.10 * ramp) + tone * (0.06 * (1 - ramp))

    # 上层半透明处：补全色向原图色靠拢，避免叠回时提亮/污染原图
    ua = (alpha[y0:y1, x0:x1].astype(np.float32) / 255)[:, :, None]
    fill = fill * ua + rgb * (1 - ua)

    # 确定性细纹理：避免大块塑料感，幅度很小不破坏线条风格
    yy, xx = np.mgrid[y0:y1, x0:x1]
    noise = (np.sin(xx * 0.11 + yy * 0.037) * np.cos(yy * 0.083 - xx * 0.021) * 3.0
             + np.sin(yy * 0.31 + xx * 0.07) * 1.5)
    fill = np.clip(fill + noise[:, :, None] * (0.5 + 0.5 * ramp), 0, 255)

    # alpha 与所属部件材质一致；边缘 2px 渐变避免硬跳变
    av = alpha[vis]
    a_target = max(float(np.median(av)) if len(av) else 255.0, 240.0)
    a = (a_target * np.clip(dist / 6.0, 0, 1)).astype(np.uint8)
    a[~h] = 0
    fill_rgb[y0:y1, x0:x1] = np.where(h[:, :, None], fill.astype(np.uint8), 0)
    fill_a[y0:y1, x0:x1] = a
    return fill_rgb, fill_a


def compose(layers, pos, size):
    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    for n in DRAW_ORDER:
        canvas.alpha_composite(layers[n], tuple(pos.get(n, (0, 0))))
    return canvas


CN_FONT = "/System/Library/Fonts/STHeiti Medium.ttc"


def font(sz, bold=False):
    try:
        from PIL import ImageFont
        return ImageFont.truetype(CN_FONT, sz, index=1)
    except Exception:
        from PIL import ImageFont
        return ImageFont.load_default()


def make_visuals(full, vis, holes, arr, pos):
    """总览图、补全示意、原图/叠回对照。"""
    W, H = arr.shape[1], arr.shape[0]
    # 1) 部件总览
    cw, ch, cols = 236, 268, 5
    rows = (len(DRAW_ORDER) + cols - 1) // cols
    ov = Image.new("RGB", (cols * cw + 40, rows * ch + 96), (38, 40, 46))
    d = ImageDraw.Draw(ov)
    d.text((22, 18), "女仙 · LoongBones 分层部件总览（13 件，原位原色 + 遮挡补全）",
           font=font(24, True), fill=(240, 232, 210))
    d.text((22, 52), "按 draw_order 从后到前排列；每个部件均为完整连续图形",
           font=font(15), fill=(160, 168, 180))
    for i, n in enumerate(DRAW_ORDER):
        cx, cy = 20 + (i % cols) * cw, 90 + (i // cols) * ch
        tile = Image.new("RGB", (cw - 16, ch - 52), (58, 60, 68))
        p = full[n].crop(tuple(pos[n][:2] + [pos[n][0] + pos[n][2], pos[n][1] + pos[n][3]]))
        p.thumbnail((cw - 32, ch - 70), Image.LANCZOS)
        tile.paste(p, ((tile.width - p.width) // 2, (tile.height - p.height) // 2), p)
        ov.paste(tile, (cx, cy))
        d.text((cx + 4, cy + ch - 46), f"{i:02d}  {n}", font=font(17, True), fill=(236, 226, 200))
        d.text((cx + 4, cy + ch - 25),
               f"{pos[n][2]}x{pos[n][3]}  @{pos[n][0]},{pos[n][1]}  补{holes[n].sum()}",
               font=font(12), fill=(150, 158, 170))
    ov.save(OUT / "base/parts_overview.png")

    # 2) 补全区域示意：青色=可见原像素，橙红=结构补全
    dbg = np.zeros((H, W, 3), np.uint8)
    for n in DRAW_ORDER:
        dbg[vis[n]] = (70, 205, 195)
    for n in DRAW_ORDER:
        dbg[holes[n]] = (240, 130, 80)
    Image.fromarray(dbg).resize((640, 960), Image.LANCZOS).save(OUT / "base/_fill_map.png")

    # 3) 原图 / 叠回 对照（灰度棋盘底上叠加）
    comp = Image.open(OUT / "base/_composite_check.png").convert("RGBA")
    def on_bg(img, scale=0.42):
        t = img.resize((int(W * scale), int(H * scale)), Image.LANCZOS)
        bg = Image.new("RGBA", t.size, (72, 74, 82, 255))
        bg.alpha_composite(t)
        return bg.convert("RGB")
    a, b = on_bg(Image.fromarray(arr, "RGBA")), on_bg(comp)
    cmp_img = Image.new("RGB", (a.width * 2 + 30, a.height + 60), (38, 40, 46))
    cmp_img.paste(a, (10, 46)); cmp_img.paste(b, (a.width + 20, 46))
    dd = ImageDraw.Draw(cmp_img)
    dd.text((12, 14), "原图 nvxian_full.png", font=font(18, True), fill=(240, 232, 210))
    dd.text((a.width + 22, 14), "13 层叠回 _composite_check.png", font=font(18, True), fill=(240, 232, 210))
    cmp_img.save(OUT / "base/_compare.png")


def main():
    im = Image.open(SRC).convert("RGBA")
    arr = np.array(im)
    base = arr[:, :, :3].astype(np.uint8)
    alpha = arr[:, :, 3].astype(np.uint8)
    H, W = alpha.shape
    owner, ids, soft = build_owner(base, alpha)
    owner_preview(owner, ids).save("/tmp/nvxian_split/owner.png")
    print("owner counts:")
    for name, i in ids.items():
        print(f"  {name:12s} {(owner == i).sum():8d}")
    print("  unassigned  ", ((alpha > 0) & (owner < 0)).sum())

    vis, holes = compute_holes(owner, ids, soft, alpha)
    PARTS.mkdir(parents=True, exist_ok=True)
    LAYERS.mkdir(parents=True, exist_ok=True)
    full = {}
    for n in ORDER:
        rgb, a = inpaint(n, base, alpha, vis[n], holes[n])
        out = np.zeros((H, W, 4), np.uint8)
        out[:, :, :3] = np.where(vis[n][:, :, None], base, rgb)
        out[:, :, 3] = np.where(vis[n], alpha, 0)
        out[:, :, 3] = np.where(holes[n], a, out[:, :, 3])
        full[n] = Image.fromarray(out, "RGBA")
        full[n].save(LAYERS / f"{n}.png")
        print(f"  {n:12s} visible={vis[n].sum():7d} filled={holes[n].sum():7d}")

    # 验证 1：仅可见像素叠回 == 原图（逐像素）
    visible_only = {}
    for n in ORDER:
        t = np.array(full[n]).copy()
        t[:, :, 3] = np.where(vis[n], alpha, 0)
        visible_only[n] = Image.fromarray(t, "RGBA")
    def report(tag, canvas):
        c = np.array(canvas)
        da = np.abs(c[:, :, 3].astype(int) - alpha.astype(int))
        oa = alpha.astype(np.float32) / 255
        ca = c[:, :, 3].astype(np.float32) / 255
        pm = np.abs(arr[:, :, :3].astype(np.float32) * oa[:, :, None] -
                    c[:, :, :3].astype(np.float32) * ca[:, :, None]).max(2)
        print(f"[verify] {tag:22s} alpha_diff_px={(da > 0).sum():6d} max={da.max():3d}"
              f" | premul_color_px>2={(pm > 2).sum():6d} max={pm.max():6.1f}")

    chk = compose(visible_only, {}, (W, H))
    report("visible-only recompose", chk)

    # 验证 2：含补全层按 draw_order 叠回 == 原图
    chk2 = compose(full, {}, (W, H))
    report("full recompose", chk2)
    chk2.save(OUT / "base/_composite_check.png")

    # 裁紧输出 + 位置表
    pos = {}
    for n in ORDER:
        bbox = full[n].getbbox()
        if bbox is None:
            continue
        x0, y0, x1, y1 = bbox
        full[n].crop(bbox).save(PARTS / f"{n}.png")
        pos[n] = [x0, y0, x1 - x0, y1 - y0]
    (OUT / "positions.json").write_text(
        json.dumps({"canvas": [W, H], "draw_order": DRAW_ORDER, "parts": pos},
                   indent=2, ensure_ascii=False), encoding="utf-8")

    # 裁紧版叠回再验一次（对位导入场景）
    crops = {n: Image.open(PARTS / f"{n}.png").convert("RGBA") for n in pos}
    chk3 = compose(crops, {n: p[:2] for n, p in pos.items()}, (W, H))
    report("cropped recompose", chk3)

    make_visuals(full, vis, holes, arr, pos)
    stats = {"canvas": [W, H], "draw_order": DRAW_ORDER,
             "parts": {n: {"file": f"parts/{n}.png", "layer": DRAW_ORDER.index(n),
                           "position": pos.get(n), "visible_px": int(vis[n].sum()),
                           "filled_px": int(holes[n].sum())} for n in DRAW_ORDER}}
    (OUT / "split_report.json").write_text(json.dumps(stats, indent=2, ensure_ascii=False),
                                           encoding="utf-8")


if __name__ == "__main__":
    main()
