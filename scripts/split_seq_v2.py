#!/usr/bin/env python3
"""把 AI 生成的 4 格动作序列表切成独立帧，抠白底，统一尺寸。"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image

SRC = Path("public/assets/units/hd/seq_v2/An_animation_reference_sheet_s_2026-11-21T03-51-03.png")
OUT = Path("public/assets/units/hd/seq_v2/frames")
OUT.mkdir(exist_ok=True)

im = Image.open(SRC).convert("RGB")
a = np.array(im)
H, W = a.shape[:2]
white = (a[:, :, 0] > 235) & (a[:, :, 1] > 235) & (a[:, :, 2] > 235)
nonwhite = (~white).sum(axis=0)
segs = []
st = None
for x in range(W):
    if nonwhite[x] > 3 and st is None:
        st = x
    elif nonwhite[x] <= 3 and st is not None:
        segs.append((st, x - 1))
        st = None
if st is not None:
    segs.append((st, W - 1))
segs = [s for s in segs if s[1] - s[0] > 100]
print("找到帧:", segs)


def cut_white(sub):
    h, w = sub.shape[:2]
    r, g, b = [sub[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    bg = (mn >= 227) & (sat < 26)
    vis = np.zeros((h, w), bool)
    q = deque()
    step = 2
    for x in range(0, w, step):
        for y in (0, h - 1):
            if bg[y, x] and not vis[y, x]:
                vis[y, x] = True
                q.append((y, x))
    for y in range(0, h, step):
        for x in (0, w - 1):
            if bg[y, x] and not vis[y, x]:
                vis[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((step, 0), (-step, 0), (0, step), (0, -step), (1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and bg[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))
    return vis


frames = []
for i, (x0, x1) in enumerate(segs):
    sub = a[:, x0:x1 + 1].copy()
    bgmask = cut_white(sub)
    rgba = np.dstack([sub, np.where(bgmask, 0, 255).astype(np.uint8)])
    img = Image.fromarray(rgba, "RGBA")
    box = img.getchannel("A").getbbox()
    if box:
        img = img.crop(box)
    frames.append(img)
    print(f"frame{i + 1}: {img.size}")

# 统一尺寸：以最高帧为基准，所有帧居中放到相同画布
TW = max(f.width for f in frames) + 20
TH = max(f.height for f in frames) + 20
for i, f in enumerate(frames):
    canvas = Image.new("RGBA", (TW, TH), (0, 0, 0, 0))
    canvas.alpha_composite(f, ((TW - f.width) // 2, TH - f.height))
    canvas.save(OUT / f"frame_{i + 1}.png")
print(f"统一输出 {TW}x{TH} 共 {len(frames)} 帧")
