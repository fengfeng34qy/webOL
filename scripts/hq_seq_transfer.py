#!/usr/bin/env python3
"""修复灵儿动作帧：清除棋盘格 + 白毛边，放大到 1024 高。

经验证的正确方案（其它颜色/flood 方案都会误伤灵儿的浅色皮肤或深色头发）：
1. 以当前 720 成品为基础（其角色轮廓正确）。
2. alpha 中值滤波(9)：棋盘格是高频 0/255 交替噪声，中值滤波能消除，
   而角色是连续色块不受影响。二值化后棋盘格基本消失。
3. 连通域清除残留孤立小块：弓内剩下的零星白点面积很小，按面积阈值清除。
4. RGB 预乘 alpha 后再缩放，避免透明区白格 RGB 插值回边缘形成白毛边；
   缩放后反预乘还原颜色，极低 alpha 归零去掉羽化白边。

输入：public/assets/units/linger_seq_1..5.png、linger_charge.png、linger_attack.png
输出：覆盖同名文件，1024 高
"""
from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public/assets/units")
TARGET_H = 1024
FILES = [
    "linger_seq_1.png", "linger_seq_2.png", "linger_seq_3.png",
    "linger_seq_4.png", "linger_seq_5.png",
    "linger_charge.png", "linger_attack.png",
]


def clean_mask(alpha: Image.Image) -> Image.Image:
    """中值滤波去棋盘格 + 连通域清孤立小块"""
    a = np.array(alpha.filter(ImageFilter.MedianFilter(9))).astype(np.int16)
    a = np.where(a < 110, 0, np.where(a > 190, 255, a)).astype(np.uint8)
    h, w = a.shape
    # 连通域：清除面积 < 150px 的孤立不透明块（棋盘格残渣），保留角色
    solid = a > 128
    visited = np.zeros((h, w), bool)
    ys, xs = np.where(solid)
    for sy, sx in zip(ys, xs):
        if visited[sy, sx]:
            continue
        q: deque[tuple[int, int]] = deque([(sy, sx)])
        visited[sy, sx] = True
        comp: list[tuple[int, int]] = []
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and solid[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
        if len(comp) < 150:
            for y, x in comp:
                a[y, x] = 0
    return Image.fromarray(a, "L")


def process(im: Image.Image) -> Image.Image:
    # 1) 修蒙版
    alpha = clean_mask(im.getchannel("A"))
    # 2) 预乘 alpha（透明区 RGB 归零，避免缩放渗白）
    arr = np.array(im).astype(np.float32)
    al = np.array(alpha).astype(np.float32)
    premul = (arr[:, :, :3] * (al[:, :, None] / 255.0)).astype(np.uint8)
    out = np.dstack([premul, al.astype(np.uint8)])
    img = Image.fromarray(out, "RGBA")
    # 3) 裁 bbox + 缩放
    box = img.getchannel("A").getbbox()
    if box:
        img = img.crop(box)
    nw = round(img.width * TARGET_H / img.height)
    img = img.resize((nw, TARGET_H), Image.LANCZOS)
    # 4) 反预乘 + 去羽化白边
    a2 = np.array(img).astype(np.float32)
    al2 = a2[:, :, 3]
    for c in range(3):
        a2[:, :, c] = np.clip(a2[:, :, c] * 255.0 / np.maximum(al2, 1), 0, 255)
    a2[:, :, 3] = np.where(al2 < 10, 0, al2).astype(np.uint8)
    return Image.fromarray(a2.astype(np.uint8), "RGBA")


def main() -> None:
    for name in FILES:
        path = ROOT / name
        if not path.exists():
            print(f"跳过: {path}")
            continue
        out = process(Image.open(path).convert("RGBA"))
        out.save(path)
        print(f"{name} -> {out.size}")


if __name__ == "__main__":
    main()
