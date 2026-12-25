#!/usr/bin/env python3
"""去除 AI 拆图的高饱和纯色背景（品红/玫红/粉红等），输出透明 PNG。
自适应：从四角采样背景色，按像素到背景色的距离算 alpha，反解前景色。
裁掉右下角平台水印。用法: python remove_ai_bg.py <输入png> <输出png>
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

src, dst = sys.argv[1], sys.argv[2]
im = np.array(Image.open(src).convert("RGB")).astype(float)
H, W = im.shape[:2]

# 四角采样背景色（每角 80x80）
k = 80
corners = np.concatenate([
    im[:k, :k].reshape(-1, 3), im[:k, -k:].reshape(-1, 3),
    im[-k:, :k].reshape(-1, 3), im[-k:, -k:].reshape(-1, 3),
])
Bg = np.median(corners, axis=0)

# 背景是单一高饱和红/紫/品红色。用 HSV 判据把这类像素（含与主体混合的边缘）
# 直接判为透明，避免软阈值在边缘留一圈发光光晕。
import colorsys
hsv = np.array(Image.open(src).convert("RGB").convert("HSV")).astype(float)
Hue, Sat, Val = hsv[:, :, 0] * 360 / 255, hsv[:, :, 1] / 255, hsv[:, :, 2] / 255
# 红紫范围：色相 280~360 或 0~15；高饱和
magenta = (((Hue >= 275) | (Hue <= 15)) & (Sat > 0.35))
# 距离采样背景色近的也算背景（覆盖偏粉/偏玫红的变体）
dist_bg = np.linalg.norm(im - Bg, axis=2)
near_bg = dist_bg < 95
bg_mask = magenta | near_bg

alpha = np.where(bg_mask, 0.0, 1.0)
# 关键：只有连通到画布边缘的背景才是真背景。主体内部的高饱和色块（宝石、
# 衣饰、发梢混色）不连通边缘，必须保留，否则会在主体上抠出玫红破洞。
fg = alpha > 0.5
lab, n = ndimage.label(fg)
if n:
    edge_labels = set(np.unique(np.concatenate([
        lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]
    ]))) - {0}
    # 与边缘连通的前景块本就该是主体；真正要排除的是"背景被误判为前景"
    # 反过来：把不连通边缘的背景小洞（破洞）填回
bg = ~fg
blab, bn = ndimage.label(bg)
if bn:
    edge_bg = set(np.unique(np.concatenate([
        blab[0, :], blab[-1, :], blab[:, 0], blab[:, -1]
    ]))) - {0}
    for i in range(1, bn + 1):
        if i not in edge_bg:
            bg[blab == i] = False  # 内部背景块填回前景
    fg = ~bg
alpha = fg.astype(float)
# 形态学收缩 1px 去掉贴边混色像素，再轻微抗锯齿
hard = ndimage.binary_erosion(alpha > 0.5, iterations=1)
alpha = ndimage.gaussian_filter(hard.astype(float), sigma=0.7)
alpha[alpha < 0.05] = 0

# 前景色：alpha 已硬判。清理主体内部残留的背景色像素（AI 生成时露底），
# 用最近邻主体色替换——只改颜色不改形状，避免玫红破斑。
F = np.clip(im, 0, 255).copy()
hsv2 = np.array(Image.open(src).convert("RGB").convert("HSV")).astype(float)
Hu2, Sa2, Va2 = hsv2[:, :, 0] * 360 / 255, hsv2[:, :, 1] / 255, hsv2[:, :, 2] / 255
# 高饱和品红/粉紫，且很亮 = 背景残留色（金冠暗红宝石 Hue 不在此范围，保留）
residue = (Hu2 >= 285) & (Hu2 <= 345) & (Sa2 > 0.45) & (Va2 > 0.78) & (alpha > 0.5)
if residue.any():
    clean_px = ~residue & (alpha > 0.5)
    if clean_px.any():
        _, ind = ndimage.distance_transform_edt(~clean_px, return_indices=True)
        nearest = F[ind[0], ind[1]]
        F[residue] = nearest[residue]

out = np.dstack([F.astype(np.uint8), (alpha * 255).astype(np.uint8)])
# 裁右下角水印（整块置透明；主体一般不在该角落）
out[int(H * 0.925):, int(W * 0.82):, 3] = 0
Image.fromarray(out, "RGBA").save(dst)
print(f"{src} -> {dst}  Bg={Bg.round(0)}  alpha>0.5={int((alpha>0.5).sum())}")
