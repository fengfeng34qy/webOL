#!/usr/bin/env python3
"""高质量立绘提取：用已抠干净的成品 alpha 作蒙版，套用到 AI 高清原图上。

背景：
- AI 生成的高清原图（1024x1536）画质细腻，但背景是"假透明"棋盘格，
  直接按颜色抠图会把角色发丝/皮肤高光等浅色细节一起吃掉。
- 现有成品（720 高）已手工修干净（形状 alpha 正确），但分辨率偏低。

本脚本取两者之长：把干净成品的 alpha 放大后作为蒙版，套到高清原图上，
得到「高清细节 + 正确透明形状」的立绘，再缩到目标高度。
只适用于与成品同源的 AI 原图（位置对齐）。
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public/assets/units")
HD = ROOT / "hd"
TARGET_H = 1024

# (原图文件名, 成品文件名) —— 成品作为 alpha 蒙版来源，需与原图同源
PAIRS = [
    ("将输入的Q版仙侠3D角色立绘重制为超高清透明背景游戏角色立绘_2026-11-20T05-44-27.png", "linger.png"),
]

from collections import deque


def find_bbox(src: Image.Image) -> tuple[int, int, int, int]:
    """用边缘 flood fill 去掉棋盘格背景后取角色 bbox（仅定位，不用于最终抠图）。"""
    a = np.array(src.convert("RGBA"))
    h, w = a.shape[:2]
    r, g, b = [a[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    grid = (sat < 34) & ((mn >= 195) | (mx <= 80))
    visited = np.zeros((h, w), bool)
    q: deque[tuple[int, int]] = deque()
    step = 3
    for x in range(0, w, step):
        for y in (0, h - 1):
            if grid[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(0, h, step):
        for x in (0, w - 1):
            if grid[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((step, 0), (-step, 0), (0, step), (0, -step), (1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and grid[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))
    # 非背景区域即角色
    keep = ~visited
    ys, xs = np.where(keep)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def transfer(src_path: Path, clean_path: Path, out_path: Path) -> None:
    original = Image.open(src_path).convert("RGB")
    bbox = find_bbox(original)
    src = original.crop(bbox)
    clean = Image.open(clean_path).convert("RGBA")

    # 干净成品放大到高清原图尺寸，取其 alpha 形状作蒙版
    mask = clean.resize(src.size, Image.LANCZOS).getchannel("A")
    a = np.array(mask).astype(np.int16)
    # 收紧蒙版边缘，避免放大插值产生的半透明白边；同时清掉内部近白残留
    a = np.where(a < 90, 0, np.where(a > 210, 255, a))
    src.putalpha(Image.fromarray(a.astype(np.uint8), "L"))

    arr = np.array(src).copy()
    # 灵儿无纯白部件，可全局清近白棋盘格
    # 蒙版已由其干净成品提供，无需再清，否则会误伤衣服。
    if clean_path.name == "linger.png":
        r, g, b = [arr[:, :, i].astype(int) for i in range(3)]
        mx = np.maximum(np.maximum(r, g), b)
        mn = np.minimum(np.minimum(r, g), b)
        sat = mx - mn
        al = arr[:, :, 3]
        white = (sat < 24) & (mn >= 200) & (al > 0)
        al[white] = 0
        arr[:, :, 3] = al
        src = Image.fromarray(arr, "RGBA")

    # bbox 裁到实际内容 + 统一目标高度
    box = src.getchannel("A").getbbox()
    if box:
        src = src.crop(box)
    w = round(src.width * TARGET_H / src.height)
    src.resize((w, TARGET_H), Image.LANCZOS).save(out_path)
    print(f"{clean_path.name}: {clean.size} -> {out_path.name} ({w}x{TARGET_H}), bbox={bbox}")


if __name__ == "__main__":
    for src_name, clean_name in PAIRS:
        s, c = HD / src_name, ROOT / clean_name
        if not s.exists() or not c.exists():
            print(f"跳过（缺文件）: {s} / {c}")
            continue
        transfer(s, c, ROOT / clean_name)
