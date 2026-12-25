#!/usr/bin/env python3
"""从全身立绘 nvxian_full.png 按区域+颜色提取各部件可见像素（方案2：原图为主）。
输出 1280x1920 全画布对齐的 RGBA 部件到 /tmp/nvxian_split_ai/，并生成验收叠图。
不修改项目 parts/ 目录——需人工验收后再决定是否替换。
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "public/assets/units/nvxian/base/nvxian_full.png"
OUT = Path("/tmp/nvxian_split_ai")
OUT.mkdir(parents=True, exist_ok=True)

im = np.array(Image.open(SRC).convert("RGBA")).astype(float)
H, W = im.shape[:2]
rgb = im[:, :, :3]
A = im[:, :, 3]
R, G, B = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
Y, X = np.ogrid[:H, :W]
lum = rgb.mean(2)
sat = rgb.max(2) - rgb.min(2)

def inbox(x0, y0, x1, y1):
    return (X >= x0) & (X < x1) & (Y >= y0) & (Y < y1)

# 颜色判据
def skin():
    return (R > 165) & (R > G + 10) & (G > B + 6) & (sat > 18)

def gold():
    return (R > 135) & (G > 90) & (B < 155) & (R > B + 28) & (G > B + 12)

def steel():
    return (lum > 125) & (sat < 50) & (np.abs(R - B) < 45)

def dark_hair():
    return (lum < 135) & ~(skin()) & ~(gold())

def blue():
    return (B > R + 6) & (lum > 85)

def white():
    return (lum > 175) & (sat < 40)

def clean(mask, mine=40, close=1):
    """去掉小碎块、填小洞、轻微闭运算。"""
    lab, n = ndimage.label(mask)
    if n:
        sizes = np.bincount(lab.ravel())
        keep = np.zeros_like(mask)
        for i, s in enumerate(sizes):
            if i == 0 or s < mine:
                continue
            keep |= lab == i
        mask = keep
    if close:
        mask = ndimage.binary_closing(mask, iterations=close)
    return mask

# 区域框（原图坐标，含余量）
SPECS = {
    "crown":    ((540, 140, 780, 300), lambda: gold() & (lum > 120)),
    "head":     ((590, 300, 810, 570), lambda: skin()),
    "hair":     ((600, 220, 900, 900), lambda: dark_hair()),
    "sword":    ((40, 1150, 440, 1840), lambda: steel()),
    "arm_l":    ((180, 780, 440, 1620), lambda: skin()),
    "arm_r":    ((820, 780, 1080, 1600), lambda: skin()),
    "leg_front": ((540, 1480, 800, 1880), lambda: skin() | (gold() & (lum > 150))),
    "torso":    ((470, 480, 830, 1280), lambda: blue() | gold() | white()),
    "skirt":    ((360, 1080, 950, 1880), lambda: blue() | white()),
    "sleeve_l": ((110, 620, 460, 1420), lambda: white()),
    "sleeve_r": ((840, 600, 1170, 1420), lambda: white()),
}

report = []
for name, (box, criterion) in SPECS.items():
    m = inbox(*box) & (A > 90) & criterion()
    m = clean(m, mine=60, close=1)
    # 输出：保留原图像素，alpha 用原图 alpha × mask（保留半透明）
    out = np.zeros((H, W, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(A * m, 0, 255).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(OUT / f"{name}.png")
    ys, xs = np.where(m)
    report.append((name, int(m.sum()), (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(xs) else None))

# 验收叠图
def onbg(im_rgba):
    bg = Image.new("RGB", (W, H), (45, 48, 54))
    bg.paste(im_rgba, (0, 0), im_rgba)
    return bg

comp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
for name in ["skirt", "hair", "arm_l", "arm_r", "leg_front", "torso",
             "sleeve_l", "sleeve_r", "crown", "head", "sword"]:
    comp.alpha_composite(Image.open(OUT / f"{name}.png").convert("RGBA"))

panels = [onbg(Image.open(SRC).convert("RGBA")), onbg(comp)]
tw, th = 512, 768
canvas = Image.new("RGB", (tw * 2 + 30, th + 40), (28, 30, 36))
d = ImageDraw.Draw(canvas)
for i, (lab, p) in enumerate([("原图", panels[0]), ("11件提取叠合", panels[1])]):
    canvas.paste(p.resize((tw, th), Image.LANCZOS), (10 + i * (tw + 10), 32))
    d.text((10 + i * (tw + 10), 10), lab, fill=(230, 220, 190))
canvas.save(OUT / "overview.png")

# 每件缩略
cols, cw, chh = 4, 240, 360
rows = 3
grid = Image.new("RGB", (cols * (cw + 8) + 8, rows * (chh + 24) + 30), (28, 30, 36))
dg = ImageDraw.Draw(grid)
for i, (name, _, _) in enumerate(report):
    p = onbg(Image.open(OUT / f"{name}.png").convert("RGBA")).resize((cw, chh), Image.LANCZOS)
    x = 8 + (i % cols) * (cw + 8)
    y = 26 + (i // cols) * (chh + 24)
    grid.paste(p, (x, y))
    dg.text((x, y - 14), name, fill=(230, 220, 190))
grid.save(OUT / "parts_grid.png")

print("name          pixels     bbox")
for name, n, bb in report:
    print(f"{name:12s} {n:9d}  {bb}")
