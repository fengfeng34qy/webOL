#!/usr/bin/env python3
"""清理 parts_v2 部件图：抠白底 + 去灰脖子 + 去半透明毛边。"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image

ROOT = Path("public/assets/units/hd/parts_v2")
OUT = ROOT / "clean"
OUT.mkdir(exist_ok=True)

# 部件识别（按文件名关键词）
PARTS = {
    "A_single_isolated_game_sprite__2026-11-21T03-18-21": "torso",
    "A_single_isolated_game_sprite__2026-11-21T03-18-57": "head",
    "A_single_isolated_game_sprite__2026-11-21T03-21-08": "arms",
    "A_single_isolated_game_weapon__2026-11-21T03-45-14": "bow",
}


def remove_bg(a):
    h, w = a.shape[:2]
    r, g, b = [a[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    # AI 生成的"透明"背景实为近白，flood fill 从边缘清
    bg = (mn >= 225) & (sat < 24)
    visited = np.zeros((h, w), bool)
    q = deque()
    step = 2
    for x in range(0, w, step):
        for y in (0, h - 1):
            if bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(0, h, step):
        for x in (0, w - 1):
            if bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((step, 0), (-step, 0), (0, step), (0, -step), (1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))
    a[:, :, 3] = np.where(visited, 0, 255).astype(np.uint8)
    return a


for prefix, name in PARTS.items():
    src = ROOT / (prefix + ".png")
    if not src.exists():
        # 用 glob 匹配
        matches = list(ROOT.glob(prefix + "*.png"))
        if not matches:
            print("跳过", prefix)
            continue
        src = matches[0]
    a = np.array(Image.open(src).convert("RGBA")).copy()
    a = remove_bg(a)
    img = Image.fromarray(a, "RGBA")

    # 特殊处理：头部去掉底部灰色展示脖颈及其残边
    if name == "head":
        arr = np.array(img)
        r, g, b = [arr[:, :, i].astype(int) for i in range(3)]
        mx = np.maximum(np.maximum(r, g), b)
        mn = np.minimum(np.minimum(r, g), b)
        sat = mx - mn
        h, w = arr.shape[:2]
        yy = np.arange(h)[:, None]
        xx = np.arange(w)[None, :]
        # 灰色(低饱和中亮度)且在下巴以下(y>0.72h) → 全部清除，不留残边
        gray = (sat < 34) & (mn > 60) & (mn < 210) & (yy > h * 0.72)
        arr[gray, 3] = 0
        img = Image.fromarray(arr, "RGBA")

    box = img.getchannel("A").getbbox()
    if box:
        img = img.crop(box)
    img.save(OUT / (name + ".png"))
    print(f"{name}: {img.size}")
