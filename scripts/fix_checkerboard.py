#!/usr/bin/env python3
"""清除立绘中被弓/手臂围成的封闭区域内残留的假透明棋盘格。

AI 生成的"透明背景"图里，被角色肢体围成的封闭空隙被画成黑白棋盘格
（不透明像素）。普通 flood fill 从图片边缘进不去这些封闭区，故需单独处理：
在指定矩形窗口内，把所有低饱和的近白/近黑像素（棋盘格）直接置透明；
角色皮肤、衣物、木质弓都是高饱和彩色，不会被误伤。
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

# 每个文件需要清除的封闭棋盘格窗口 (x0, y0, x1, y1)，坐标基于 720 高的成品图
WINDOWS: dict[str, list[tuple[int, int, int, int]]] = {
    "linger.png": [(378, 60, 505, 545)],  # 灵儿常态立绘：弓与手臂围成的三角区（含右侧竖带）
}

# AI 生成的"透明背景"图里，被肢体围成的封闭区域残留近白棋盘格。
# 灵儿全部动作帧都做全局近白清除（该角色无纯白部件，安全）。
WHITE_ONLY_FILES = [
    "linger_charge.png",
    "linger_attack.png",
    "linger_seq_1.png",
    "linger_seq_2.png",
    "linger_seq_3.png",
    "linger_seq_4.png",
    "linger_seq_5.png",
]


def clear_white(img: Image.Image) -> Image.Image:
    """清除所有近白低饱和像素（棋盘格背景），保留角色彩色部件。仅适用于无纯白部件的角色。"""
    a = np.array(img.convert("RGBA")).copy()
    r, g, b = [a[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    al = a[:, :, 3]
    white = (sat < 22) & (mn >= 205) & (al > 0)
    al[white] = 0
    a[:, :, 3] = al
    return Image.fromarray(a, "RGBA")


def clear_windows(img: Image.Image, windows: list[tuple[int, int, int, int]]) -> tuple[Image.Image, int]:
    a = np.array(img.convert("RGBA")).copy()
    h, w = a.shape[:2]
    alpha = a[:, :, 3]
    r, g, b = [a[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    # 棋盘格：低饱和的近白格(>=185) 或 近黑格(<=80)
    grid = (sat < 36) & ((mn >= 185) | (mx <= 80))
    count = 0
    for x0, y0, x1, y1 in windows:
        x1, y1 = min(x1, w), min(y1, h)
        sub = alpha[y0:y1, x0:x1]
        region = grid[y0:y1, x0:x1] & (sub > 0)
        alpha[y0:y1, x0:x1] = np.where(region, 0, sub)
        count += int(region.sum())
    a[:, :, 3] = alpha
    return Image.fromarray(a, "RGBA"), count


def main() -> None:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public/assets/units")
    for name, windows in WINDOWS.items():
        path = root / name
        if not path.exists():
            print(f"跳过（不存在）: {path}")
            continue
        img = Image.open(path).convert("RGBA")
        fixed, n = clear_windows(img, windows)
        fixed.save(path)
        print(f"{name}: 清除 {n} 个棋盘格像素 -> {path}")

    for name in WHITE_ONLY_FILES:
        path = root / name
        if not path.exists():
            print(f"跳过（不存在）: {path}")
            continue
        img = Image.open(path).convert("RGBA")
        before = np.array(img)[:, :, 3]
        fixed = clear_white(img)
        after = np.array(fixed)[:, :, 3]
        n = int(np.sum((before > 0) & (after == 0)))
        fixed.save(path)
        print(f"{name}: 清除 {n} 个近白棋盘格像素 -> {path}")


if __name__ == "__main__":
    main()
