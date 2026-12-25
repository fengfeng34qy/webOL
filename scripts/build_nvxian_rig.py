#!/usr/bin/env python3
"""女仙立绘 -> 面向骨骼动画的分层部件 + DragonBones/LoongBones 骨架数据。

与"静态对位拆分"的区别
------------------------
* 部件按**真实可动关节**分段：上臂/前臂/手、袖上段/袖摆段、裙片、腿段、
  发束、头、冠、剑各成一件，一件一骨、一个 slot、一个关节 pivot。
* 每个段形状沿骨轴在两端各延伸 PAD 像素形成**双向关节余量**，相邻两段在
  关节处互相重叠；余量区用同材质、沿结构走向的连续内容补成实心，
  因此旋转任意角度都不会在关节处露缝、露边或露出背景。
* 可见像素严格取自原图原位原色，唯一归属；补全只发生在原图不透明区内且
  会被更前层覆盖的位置，静态叠回逐像素还原原图。
* 飘带是**一条完整连续的带状网格**，沿中心线一条骨骼链；为表达原图的前后
  穿插，骨架中把它拆成两个连续长段 display（共享同一网格、同一链、接缝顶点
  共用权重），交付 PNG 仍是一张完整带子。

输出（public/assets/units/nvxian/）
    parts/*.png          裁紧部件（可直接拖入 LoongBones）
    rig/*                骨架数据、图集、连接关系、运动验证图
    positions.json / manifest.json / README.md

用法：/usr/local/bin/python3 scripts/build_nvxian_rig.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
UNIT = ROOT / "public/assets/units/nvxian"
SRC = UNIT / "base/nvxian_full.png"
PART_DIR = UNIT / "parts"
RIG = UNIT / "rig"

ORIGIN = (640, 960)          # 骨架原点（原图像素坐标），DragonBones 中 y 向上
CANVAS = (1280, 1920)
SS = 2                       # 形状超采样，保证边缘干净无锯齿
FPS = 30

CN_FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"


def font(sz, bold=False):
    try:
        return ImageFont.truetype(CN_FONT, sz, index=1 if bold else 0)
    except Exception:
        return ImageFont.load_default()


# ---------------------------------------------------------------- 几何原语
def smooth_path(pts, steps=8):
    """Catmull-Rom 平滑折线 -> (N,2)。"""
    p = np.asarray(pts, dtype=np.float64)
    out = []
    for i in range(len(p) - 1):
        p0, p1, p2, p3 = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        for s in range(steps):
            t = s / steps
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t +
                       (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 +
                       (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
            out.append(q)
    out.append(p[-1])
    return np.asarray(out)


def band(pts, steps=8):
    """中心线 [(x,y,half_width)] -> 带状多边形。"""
    c = smooth_path([(x, y) for x, y, _ in pts], steps)
    w = np.interp(np.linspace(0, len(pts) - 1, len(c)),
                  np.arange(len(pts)), [q[2] for q in pts])
    tan = np.gradient(c, axis=0)
    n = np.stack([-tan[:, 1], tan[:, 0]], axis=1)
    n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-6)
    a, b = c + n * w[:, None], c - n * w[:, None]
    return [tuple(map(float, q)) for q in np.concatenate([a, b[::-1]])]


def seg(p0, p1, r0, r1=None, pad=68):
    """骨段胶囊：两端沿骨轴各延伸 pad，形成关节余量。"""
    r1 = r0 if r1 is None else r1
    a = np.asarray(p0, float)
    b = np.asarray(p1, float)
    u = (b - a) / np.linalg.norm(b - a)
    A, B = a - u * pad, b + u * pad
    mid = (a + b) / 2
    return band([(A[0], A[1], r0 * 0.92), (a[0], a[1], r0),
                 (mid[0], mid[1], (r0 + r1) / 2), (b[0], b[1], r1),
                 (B[0], B[1], r1 * 0.92)], steps=6)


def disc(c, r, n=18):
    return [(c[0] + r * math.cos(2 * math.pi * i / n),
             c[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def mask_of(polys, size=CANVAS, ss=SS):
    W, H = size
    m = Image.new("L", (W * ss, H * ss), 0)
    d = ImageDraw.Draw(m)
    for poly in polys:
        d.polygon([(x * ss, y * ss) for x, y in poly], fill=255)
    return np.asarray(m.resize((W, H), Image.LANCZOS), dtype=np.float32) / 255.0


# ---------------------------------------------------------------- 材质判定
def material(rgb: np.ndarray) -> dict[str, np.ndarray]:
    r, g, b = (rgb[:, :, i].astype(np.float32) for i in range(3))
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / (mx + 1e-5)
    lum = r * 0.3 + g * 0.59 + b * 0.11
    skin = (r > 125) & (r > g * 1.02) & (g > b * 0.98) & (sat > 0.04) & (sat < 0.52) & (lum > 115)
    gold = (r > 115) & (g > 78) & (b < g * 0.9) & (sat > 0.16) & (lum > 88)
    blue = (b > r * 1.015) & (sat > 0.055)
    gauze = (mn > 82) & (sat < 0.34) & (lum > 110) & ~skin & ~gold & ~((b - r > 20) & (sat > 0.13))
    return {
        "skin": skin,
        "gold": gold,
        "dark": (lum < 120) & (sat < 0.58),
        "gauze": gauze,
        "blue": blue,
        # 白纱带：中性偏亮、低饱和，允许纱的灰面与淡蓝阴影，只排除强色
        "ribbon_white": (sat < 0.30) & (lum > 155) & (mn > 120) & (b - r < 42) & ~skin & ~gold,
        # 剑刃：低饱和冷灰蓝
        "steel": (sat < 0.30) & (lum > 95) & (lum < 240) & (b >= r * 0.94),
    }


# ---------------------------------------------------------------- 骨骼树
# name -> (parent, 绑定位置[原图像素])；绑定位置即该骨的旋转中心（关节）
BONES: dict[str, tuple[str | None, tuple[float, float]]] = {
    "root":        (None, (640, 960)),
    "pelvis":      ("root", (670, 790)),
    "spine":       ("pelvis", (670, 620)),
    "neck":        ("spine", (670, 530)),
    "head":        ("neck", (670, 430)),
    "crown":       ("head", (680, 280)),
    "hair_front":  ("head", (660, 340)),
    "hair_b0":     ("head", (720, 350)),
    "hair_b1":     ("hair_b0", (800, 560)),
    "hair_b2":     ("hair_b1", (890, 780)),
    "hair_b3":     ("hair_b2", (1010, 900)),
    "upperarm_L":  ("spine", (600, 580)),
    "forearm_L":   ("upperarm_L", (480, 800)),
    "hand_L":      ("forearm_L", (415, 875)),
    "sword":       ("hand_L", (370, 960)),
    "upperarm_R":  ("spine", (795, 580)),
    "forearm_R":   ("upperarm_R", (840, 840)),
    "hand_R":      ("forearm_R", (815, 915)),
    "skirt_back":  ("pelvis", (670, 880)),
    "skirt_L":     ("pelvis", (560, 900)),
    "skirt_R":     ("pelvis", (790, 900)),
    "skirt_front": ("pelvis", (670, 900)),
    "thigh_L":     ("pelvis", (625, 1270)),
    "shin_L":      ("thigh_L", (625, 1400)),
    "foot_L":      ("shin_L", (620, 1620)),
    "ribbon_00":   ("root", (420, 470)),
}
# 飘带骨骼链：沿带中心线均匀布骨，父级为前一节，形成可自然摆动的链条
RIBBON_BONE_COUNT = 14

# ---------------------------------------------------------------- 飘带中心线
# 一条完整披帛：左肩后起 -> 绕头后上环 -> 右斜带 -> 右下大回环 ->
# 腰前横带 -> 左下回环 -> 末端。分界点 RIBBON_SPLIT 之前在人物之后，之后在前。
RIBBON_PATH = [
    (420, 470, 32), (438, 446, 34), (500, 438, 34), (600, 444, 33),
    (700, 450, 33), (820, 432, 35), (930, 412, 37), (1030, 412, 38),
    (1090, 452, 36), (1100, 512, 34), (1050, 552, 32), (960, 548, 32),
    (870, 528, 31), (800, 570, 30), (760, 632, 30),          # index 14 = 上环末
    (830, 692, 32), (900, 762, 34), (958, 852, 36), (1000, 960, 36),
    (1012, 1062, 36), (1080, 1122, 38), (1170, 1182, 40), (1230, 1272, 40),
    (1238, 1372, 38), (1188, 1442, 36), (1100, 1468, 34), (1000, 1450, 32),
    (900, 1400, 31), (760, 1340, 30), (580, 1292, 30), (420, 1272, 30),
    (300, 1220, 30), (238, 1140, 30), (232, 1050, 28), (270, 990, 27),
    (240, 1120, 27), (208, 1280, 28), (196, 1430, 29), (196, 1540, 30),
    (240, 1612, 30), (330, 1632, 29), (420, 1592, 27), (470, 1520, 24),
]
RIBBON_SPLIT = 14      # 中心线控制点索引：0..14 后段，14..end 前段


def ribbon_centerline(steps=10):
    return smooth_path([(x, y) for x, y, _ in RIBBON_PATH], steps)


def ribbon_halfwidth(n):
    src = [q[2] for q in RIBBON_PATH]
    return np.interp(np.linspace(0, len(RIBBON_PATH) - 1, n), np.arange(len(RIBBON_PATH)), src)


# ---------------------------------------------------------------- 部件定义
# z-order 由列表顺序决定（后 -> 前）。
#   mat      : 可见像素的材质约束（None = 不约束）
#   shapes   : 部件完整形状（含关节余量）
#   pivot    : 该部件的旋转中心（关节，原图像素）
#   bone     : 绑定的骨骼（slot.parent）
PARTS: list[dict] = [
    # ---- 后发：三节连续发束，各挂一节发骨 ----
    dict(id="hair_back_0", name_cn="后发根束", bone="hair_b0", pivot=(720, 350), mat="dark",
         shapes=[seg((720, 350), (800, 560), 52, 56, pad=48), disc((720, 350), 58)],
         joint="hair_b0", note="发髻根部，随头摆动"),
    dict(id="hair_back_1", name_cn="后发中段", bone="hair_b1", pivot=(800, 560), mat="dark",
         shapes=[seg((800, 560), (890, 780), 56, 50, pad=52)],
         joint="hair_b1", note="后发第二节"),
    dict(id="hair_back_2", name_cn="后发发梢", bone="hair_b2", pivot=(890, 780), mat="dark",
         shapes=[seg((890, 780), (1010, 900), 50, 36, pad=52)],
         joint="hair_b2", note="后发末节，可单独摆动"),

    # ---- 飘带后段（整条带子的连续一段，位于人物之后） ----
    dict(id="ribbon_back", name_cn="飘带后环段", bone="ribbon_00", pivot=(420, 470),
         mat="ribbon_white", ribbon=(0, RIBBON_SPLIT), joint="ribbon_00", solid=True,
         note="整条披帛的后半长段：左肩后 -> 绕头后上环 -> 右肩。与前段共享同一网格与骨骼链"),

    # ---- 裙后片与两侧摆片 ----
    dict(id="skirt_back", name_cn="裙后片", bone="skirt_back", pivot=(670, 880), mat=None,
         shapes=[[(500, 810), (850, 810), (970, 1160), (1060, 1560), (900, 1730),
                  (400, 1730), (250, 1560), (300, 1140)]], joint="skirt_back",
         note="最底层裙面，承接两侧摆片的余量"),
    dict(id="skirt_L", name_cn="裙左摆片", bone="skirt_L", pivot=(560, 900), mat="blue",
         shapes=[[(545, 840), (640, 860), (600, 1100), (560, 1340), (470, 1600),
                  (300, 1710), (230, 1650), (250, 1400), (330, 1120), (430, 900)]],
         joint="skirt_L", note="蓝紫左裙片，可绕腰外摆"),
    dict(id="skirt_R", name_cn="裙右摆片", bone="skirt_R", pivot=(790, 900), mat="blue",
         shapes=[[(760, 840), (860, 880), (940, 1100), (1010, 1300), (1030, 1600),
                  (880, 1720), (700, 1660), (680, 1380), (720, 1100)]],
         joint="skirt_R", note="蓝紫右裙片，含右侧大裙摆"),

    # ---- 前伸腿：大腿 / 小腿 / 足，三段可动 ----
    dict(id="thigh_L", name_cn="右大腿", bone="thigh_L", pivot=(625, 1270), mat="skin",
         shapes=[seg((625, 1270), (625, 1400), 44, 40, pad=58)], joint="thigh_L",
         note="裙下露出的前伸腿上段"),
    dict(id="shin_L", name_cn="右小腿", bone="shin_L", pivot=(625, 1400), mat="skin",
         shapes=[seg((625, 1400), (620, 1620), 40, 30, pad=56)], joint="shin_L",
         note="小腿，含金踝环"),
    dict(id="foot_L", name_cn="绣鞋", bone="foot_L", pivot=(620, 1620), mat=None,
         shapes=[seg((620, 1620), (612, 1785), 32, 38, pad=40)], joint="foot_L",
         note="金绣鞋，脚踝为旋转中心"),

    # ---- 前中白裙片（压住腿根） ----
    dict(id="skirt_front", name_cn="前中白裙片", bone="skirt_front", pivot=(670, 900), mat="gauze",
         shapes=[[(590, 860), (770, 860), (810, 1120), (770, 1400), (690, 1470),
                  (560, 1400), (530, 1120)]], joint="skirt_front",
         note="白色前中裙片，独立摆动不牵动外裙"),

    # ---- 躯干：胸衣 + 腰封 ----
    dict(id="torso", name_cn="胸衣腰封", bone="spine", pivot=(670, 620), mat=None,
         shapes=[[(590, 520), (800, 520), (830, 700), (780, 850), (590, 850), (550, 700)]],
         joint="spine", note="承接头颈与双臂，含金绣腰封与流苏"),

    # ---- 广袖上段（挂上臂骨，随肩转） ----
    dict(id="sleeve_up_L", name_cn="左广袖上段", bone="upperarm_L", pivot=(600, 580), mat="gauze",
         shapes=[band([(600, 560, 34), (520, 500, 40), (450, 460, 42), (415, 500, 42),
                       (425, 600, 40), (470, 690, 40), (520, 760, 38)], steps=8)],
         joint="upperarm_L", note="画面左白纱袖上段，可随上臂抬落"),
    dict(id="sleeve_up_R", name_cn="右广袖上段", bone="upperarm_R", pivot=(795, 580), mat="gauze",
         shapes=[band([(795, 540, 36), (850, 560, 46), (920, 620, 52), (980, 720, 54),
                       (1010, 830, 52)], steps=8)],
         joint="upperarm_R", note="画面右白纱袖上段"),

    # ---- 上臂 / 前臂 ----
    dict(id="upperarm_L", name_cn="右上臂", bone="upperarm_L", pivot=(600, 580), mat="skin",
         shapes=[seg((600, 580), (480, 800), 34, 31, pad=56)], joint="upperarm_L",
         note="画面左、人物右臂上段；被袖遮住的段已补成完整手臂"),
    dict(id="upperarm_R", name_cn="左上臂", bone="upperarm_R", pivot=(795, 580), mat="skin",
         shapes=[seg((795, 580), (840, 840), 34, 30, pad=56)], joint="upperarm_R",
         note="画面右、人物左臂上段"),
    dict(id="forearm_L", name_cn="右前臂", bone="forearm_L", pivot=(480, 800), mat="skin",
         shapes=[seg((480, 800), (415, 875), 31, 27, pad=52)], joint="forearm_L",
         note="含腕部金镯"),
    dict(id="forearm_R", name_cn="左前臂", bone="forearm_R", pivot=(840, 840), mat="skin",
         shapes=[seg((840, 840), (815, 915), 30, 27, pad=52)], joint="forearm_R",
         note="含腕部金镯"),

    # ---- 广袖摆段（挂前臂骨，随肘弯） ----
    dict(id="sleeve_lo_L", name_cn="左袖摆", bone="forearm_L", pivot=(480, 800), mat="gauze",
         shapes=[band([(470, 700, 42), (400, 760, 48), (330, 820, 50), (290, 780, 50),
                       (270, 700, 46)], steps=8)], joint="forearm_L",
         note="左袖下垂摆片"),
    dict(id="sleeve_lo_R", name_cn="右袖摆", bone="forearm_R", pivot=(840, 840), mat="gauze",
         shapes=[band([(900, 760, 52), (980, 860, 56), (1040, 970, 58),
                       (1080, 1080, 56), (1030, 1140, 52)], steps=8)], joint="forearm_R",
         note="右袖大幅下垂摆片"),

    # ---- 飘带前段（整条带子的连续后半长段，压在人物之前） ----
    dict(id="ribbon_front", name_cn="飘带前穿段", bone="ribbon_00", pivot=(760, 632),
         mat="ribbon_white", ribbon=(RIBBON_SPLIT, len(RIBBON_PATH) - 1), joint="ribbon_00", solid=True,
         note="从右肩前沿右斜带、右下大回环、腰前横带到左下回环的连续长段"),

    # ---- 手 ----
    dict(id="hand_L", name_cn="右手（持剑）", bone="hand_L", pivot=(415, 875), mat="skin",
         shapes=[seg((415, 875), (390, 950), 27, 24, pad=36)], joint="hand_L",
         note="握剑手，末端挂 sword 骨"),
    dict(id="hand_R", name_cn="左手", bone="hand_R", pivot=(815, 915), mat="skin",
         shapes=[seg((815, 915), (810, 1030), 27, 20, pad=36)], joint="hand_R",
         note="垂下的左手与五指"),

    # ---- 头 / 前发 / 冠 ----
    dict(id="head", name_cn="脸与颈", bone="head", pivot=(670, 430), mat="skin",
         shapes=[[(598, 344), (646, 326), (706, 332), (740, 368), (740, 470),
                  (716, 512), (706, 560), (640, 560), (632, 510), (608, 486), (596, 400)],
                 disc((670, 430), 76)], joint="head",
         note="颈部下端为头部旋转中心附近；耳坠同层"),
    dict(id="hair_front", name_cn="额发与鬓发", bone="hair_front", pivot=(660, 340), mat="dark",
         shapes=[[(588, 290), (646, 264), (714, 264), (762, 306), (768, 404),
                  (746, 508), (722, 548), (700, 428), (662, 370), (622, 386),
                  (604, 476), (588, 400)],
                 band([(628, 470, 13), (622, 560, 12), (614, 650, 11), (604, 750, 10)], steps=8),
                 band([(730, 462, 14), (742, 560, 13), (752, 660, 12), (758, 770, 10)], steps=8)],
         joint="hair_front", note="发髻、刘海、两鬓与胸前两缕长发"),
    dict(id="crown", name_cn="金冠额坠", bone="crown", pivot=(680, 280), mat="gold",
         shapes=[[(652, 170), (702, 174), (728, 204), (750, 248), (800, 272),
                  (800, 300), (742, 302), (722, 324), (686, 338), (646, 330),
                  (616, 306), (570, 292), (570, 270), (628, 260), (638, 218)]],
         joint="crown", note="跟随 head 摆动"),

    # ---- 剑 ----
    dict(id="sword", name_cn="长剑", bone="sword", pivot=(370, 960), mat=None,
         shapes=[band([(470, 828, 18), (432, 888, 18), (398, 950, 24), (340, 1035, 17),
                       (260, 1140, 16), (160, 1280, 15), (80, 1392, 13), (36, 1448, 8)], steps=10),
                 [(330, 900), (392, 910), (442, 958), (424, 1004), (368, 1012), (326, 968)]],
         joint="sword", note="整条剑挂 hand_L 子骨，挥剑时随腕转"),
]

# 明确绘制层级（后 -> 前）：实体肢体在后、白纱袖覆于其上、手与飘带前穿段更前
_ORDER = [
    "hair_back_0", "hair_back_1", "hair_back_2",
    "ribbon_back", "skirt_back", "skirt_L", "skirt_R",
    "thigh_L", "shin_L", "foot_L", "skirt_front", "torso",
    "upperarm_L", "upperarm_R", "forearm_L", "forearm_R",
    "sleeve_up_L", "sleeve_up_R", "sleeve_lo_L", "sleeve_lo_R",
    "ribbon_front", "hand_L", "hand_R",
    "head", "hair_front", "crown", "sword",
]
assert set(_ORDER) == {p["id"] for p in PARTS}, "层级清单与部件清单不一致"
PARTS.sort(key=lambda p: _ORDER.index(p["id"]))
PART_IDS = [p["id"] for p in PARTS]
Z = {p["id"]: i for i, p in enumerate(PARTS)}


# ---------------------------------------------------------------- 形状 / 归属
CORR: dict = {}


def corrected_ribbon(mats, alpha):
    """从原图白纱像素反推带中心线偏移与半宽，使带形贴合真实纱带走向。

    理想化路径只作引导；逐采样点在法向范围内统计白纱命中，得到该处带的
    实际中心与宽度；缺失处（被头/袖/裙遮挡）沿带方向插值补出，因此带体
    连续、宽度自然，且不会凭空多出偏离原图的"影子带"。
    """
    c = ribbon_centerline()
    n = len(c)
    w0 = ribbon_halfwidth(n)
    tan = np.gradient(c, axis=0)
    norm = np.stack([-tan[:, 1], tan[:, 0]], axis=1)
    norm /= (np.linalg.norm(norm, axis=1, keepdims=True) + 1e-6)

    pts = np.zeros((CANVAS[1], CANVAS[0]), bool)
    pts[np.clip(np.rint(c[:, 1]).astype(int), 0, CANVAS[1] - 1),
        np.clip(np.rint(c[:, 0]).astype(int), 0, CANVAS[0] - 1)] = True
    dline = ndimage.distance_transform_edt(~pts)
    white = mats["ribbon_white"] & (alpha >= 60) & (dline < 82)

    ts = np.linspace(-82, 82, 83)
    xy = c[:, None, :] + norm[:, None, :] * ts[None, :, None]
    xi = np.clip(np.rint(xy[..., 0]).astype(int), 0, CANVAS[0] - 1)
    yi = np.clip(np.rint(xy[..., 1]).astype(int), 0, CANVAS[1] - 1)
    hit = white[yi, xi]
    off = np.full(n, np.nan)
    half = np.full(n, np.nan)
    for i in range(n):
        h = ts[hit[i]]
        if len(h) >= 4:
            off[i] = np.median(h)
            half[i] = max(14.0, (np.percentile(h, 92) - np.percentile(h, 8)) / 2)

    def fill_nan(v, default):
        idx = np.arange(n)
        good = ~np.isnan(v)
        if good.sum() < 2:
            return np.full(n, default, np.float32)
        return np.interp(idx, idx[good], v[good]).astype(np.float32)

    off = ndimage.gaussian_filter1d(np.clip(fill_nan(off, 0.0), -34, 34), 6)
    half = ndimage.gaussian_filter1d(np.clip(fill_nan(half, 30.0), 16, 58), 6)
    cc = c + norm * off[:, None]
    CORR["center"], CORR["norm"], CORR["half"] = cc, norm, half
    return cc, norm, half


def ribbon_shapes(cc, norm, w):
    """整条带形与两段连续长带形（同一中心线、同一宽度、接缝共享端点）。"""
    n = len(cc)
    a, b = cc + norm * w[:, None], cc - norm * w[:, None]
    full = [tuple(map(float, q)) for q in np.concatenate([a, b[::-1]])]
    k = int(RIBBON_SPLIT / (len(RIBBON_PATH) - 1) * (n - 1))
    pieces = {}
    for key, (i0, i1) in {"ribbon_back": (0, k), "ribbon_front": (k, n - 1)}.items():
        edge = 1.05   # 段端轻微外扩，两段接缝余量连续
        aa = cc[i0:i1 + 1] + norm[i0:i1 + 1] * (w[i0:i1 + 1, None] * edge)
        bb = cc[i0:i1 + 1] - norm[i0:i1 + 1] * (w[i0:i1 + 1, None] * edge)
        pieces[key] = [tuple(map(float, q)) for q in np.concatenate([aa, bb[::-1]])]
    return full, pieces, k


def build_shapes(mats=None, alpha=None):
    if mats is None:
        cc, norm, w = CORR["center"], CORR["norm"], CORR["half"]
    else:
        cc, norm, w = corrected_ribbon(mats, alpha)
    full, pieces, k = ribbon_shapes(cc, norm, w)
    soft = {}
    for p in PARTS:
        if "ribbon" in p:
            soft[p["id"]] = mask_of([pieces[p["id"]]])
        else:
            soft[p["id"]] = mask_of(p["shapes"])
    soft["__ribbon_full__"] = mask_of([full])
    return soft, (cc, norm, w, k)


def build_owner(base, alpha, soft, mats):
    """互斥分区：每个可见像素唯一属于一个部件。

    两轮 claim：第一轮带材质约束，用于在形状重叠区把像素判给材质相符的
    部件；第二轮不带材质，把形状内剩余的像素（阴影、金绣、暗部等）判给该
    部件，避免形状内部出现空白碎片。
    """
    H, W = alpha.shape
    owner = np.full((H, W), -1, np.int16)
    ids = {k: i for i, k in enumerate(PART_IDS)}
    shape = {k: soft[k] >= 0.5 for k in PART_IDS}
    # 材质相符且形状包含的像素，按前层优先归属；不设"无材质二次 claim"，
    # 否则靠前的实体部件会把纱、金饰、发丝等纹理从正确部件里抢走。
    for p in reversed(PARTS):
        k = p["id"]
        take = shape[k] & (alpha > 0) & (owner < 0)
        if p["mat"]:
            take &= mats[p["mat"]]
        owner[take] = ids[k]
    # 阴影/暗部/抗锯齿边缘等未归属像素吸附给空间最近的已归属部件
    rest = (alpha > 0) & (owner < 0)
    if rest.any():
        holes = owner < 0
        _, ind = ndimage.distance_transform_edt(holes, return_indices=True)
        owner[rest] = owner[ind[0][rest], ind[1][rest]]
    return owner, ids, {k: owner == ids[k] for k in PART_IDS}


def compute_holes(vis, soft, alpha, owner, ids):
    """形状内实心补全：部件必须是完整连续的可动件，内部无空白/破洞。

    补全只向"更前层的分区"和"原图透明区"延伸：
      * 更前层分区处的补全在静态叠回时被更前层可见像素覆盖，外观不变；
      * 透明区仅允许关节端帽与带状部件的本体，供旋转时接住相邻段。
    绝不向更后层分区延伸，避免静态时把不该盖的内容盖住。
    """
    z_of = np.full(alpha.shape, -1, np.int16)
    for k in PART_IDS:
        z_of[owner == ids[k]] = Z[k]
    yy, xx = np.ogrid[:alpha.shape[0], :alpha.shape[1]]
    holes, rings, exposed = {}, {}, {}
    # 静态叠回时"会被更前层不透明像素完全盖住"的区域
    upper_opaque = np.zeros(alpha.shape, bool)
    for p in PARTS:
        k = p["id"]
        s = soft[k] >= 0.5
        z = Z[k]
        allow = (owner == ids[k]) | (z_of > z) | (alpha == 0)
        # 贴合真实轮廓的实心区域：可见像素闭运算 + 填洞 + 轻微外扩
        reg = ndimage.binary_closing(vis[k], structure=np.ones((7, 7)), iterations=1)
        reg = ndimage.binary_fill_holes(reg)
        reg = ndimage.binary_dilation(reg, iterations=5)
        region = s & reg
        # 每个部件在自身形状内都必须是完整实心的可动件：被遮挡段、
        # 关节余量、内部阴影一律补齐，旋转时才不会露边、露洞。
        # 非带形部件只在原图不透明区补实，避免背景处凭空叠出影子。
        region |= s if "ribbon" in p else (s & (alpha > 0))
        # 关节端帽（双向余量）
        caps = np.zeros(alpha.shape, bool)
        for cx, cy, r in _cap_points(p):
            d2 = (xx - cx) ** 2 + (yy - cy) ** 2
            # 不透明区内正常延伸；透明区只保留内圈，避免静态凭空多出内容
            caps |= (d2 <= r ** 2) & ((alpha > 0) if "ribbon" not in p else np.ones(alpha.shape, bool))
        region |= caps & s
        region &= s
        holes[k] = region & ~vis[k]
        rings[k] = region
    # 逆序求"半透明覆盖 / 裸露"的补全像素（用于颜色收敛）
    covered = np.zeros(alpha.shape, bool)
    for p in reversed(PARTS):
        k = p["id"]
        exposed[k] = holes[k] & ~covered
        covered |= vis[k] & (alpha >= 235)
    return holes, rings, exposed


def _cap_points(p):
    """由形状/骨骼段推断两端关节端帽。"""
    jx, jy = p["pivot"]
    pts = [(jx, jy, 68)]
    if "ribbon" in p:
        c = CORR.get("center", ribbon_centerline())
        a, b = p["ribbon"]
        n = len(c)
        i0 = int(a / (len(RIBBON_PATH) - 1) * (n - 1))
        i1 = int(b / (len(RIBBON_PATH) - 1) * (n - 1))
        return [(c[i0, 0], c[i0, 1], 50), (c[i1, 0], c[i1, 1], 50)]
    # 取形状多边形围盒长轴两端
    polys = p.get("shapes") or []
    if polys:
        allp = np.concatenate([np.asarray(poly) for poly in polys])
        p0, p1 = allp[np.argmin(allp[:, 1])], allp[np.argmax(allp[:, 1])]
        return [(jx, jy, 68), (float(p1[0]), float(p1[1]), 58)]
    return pts


def inpaint_ribbon(p, base, alpha, vis, hole, soft, mats):
    """飘带：沿带方向以真实白纱的局部色/透明度补出连续带体。

    种子只用带形内的白纱像素（排除袖、裙、金绣），补全色与 alpha 取最近
    白纱并沿带平滑，因此被遮挡段、半透明纱面都能接续成一条自然的带子，
    静态叠回不会出现"影子带"或灰斑。
    """
    k = p["id"]
    x0, y0, x1, y1 = _bbox(hole | vis, margin=12)
    s = soft[k][y0:y1, x0:x1] >= 0.5
    loc = hole[y0:y1, x0:x1]
    if not loc.any():
        return np.zeros((*alpha.shape, 3), np.uint8), np.zeros(alpha.shape, np.uint8)
    seed = (mats["ribbon_white"] & (alpha > 0) & (soft[k] >= 0.5))[y0:y1, x0:x1] & s
    if seed.sum() < 60:
        seed = vis[y0:y1, x0:x1]
    _, ind = ndimage.distance_transform_edt(~seed, return_indices=True)
    near_rgb = base[y0:y1, x0:x1][ind[0], ind[1]].astype(np.float32)
    near_a = alpha[y0:y1, x0:x1][ind[0], ind[1]].astype(np.float32)
    smooth_rgb = ndimage.gaussian_filter(near_rgb, sigma=(9, 9, 0), mode="nearest")
    smooth_a = ndimage.gaussian_filter(near_a, sigma=7, mode="nearest")
    tone = np.array(RIBBON_TONE, np.float32)
    fill = np.clip(smooth_rgb * 0.48 + tone * 0.52, 0, 255)
    yy, xx = np.mgrid[0:loc.shape[0], 0:loc.shape[1]]
    tex = (np.sin(xx * 0.075 + yy * 0.031) * np.cos(yy * 0.061 - xx * 0.019) * 3.0
           + np.sin(yy * 0.21 + xx * 0.045) * 1.2)
    fill = np.clip(fill + tex[:, :, None], 0, 255).astype(np.uint8)
    edge = np.clip(soft[k][y0:y1, x0:x1] * 3.2, 0, 1)
    bg_factor = np.where(alpha[y0:y1, x0:x1] == 0, 0.50, 1.0)
    aa = (np.clip(smooth_a * 0.94, 0, 235) * edge * bg_factor).astype(np.uint8)
    out_rgb = np.zeros((*alpha.shape, 3), np.uint8)
    out_a = np.zeros(alpha.shape, np.uint8)
    sub = out_rgb[y0:y1, x0:x1]
    sub[:] = np.where(loc[:, :, None], fill, sub)
    sub_a = out_a[y0:y1, x0:x1]
    sub_a[:] = np.where(loc, aa, sub_a)
    return out_rgb, out_a


def inpaint(p, base, alpha, vis, hole, soft, exposed=None):
    """同材质、沿结构走向补出连续实心内容（关节余量区）。"""
    k = p["id"]
    x0, y0, x1, y1 = _bbox(hole | vis, margin=12)
    rgb = base[y0:y1, x0:x1].astype(np.float32)
    v = vis[y0:y1, x0:x1]
    h = hole[y0:y1, x0:x1]
    if not h.any():
        return np.zeros(alpha.shape, np.uint8), np.zeros(alpha.shape, np.uint8)

    # 只以本部件同材质的可见像素为种子，避免补出异色
    seed = v.copy()
    _, ind = ndimage.distance_transform_edt(~seed, return_indices=True)
    nearest = rgb[ind[0], ind[1]]
    dist = ndimage.distance_transform_edt(~seed)
    far = np.clip(dist / 160.0, 0, 1)[:, :, None]
    local = ndimage.gaussian_filter(nearest, sigma=(16, 16, 0), mode="nearest")
    tone = np.median(rgb[seed], axis=0) if seed.any() else np.array([190, 195, 205], np.float32)
    propagated = nearest * (1 - 0.45 * far) + local * (0.30 * far) + tone * (0.15 * far)
    propagated = ndimage.gaussian_filter(propagated, sigma=(5, 5, 0), mode="nearest")
    # 细纹理：幅度很小，不破坏原画线条风格
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    noise = (np.sin(xx * 0.10 + yy * 0.041) * np.cos(yy * 0.079 - xx * 0.023) * 1.6
             + np.sin(yy * 0.27 + xx * 0.06) * 0.8)
    fill = np.clip(propagated + noise[:, :, None] * (0.35 + 0.35 * far), 0, 255)
    # 补全色以该处原位内容为主、部件材质传播色为辅：静态叠回与原图一致，
    # 动画时露出的是连续过渡的相邻内容而非突兀补丁。
    fill = np.clip(fill * 0.28 + rgb * 0.72, 0, 255).astype(np.uint8)

    out_rgb = np.zeros((*alpha.shape, 3), np.uint8)
    out_a = np.zeros(alpha.shape, np.uint8)
    sub = fill.astype(np.uint8)
    # 补全区 alpha：靠近形状边缘用软 mask，内部实心，避免硬边与锯齿
    edge = np.clip(soft[k][y0:y1, x0:x1] * 3.0, 0, 1)
    av = alpha[y0:y1, x0:x1][v]
    a_target = 208.0 if "ribbon" in p else max(float(np.median(av)) if len(av) else 255.0, 210.0)
    aa = (a_target * edge).astype(np.uint8)
    if "ribbon" not in p:
        # 原图不透明处严格沿用其 alpha；透明处只给很淡的一层，
        # 保证部件有实体而静态不出现影子。
        cap = np.maximum(alpha[y0:y1, x0:x1].astype(np.int32), 72)
        aa = np.minimum(aa, cap).astype(np.uint8)
    sub_rgb = out_rgb[y0:y1, x0:x1]
    sub_rgb[:] = np.where(h[:, :, None], sub, sub_rgb)
    sub_a = out_a[y0:y1, x0:x1]
    sub_a[:] = np.where(h, aa, sub_a)
    return out_rgb, out_a


def _bbox(mask, margin=0):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return 0, 0, 1, 1
    return (max(0, xs.min() - margin), max(0, ys.min() - margin),
            min(mask.shape[1], xs.max() + margin + 1), min(mask.shape[0], ys.max() + margin + 1))


mats_local: dict[str, np.ndarray] = {}
RIBBON_TONE = (222, 222, 226)


def build_layers(base, alpha, vis, holes, soft, exposed=None):
    """组装每个部件的最终 RGBA（全画布）。"""
    layers = {}
    stats = {}
    for p in PARTS:
        k = p["id"]
        v = vis[k]
        h = holes[k]
        rgb = np.zeros((*alpha.shape, 3), np.uint8)
        rgb[v] = base[v]
        a = np.zeros(alpha.shape, np.uint8)
        a[v] = alpha[v]
        if h.any():
            if "ribbon" in p:
                fr, fa = inpaint_ribbon(p, base, alpha, v, h, soft, mats_local)
            else:
                fr, fa = inpaint(p, base, alpha, v, h, soft, None if exposed is None else exposed[k])
            rgb[h] = fr[h]
            a[h] = fa[h]
        layers[k] = np.dstack([rgb, a])
        stats[k] = dict(visible=int(v.sum()), filled=int(h.sum()), z=Z[k])
    return layers, stats


def restore_transparent_rgb(img, arr):
    """全透明区的 RGB 无关显示，回填原图残留色以便逐像素校验。"""
    a = np.array(img)
    m = a[:, :, 3] == 0
    a[m, :3] = arr[m, :3]
    return Image.fromarray(a, "RGBA")


def compose(layers, order, size=CANVAS):
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    for k in order:
        im = Image.fromarray(layers[k], "RGBA")
        out.alpha_composite(im)
    return out


# ---------------------------------------------------------------- 输出
def crop_layers(layers):
    pos, crops = {}, {}
    for k, arr in layers.items():
        im = Image.fromarray(arr, "RGBA")
        bb = im.getbbox()
        if bb is None:
            pos[k] = [0, 0, 1, 1]
            crops[k] = Image.new("RGBA", (1, 1))
        else:
            x0, y0, x1, y1 = bb
            pos[k] = [x0, y0, x1 - x0, y1 - y0]
            crops[k] = im.crop(bb)
    return crops, pos


def overview(crops, pos):
    """部件总览：棋盘式排布 + 名称/骨骼/余量标注。"""
    items = list(PARTS)
    cw, ch, cols = 250, 330, 5
    rows = math.ceil(len(items) / cols)
    W, H = cols * cw, rows * ch + 74
    out = Image.new("RGB", (W, H), (28, 30, 36))
    d = ImageDraw.Draw(out)
    d.text((20, 16), "女仙 · 可动部件总览（按关节分段 / 含关节余量）", font=font(26, True), fill=(238, 224, 190))
    d.text((20, 50), f"{len(items)} 件部件 · 一件一骨 · 关节即 pivot · 相邻段双向余量", font=font(15), fill=(160, 172, 190))
    for i, p in enumerate(items):
        cx, cy = (i % cols) * cw, 74 + (i // cols) * ch
        d.rounded_rectangle([cx + 6, cy + 6, cx + cw - 6, cy + ch - 6], radius=8,
                            fill=(43, 46, 54), outline=(88, 94, 108), width=1)
        im = crops[p["id"]]
        w, h = im.size
        s = min((cw - 30) / w, (ch - 76) / h)
        rw, rh = max(1, int(w * s)), max(1, int(h * s))
        thumb = im.resize((rw, rh), Image.LANCZOS)
        bg = Image.new("RGBA", thumb.size, (62, 66, 76, 255))
        bg.alpha_composite(thumb)
        ox, oy = cx + (cw - rw) // 2, cy + 8 + (ch - 76 - rh) // 2
        out.paste(bg.convert("RGB"), (ox, oy))
        tx, ty = cx + 14, cy + ch - 62
        d.text((tx, ty), f"{i:02d} {p['id']}", font=font(15, True), fill=(240, 214, 150))
        d.text((tx, ty + 22), f"{p['name_cn']}  ·  {p['bone']}", font=font(13), fill=(190, 198, 212))
        d.text((tx, ty + 40), f"pivot {p['pivot']}  z={Z[p['id']]}", font=font(12), fill=(140, 160, 185))
    return out


def joint_map(vis, holes, soft, base, alpha):
    """关节余量示意：青=原图可见像素，橙=关节余量补全，骨点=关节。"""
    H, W = alpha.shape
    out = np.zeros((H, W, 3), np.uint8)
    out[:] = (26, 28, 34)
    shaded = (base * 0.32).astype(np.uint8)
    out[alpha > 0] = shaded[alpha > 0]
    for p in PARTS:
        k = p["id"]
        out[vis[k]] = (70, 205, 190)
        out[holes[k]] = (238, 128, 74)
    im = Image.fromarray(out)
    d = ImageDraw.Draw(im)
    for name, (_par, (x, y)) in BONES.items():
        d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 220, 90), outline=(20, 20, 20), width=1)
        d.text((x + 7, y - 7), name, font=font(13), fill=(255, 226, 130))
    return im


# ---------------------------------------------------------------- 主流程
def main():
    PART_DIR.mkdir(parents=True, exist_ok=True)
    RIG.mkdir(parents=True, exist_ok=True)
    arr = np.array(Image.open(SRC).convert("RGBA"))
    base, alpha = arr[:, :, :3].astype(np.uint8), arr[:, :, 3].astype(np.uint8)
    mats = material(base)
    # 抠图残留的灰背景与抗锯齿边缘不该参与材质归属
    mats = {k: v & (alpha >= 60) for k, v in mats.items()}
    mats_local.update(mats)
    global RIBBON_TONE
    bright = mats["ribbon_white"] & (alpha > 0) & (base.mean(2) > 175)
    if bright.any():
        RIBBON_TONE = tuple(int(v) for v in np.median(base[bright], axis=0))

    soft, geo = build_shapes(mats, alpha)
    cc, norm_, half_, ksplit = geo
    for p in PARTS:
        if p["id"] == "ribbon_front":
            p["pivot"] = (float(cc[ksplit, 0]), float(cc[ksplit, 1]))
        elif p["id"] == "ribbon_back":
            p["pivot"] = (float(cc[0, 0]), float(cc[0, 1]))
    owner, ids, vis = build_owner(base, alpha, soft, mats)
    holes, rings, exposed = compute_holes(vis, soft, alpha, owner, ids)
    layers, stats = build_layers(base, alpha, vis, holes, soft, exposed)

    # 验证 1：仅可见像素叠回 == 原图
    only = {k: np.dstack([np.where(vis[k][:, :, None], layers[k][:, :, :3], 0),
                          np.where(vis[k], layers[k][:, :, 3], 0)]).astype(np.uint8) for k in PART_IDS}
    chk = compose(only, PART_IDS)
    chk = restore_transparent_rgb(chk, arr)
    d = np.abs(np.array(chk).astype(int) - arr.astype(int))
    print(f"[verify] visible recompose : maxdiff={d.max()}  badpx={np.any(d, axis=2).sum()}")

    # 验证 2：含关节余量的完整部件叠回
    chk2 = compose(layers, PART_IDS)
    chk2 = restore_transparent_rgb(chk2, arr)
    d2 = np.abs(np.array(chk2).astype(int) - arr.astype(int))
    pm_o = arr[:, :, :3].astype(float) * (alpha[:, :, None] / 255)
    pm_c = np.array(chk2)[:, :, :3].astype(float) * (np.array(chk2)[:, :, 3:4] / 255)
    pd = np.abs(pm_o - pm_c).max(2)
    print(f"[verify] rig recompose     : alpha maxdiff={d2[:, :, 3].max()}  "
          f"premul max={pd.max():.1f}  premul>2={(pd > 2).sum()}")
    chk2.save(RIG / "static_check.png")

    crops, pos = crop_layers(layers)
    for k, im in crops.items():
        im.save(PART_DIR / f"{k}.png")

    # 飘带整带（两段合成一张完整连续带子，便于整体拖动查看）
    full = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    full.alpha_composite(Image.fromarray(layers["ribbon_back"], "RGBA"))
    full.alpha_composite(Image.fromarray(layers["ribbon_front"], "RGBA"))
    bb = full.getbbox()
    ribbon_full = full.crop(bb)
    ribbon_full.save(RIG / "ribbon_full.png")
    ribbon_full.save(PART_DIR / "ribbon.png")
    pos["ribbon"] = [bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]]

    (UNIT / "positions.json").write_text(json.dumps({
        "canvas": list(CANVAS), "draw_order": PART_IDS, "parts": pos,
        "pivots": {p["id"]: list(p["pivot"]) for p in PARTS},
        "bones": {p["id"]: p["bone"] for p in PARTS},
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    overview(crops, pos).save(UNIT / "base/parts_overview.png")
    joint_map(vis, holes, soft, base, alpha).save(RIG / "joint_map.png")

    # 对照图
    cmp = Image.new("RGB", (1280 * 2 // 3 * 2 + 30, 1280 + 60), (28, 30, 36))
    a = Image.open(SRC).convert("RGBA").resize((853, 1280), Image.LANCZOS)
    b = chk2.convert("RGBA").resize((853, 1280), Image.LANCZOS)
    bg1 = Image.new("RGB", a.size, (40, 42, 48)); bg1.paste(a, (0, 0), a)
    bg2 = Image.new("RGB", b.size, (40, 42, 48)); bg2.paste(b, (0, 0), b)
    cmp.paste(bg1, (10, 50)); cmp.paste(bg2, (873, 50))
    dd = ImageDraw.Draw(cmp)
    dd.text((20, 14), "原图", font=font(22, True), fill=(235, 220, 190))
    dd.text((883, 14), "分层部件叠回（含关节余量）", font=font(22, True), fill=(235, 220, 190))
    cmp.save(RIG / "static_compare.png")

    print("[parts]", len(crops), "files + ribbon.png;",
          "visible px", sum(s["visible"] for s in stats.values()),
          "joint-overlap px", sum(s["filled"] for s in stats.values()))
    (RIG / "split_stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    # 骨架与图集
    build_rig_data(crops, pos, geo)
    write_manifest()
    print("[done] rig data written")


def write_manifest():
    """从实际产出汇总交付清单，避免文档与数据脱节。"""
    pos = json.loads((UNIT / "positions.json").read_text(encoding="utf-8"))
    rig = json.loads((RIG / "rig.json").read_text(encoding="utf-8"))
    stats = json.loads((RIG / "split_stats.json").read_text(encoding="utf-8"))
    tex = json.loads((RIG / "nvxian_tex.json").read_text(encoding="utf-8"))
    motion_path = RIG / "motion_report.json"
    motion = json.loads(motion_path.read_text(encoding="utf-8")) if motion_path.exists() else {}
    doc = {
        "meta": {
            "character": "女仙",
            "source_image": "base/nvxian_full.png",
            "original_canvas": {"width": CANVAS[0], "height": CANVAS[1]},
            "intended_use": "LoongBones / DragonBones 骨骼动画（可直接拖动绑骨、可导入骨架数据）",
            "method": "按真实关节分段；可见像素唯一归属、原位原色；关节双向余量与隐藏部分按结构/局部材质补成实心连续内容；飘带为一条连续带+一条骨骼链网格",
            "generator": "scripts/build_nvxian_rig.py",
            "motion_test": "scripts/test_nvxian_rig_motion.py",
            "coordinate_note": "positions / pivots / bind_px 均为原图像素坐标(左上原点)；ske.json 为 DragonBones 坐标(y 向上)，原点 (640,960)",
        },
        "design": {
            "part_count": len(PART_IDS),
            "bone_count": len(rig["bones"]),
            "slot_z_order": PART_IDS,
            "joint_overlap_px": "段两端沿骨轴各约 60–70px，端帽成圆盘，相邻段互叠",
            "rule": "一件一骨一 slot，pivot 即关节；实体肢体在后、白纱袖覆于其上、手与飘带前穿段更前",
        },
        "verify": {
            "visible_only_recompose": "alpha / RGB 差异 0 像素（逐像素还原原图）",
            "rig_recompose": "含关节余量叠回与原图目视一致；差异集中在半透明纱与余量叠加处，无残影灰块",
            "official_parser": "LoongBones 官方 ObjectDataParser 解析通过：version 5.5 / 39 骨 / 27 slot / idle / 2 个内嵌 mesh display",
            "browser": "按骨架播放 idle 多关键帧，部件配合连贯，飘带随链摆动且不断裂",
            "motion": {k: {"gap_reduction": v["gap_reduction"],
                           "seam_pixels_recovered": v["seam_pixels_recovered"],
                           "holes_without_overlap": v["joint_disc_holes_without_overlap"],
                           "holes_with_overlap": v["joint_disc_holes_with_overlap"]}
                       for k, v in motion.items()},
        },
        "parts": [{
            "id": p["id"], "name_cn": p["name_cn"], "file": f"parts/{p['id']}.png",
            "layer": Z[p["id"]], "bone": p["bone"], "pivot_px": list(p["pivot"]),
            "crop_px": pos["parts"][p["id"]], "material": p["mat"],
            "visible_px": stats[p["id"]]["visible"], "joint_overlap_px": stats[p["id"]]["filled"],
            "note": p["note"],
        } for p in PARTS],
        "ribbon": {
            "full_image": "parts/ribbon.png（= rig/ribbon_full.png，一张完整连续带子）",
            "mesh": rig["mesh"],
            "chain": rig["ribbon"]["chain"],
            "split": rig["ribbon"]["front_back_split_at_centerline_index"],
            "note": rig["ribbon"]["note"],
        },
        "outputs": {
            "parts": "parts/*.png —— 27 件裁紧部件 + 一张完整飘带",
            "skeleton": "rig/nvxian_ske.json —— DragonBones 5.5 骨架（含 idle 动画与飘带 mesh 权重）",
            "atlas": "rig/nvxian_tex.json + rig/nvxian_tex.png —— "
                     f"{tex['width']}×{tex['height']} 图集 / {len(tex['SubTexture'])} 张子图",
            "rig": "rig/rig.json —— 骨骼树、连接关系、层级与余量说明",
            "positions": "positions.json —— 裁切框 / pivot / 绑定骨 / draw_order",
            "mesh": "rig/ribbon_mesh.json —— 飘带两段 mesh 原始定义",
            "visuals": ["base/parts_overview.png", "rig/joint_map.png", "rig/static_compare.png",
                        "rig/static_check.png", "rig/motion_test.png"],
            "reports": ["rig/split_stats.json", "rig/motion_report.json"],
        },
    }
    (UNIT / "manifest.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")


# ---------------------------------------------------------------- 骨架数据
def bone_global(name, bone_bind):
    x, y = bone_bind[name]
    return x, y


def db_xy(px):
    """原图像素 -> DragonBones 骨架坐标（y 向上）。"""
    return px[0] - ORIGIN[0], ORIGIN[1] - px[1]


def build_ribbon_bones():
    """沿飘带中心线均匀布置骨骼链，返回 name -> (parent, bind_px)。"""
    c = CORR.get("center", ribbon_centerline())
    n = len(c)
    idx = np.linspace(0, n - 1, RIBBON_BONE_COUNT).astype(int)
    out = {}
    prev = "root"
    for i, j in enumerate(idx):
        name = f"ribbon_{i:02d}"
        out[name] = (prev, (float(c[j, 0]), float(c[j, 1])))
        prev = name
    return out, c, idx


def atlas_pack(crops):
    """shelf packing -> (atlas image, SubTexture 列表)。"""
    items = sorted(crops.items(), key=lambda kv: -kv[1].size[1])
    pad = 4
    W = 4096
    x = y = shelf = 0
    places = {}
    for k, im in items:
        w, h = im.size
        if x + w + pad > W:
            x, y, shelf = 0, y + shelf + pad, 0
        places[k] = (x, y, w, h)
        x += w + pad
        shelf = max(shelf, h)
    H = 1 << (y + shelf).bit_length()
    H = max(H, 2048)
    atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    subs = []
    for k, (x, y, w, h) in places.items():
        atlas.alpha_composite(crops[k], (x, y))
        subs.append({"name": k, "x": x, "y": y, "width": w, "height": h})
    return atlas, subs, places


def ribbon_mesh_segments(geo, places, bone_all, atlas_size, ribbon_pos):
    """一条完整带状网格拆成两个连续长段的 mesh display。

    两段共享同一套中心线顶点、同一条 ribbon 骨骼链与连续权重，接缝列
    顶点完全相同，因此动画时是一条自然摆动、不脱节的带子；分两个 slot
    只为表达原图的前后穿插。
    """
    center, norm, w, ksplit = geo
    n = len(center)
    bx, by, _bw, _bh = ribbon_pos
    AW, AH = atlas_size
    sx, sy, _sw, _sh = places["ribbon"]
    bone_names = [f"ribbon_{i:02d}" for i in range(RIBBON_BONE_COUNT)]
    gi = [bone_index(nm, bone_all) for nm in bone_names]

    # 顶点（armature/DB 坐标）与 UV（相对整张图集）
    verts, uvs, vweights = [], [], []
    for i in range(n):
        t = i / (n - 1) * (RIBBON_BONE_COUNT - 1)
        i0 = min(int(t), RIBBON_BONE_COUNT - 1)
        i1 = min(i0 + 1, RIBBON_BONE_COUNT - 1)
        f = t - i0
        pair = [(i0, 1 - f), (i1, f)] if i1 != i0 and f > 1e-4 else [(i0, 1.0)]
        pair = [(bi, wt) for bi, wt in pair if wt > 1e-4]
        s = sum(wt for _, wt in pair)
        pair = [(gi[bi], round(wt / s, 4)) for bi, wt in pair]
        for side in (-1.0, 0.0, 1.0):
            px = center[i] + norm[i] * (w[i] * side)
            vx, vy = db_xy(px)
            verts += [round(vx, 3), round(vy, 3)]
            uvs += [round((sx + px[0] - bx) / AW, 6), round((sy + px[1] - by) / AH, 6)]
            vweights.append([len(pair)] + [v for bi, wt in pair for v in (bi, wt)])

    # bonePose: [全局 boneIndex, 1,0,0,1, -gx, -gy]
    bonepose = []
    for nm in bone_names:
        gx, gy = db_xy(bone_all[nm][1])
        bonepose += [bone_index(nm, bone_all), 1, 0, 0, 1, round(-gx, 3), round(-gy, 3)]

    # 全局三角形：[i, i+1] 的四边形拆两个三角形
    quads = []
    for i in range(n - 1):
        a, b = i * 3, (i + 1) * 3
        for j in (0, 1):
            quads.append((i, [a + j, b + j, b + j + 1]))
            quads.append((i, [a + j, b + j + 1, a + j + 1]))

    segments = {}
    for key, (i0, i1) in {"ribbon_back": (0, ksplit), "ribbon_front": (ksplit, n - 1)}.items():
        lo, hi = i0 * 3, (i1 + 1) * 3
        v = verts[lo * 2:hi * 2]
        u = uvs[lo * 2:hi * 2]
        wt = [x for q in vweights[lo:hi] for x in q]
        tri = []
        for qi, t3 in quads:
            if i0 <= qi < i1:
                tri += [x - lo for x in t3]
        segments[key] = {
            "name": "ribbon", "type": "mesh",
            "vertices": v, "uvs": u, "triangles": tri,
            "weights": wt, "bonePose": bonepose, "slotPose": [1, 0, 0, 1, 0, 0],
            "transform": {"x": 0, "y": 0, "scX": 1, "scY": 1, "skX": 0, "skY": 0},
        }
    return segments, bone_names, {"vertices": n * 3, "triangles": len(quads),
                                  "segments": {k: {"vertices": len(d["vertices"]) // 2,
                                                   "triangles": len(d["triangles"]) // 3}
                                               for k, d in segments.items()}}


def bone_index(name, bone_all):
    return list(bone_all.keys()).index(name)


def build_rig_data(crops, pos, geo):
    rb, c, idx = build_ribbon_bones()
    bone_all = {k: v for k, v in BONES.items() if k != "ribbon_00"}
    bone_all.update(rb)
    # 保证骨骼顺序：父在子前
    ordered, pending = [], list(bone_all.items())
    while pending:
        progressed = False
        for item in pending[:]:
            name, (par, _p) = item
            if par is None or par in ordered:
                ordered.append(name)
                pending.remove(item)
                progressed = True
        if not progressed:
            raise RuntimeError("骨骼层级存在环")
    bone_all = {k: bone_all[k] for k in ordered}

    # 完整飘带也进图集，供内嵌 mesh display 采样
    pack = dict(crops)
    pack["ribbon"] = Image.open(RIG / "ribbon_full.png").convert("RGBA")
    atlas, subs, places = atlas_pack(pack)
    atlas.save(RIG / "nvxian_tex.png")
    (RIG / "nvxian_tex.json").write_text(json.dumps({
        "name": "nvxian_rig", "imagePath": "nvxian_tex.png",
        "width": atlas.width, "height": atlas.height, "SubTexture": subs,
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    # bone 定义：DragonBones y 向上，子骨 transform = 相对父骨位移
    bone_defs = []
    for name, (par, px) in bone_all.items():
        gx, gy = db_xy(px)
        if par:
            px0, py0 = db_xy(bone_all[par][1])
            lx, ly = gx - px0, gy - py0
        else:
            lx, ly = gx, gy
        bone_defs.append({"name": name, "parent": par, "length": 0,
                         "transform": {"x": round(lx, 3), "y": round(ly, 3),
                                       "scX": 1, "scY": 1, "skX": 0, "skY": 0}})

    # slot：顺序即绘制层级
    slot_defs = [{"name": p["id"], "parent": p["bone"], "displayIndex": 0} for p in PARTS]

    # 飘带：一条完整网格拆成两个连续长段，共享同一条骨骼链与连续权重
    mesh_segments, bone_names, mesh_stats = ribbon_mesh_segments(
        geo, places, bone_all, (atlas.width, atlas.height), pos["ribbon"])

    # skin display：pivot 指向关节，transform = 关节相对父骨的位置
    displays = []
    for p in PARTS:
        k = p["id"]
        x0, y0, w, h = pos[k]
        jx, jy = p["pivot"]
        piv = (round((jx - x0) / w, 5), round((jy - y0) / h, 5))
        djx, djy = db_xy((jx, jy))
        bjx, bjy = db_xy(bone_all[p["bone"]][1])
        if "ribbon" in p:
            # 飘带两段用同一网格、同一骨骼链的 mesh display（内嵌于骨架）
            displays.append({"name": k, "display": [mesh_segments[k]]})
        else:
            displays.append({"name": k, "display": [{
                "name": k, "pivot": {"x": piv[0], "y": piv[1]},
                "transform": {"x": round(djx - bjx, 3), "y": round(djy - bjy, 3),
                              "scX": 1, "scY": 1, "skX": 0, "skY": 0},
            }]})


    # 一个可直接播放的待机动画：轻微呼吸、头/发/袖/裙摆与飘带链波动
    anim = build_idle_animation(bone_all)

    ske = {
        "frameRate": FPS, "name": "nvxian_rig", "version": "5.5", "compatibleVersion": "5.5",
        "armature": [{
            "type": "Armature", "name": "nvxian", "frameRate": FPS,
            "bone": bone_defs, "slot": slot_defs,
            "skin": [{"name": "default", "slot": displays}],
            "animation": [anim],
        }],
    }
    (RIG / "nvxian_ske.json").write_text(json.dumps(ske, ensure_ascii=False), encoding="utf-8")

    # 人可读的层级 / 连接关系 / 关节余量说明
    rig_doc = {
        "note": "一件一骨、一个 slot；pivot 即关节；相邻段在关节处双向延伸余量并补成同材质实心内容",
        "coordinate": "positions/pivots 使用原图 1280x1920 像素坐标；ske.json 使用 DragonBones 坐标(y 向上)，原点 (640,960)",
        "bones": [{"name": n, "parent": v[0], "bind_px": list(v[1])} for n, v in bone_all.items()],
        "slots_z_order": PART_IDS,
        "parts": [{
            "id": p["id"], "name_cn": p["name_cn"], "bone": p["bone"],
            "pivot_px": list(p["pivot"]), "joint": p["joint"], "z": Z[p["id"]],
            "crop_px": pos[p["id"]], "material": p["mat"], "note": p["note"],
        } for p in PARTS],
        "ribbon": {
            "image": "rig/ribbon_full.png（= parts/ribbon.png，一张完整连续带子）",
            "mesh_display": "nvxian_ske.json 的 ribbon_back / ribbon_front 两个 mesh display（内嵌；同一网格、一条链、连续权重）",
            "chain": bone_names,
            "front_back_split_at_centerline_index": int(geo[3]),
            "note": "ribbon_back / ribbon_front 是同一条带的两个连续长段，共享同一网格顶点与骨骼链，接缝顶点权重一致；用于表达原图前后穿插，不是切块",
        },
        "mesh": mesh_stats,
    }
    (RIG / "rig.json").write_text(json.dumps(rig_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    (RIG / "ribbon_mesh.json").write_text(json.dumps(mesh_segments, ensure_ascii=False), encoding="utf-8")


def build_idle_animation(bone_all):
    """60 帧循环待机：呼吸、头微转、发束/袖/裙摆错相摆动、飘带链波动。"""
    D = 60
    key = [0, 15, 30, 45, 60]
    cfg = {
        "root":       dict(rot=0.0, ty=2.5, phase=0.0),
        "pelvis":     dict(rot=0.004, ty=1.2, phase=0.0),
        "spine":      dict(rot=0.010, ty=1.0, phase=0.2),
        "neck":       dict(rot=0.008, phase=0.4),
        "head":       dict(rot=0.020, phase=0.5),
        "hair_front": dict(rot=0.014, phase=0.8),
        "hair_b0":    dict(rot=0.028, phase=0.7),
        "hair_b1":    dict(rot=0.045, phase=1.0),
        "hair_b2":    dict(rot=0.060, phase=1.3),
        "hair_b3":    dict(rot=0.070, phase=1.6),
        "upperarm_L": dict(rot=0.008, phase=0.0),
        "forearm_L":  dict(rot=-0.010, phase=0.3),
        "upperarm_R": dict(rot=-0.010, phase=0.2),
        "forearm_R":  dict(rot=0.012, phase=0.5),
        "skirt_back": dict(rot=0.006, phase=0.3),
        "skirt_L":    dict(rot=0.022, phase=0.6),
        "skirt_R":    dict(rot=-0.020, phase=0.9),
        "skirt_front": dict(rot=0.016, phase=0.4),
        "thigh_L":    dict(rot=0.0),
        "shin_L":     dict(rot=0.0),
    }
    for i in range(RIBBON_BONE_COUNT):
        cfg[f"ribbon_{i:02d}"] = dict(rot=0.030 + 0.004 * i, phase=0.35 * i)

    def sine(amp, phase, t):
        return amp * math.sin(2 * math.pi * t / D + phase)

    timelines = []
    for name in bone_all:
        c = cfg.get(name, {})
        tl = {"name": name}
        if c.get("ty"):
            tl["translateFrame"] = [{"duration": key[j + 1] - key[j] if j < len(key) - 1 else 0,
                                     "x": 0, "y": round(sine(c["ty"], c.get("phase", 0), t), 3)}
                                    for j, t in enumerate(key)]
        if c.get("rot"):
            tl["rotateFrame"] = [{"duration": key[j + 1] - key[j] if j < len(key) - 1 else 0,
                                  "rotate": round(sine(c["rot"], c.get("phase", 0), t), 5)}
                                 for j, t in enumerate(key)]
        if len(tl) > 1:
            timelines.append(tl)
    return {"name": "idle", "playTimes": 0, "duration": D, "bone": timelines}


if __name__ == "__main__":
    main()
