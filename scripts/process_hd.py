#!/usr/bin/env python3
"""处理 AI 生成的高清立绘：去除棋盘格背景 → 真透明 RGBA → 裁 bbox → 统一高度。

棋盘格是画上去的浅灰格（非真透明），从四角 flood fill 把连通到边缘的浅灰、
低饱和像素置透明；角色内部的白/浅色因不与边缘连通而被保留。
"""
from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def is_bg(rgb: np.ndarray) -> bool:
    r, g, b = int(rgb[0]), int(rgb[1]), int(rgb[2])
    mx, mn = max(r, g, b), min(r, g, b)
    sat = mx - mn
    # 棋盘格两种灰约 (204,204,204)/(238,238,238)，低饱和、偏亮
    return mn >= 178 and sat <= 22


def process(src: Path, dst: Path, target_h: int = 720, dewhite: bool = False) -> None:
    img = Image.open(src).convert("RGB")
    w, h = img.size
    a = np.array(img)
    bg = np.zeros((h, w), dtype=bool)

    # 种子：四条边上的背景像素
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not bg[y, x] and is_bg(a[y, x]):
                bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not bg[y, x] and is_bg(a[y, x]):
                bg[y, x] = True
                q.append((y, x))

    # flood fill（4 邻域），带步长加速
    step = 2
    while q:
        y, x = q.popleft()
        for dy, dx in ((step, 0), (-step, 0), (0, step), (0, -step)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg(a[ny, nx]):
                bg[ny, nx] = True
                q.append((ny, nx))
        # 补 1px 缝隙邻域
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and is_bg(a[ny, nx]):
                bg[ny, nx] = True
                q.append((ny, nx))

    alpha_arr = np.where(bg, 0, 255).astype(np.int16)
    if dewhite:
        # 去白边（仅白底动作帧）：保留区里接近纯白的像素（背景抗锯齿残留）也透明化，
        # 并将边缘浅白像素按亮度衰减 alpha，避免在深色背景上出现白描边。
        keep = ~bg
        r, g, b = a[:, :, 0].astype(np.int16), a[:, :, 1].astype(np.int16), a[:, :, 2].astype(np.int16)
        mn = np.minimum(np.minimum(r, g), b)
        mx = np.maximum(np.maximum(r, g), b)
        sat = mx - mn
        near_white = keep & (mn >= 242) & (sat <= 12)
        alpha_arr[near_white] = 0
        # 边缘浅灰白（225~242）降 alpha 到半透明，柔化白边
        soft_white = keep & (mn >= 222) & (mn < 242) & (sat <= 18)
        alpha_arr[soft_white] = (alpha_arr[soft_white] * 0.45).astype(np.int16)

    rgba = np.dstack([a, alpha_arr.astype(np.uint8)])
    out = Image.fromarray(rgba, "RGBA")

    # 裁到非透明 bbox
    alpha = out.getchannel("A")
    bbox = alpha.getbbox()
    if bbox:
        out = out.crop(bbox)

    # 统一高度（保持宽高比）
    ow, oh = out.size
    if oh != target_h:
        nw = round(ow * target_h / oh)
        out = out.resize((nw, target_h), Image.LANCZOS)

    out.save(dst)
    print(f"{src.name} -> {dst.name}  {w}x{h} -> {out.size}")


if __name__ == "__main__":
    pairs = [
        ("将输入的Q版仙侠3D角色立绘重制为超高清透明背景游戏角色立绘_2026-11-20T05-44-27.png", "linger.png"),
    ]
    hd = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public/assets/units/hd")
    outdir = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("public/assets/units/hd/ready")
    outdir.mkdir(parents=True, exist_ok=True)
    for s, d in pairs:
        process(hd / s, outdir / d)
