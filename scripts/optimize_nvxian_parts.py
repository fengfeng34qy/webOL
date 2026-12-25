#!/usr/bin/env python3
"""女仙 12 张部件图定向修补（用户逐项确认后执行）。

保持 1254x1881 画布对齐、12 个文件名与张数不变，不回原图重拆。
处理项（均为用户确认的裁决）：
  1. ribbon.png：左右两段在顶部断口处沿原走向接成一条连续带；
  2. leg_front.png：膝盖以上缺失，沿腿轴补到大腿；鞋子边缘抠图瑕疵净化；腿断面收口；
  3. arm_l/arm_r.png：肩头平断面圆润收口；arm_r 手指缝隙抠图白底净化；
  4. 所有部件：贴边白底残留净化（alpha 边缘的白底硬刺）。

可见像素原位原色保留，补全区用邻近色扩散，不模糊、不产生新锯齿。

输出：原位覆盖 parts/*.png；报告 base/parts_optimize_report.json
用法：/usr/local/bin/python3 scripts/optimize_nvxian_parts.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
UNIT = ROOT / "public/assets/units/nvxian"
PARTS = UNIT / "parts"
REPORT = UNIT / "base/parts_optimize_report.json"

NAMES = ["arm_l", "arm_r", "crown", "hair", "head", "leg_front",
         "ribbon", "skirt", "sleeve_l", "sleeve_r", "sword", "torso"]
SS = 3  # 形状超采样，保证新增边缘干净无锯齿


def smooth_path(pts, steps=8):
    p = np.asarray(pts, float)
    out = []
    for i in range(len(p) - 1):
        p0, p1, p2, p3 = p[max(0, i-1)], p[i], p[i+1], p[min(len(p)-1, i+2)]
        for s in range(steps):
            t = s / steps
            out.append(0.5 * (2*p1 + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t*t
                              + (-p0+3*p1-3*p2+p3)*t*t*t))
    out.append(p[-1])
    return np.asarray(out)


def band_mask(pts, size, halfwidths=None, ss=SS):
    """中心线 [(x,y,hw)] -> 超采样带状 mask。"""
    c = smooth_path([(x, y) for x, y, _ in pts], 8)
    hw = halfwidths or [p[2] for p in pts]
    w = np.interp(np.linspace(0, len(pts)-1, len(c)), np.arange(len(pts)), hw)
    tan = np.gradient(c, axis=0)
    n = np.stack([-tan[:, 1], tan[:, 0]], 1)
    n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-6)
    poly = np.concatenate([c + n*w[:, None], (c - n*w[:, None])[::-1]])
    W, H = size
    m = Image.new("L", (W*ss, H*ss), 0)
    ImageDraw.Draw(m).polygon([(x*ss, y*ss) for x, y in poly], fill=255)
    return np.asarray(m.resize((W, H), Image.LANCZOS), np.float32) / 255.0


def nearest_seed(src_rgb: np.ndarray, src_a: np.ndarray, mask: np.ndarray,
                 iterations: int = 80) -> tuple[np.ndarray, np.ndarray]:
    """以 mask 外最近的可见像素为种子，向内扩散出贴合局部材质的颜色与 alpha。"""
    seed_free = src_a == 0
    _, ind = ndimage.distance_transform_edt(seed_free, return_indices=True)
    rgb = src_rgb[ind[0], ind[1]].astype(np.float32)
    av = np.maximum(src_a[ind[0], ind[1]], 220).astype(np.float32)
    inner = ndimage.binary_erosion(mask, iterations=1) & mask
    kernel = np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]], np.float32) / 4
    for c in range(3):
        ch = np.where(mask, rgb[:, :, c], src_rgb[:, :, c].astype(np.float32))
        for _ in range(iterations):
            ch = np.where(inner, ndimage.convolve(ch, kernel, mode="nearest"), ch)
        rgb[:, :, c] = ch
    aa = np.where(mask, av, src_a.astype(np.float32))
    for _ in range(iterations):
        aa = np.where(inner, ndimage.convolve(aa, kernel, mode="nearest"), aa)
    return np.clip(rgb, 0, 255), np.clip(aa, 0, 255)


def inpaint_region(arr: np.ndarray, add: np.ndarray) -> np.ndarray:
    """把 add 区域补全，其他像素严格不动。"""
    if not add.any():
        return arr
    out = arr.astype(np.float32).copy()
    rgb, aa = nearest_seed(arr[:, :, :3], arr[:, :, 3], add)
    out[:, :, :3] = np.where(add[:, :, None], rgb, out[:, :, :3])
    out[:, :, 3] = np.where(add, aa, out[:, :, 3])
    return np.clip(out, 0, 255).astype(np.uint8)


def clean_white_edges(arr: np.ndarray, aggressive: bool = False) -> tuple[np.ndarray, int]:
    """净化贴着 alpha 边缘的白底残留（抠图硬刺）。

    只处理 alpha 较低、颜色接近白/浅灰、且位于轮廓外沿的像素：
      * 边缘白刺 -> 透明；
      * 局部实心区边缘的浅色毛刺 -> 转邻近实体色。
    """
    rgb = arr[:, :, :3].astype(np.float32)
    a = arr[:, :, 3].astype(np.float32)
    mn = rgb.min(2)
    mx = rgb.max(2)
    # 抠图白底残留的特征：RGB 近纯白 + alpha 明显低于实心。
    # 白纱虽然也白，但其边缘 alpha 是连续渐变且 RGB 带灰(rgb<250)，不会被误伤。
    hard_white = (mn > 236) & ((mx - mn) < 14)
    # 周围 2px 内若存在近纯白的实心像素，说明这是白纱本体，不能清
    near_white_solid = ndimage.binary_dilation(hard_white & (a >= 235), iterations=2)
    target = hard_white & (a < 225) & (a > 0) & ~near_white_solid
    if not aggressive:
        target &= a < 160
    if not target.any():
        return arr, 0
    out = arr.copy()
    out[:, :, 3][target] = 0
    out[:, :, :3][target] = 0
    return out, int(target.sum())


def fill_with_color(arr: np.ndarray, add: np.ndarray, tone: tuple[int, int, int],
                    alpha: int = 245, texture: float = 3.0) -> np.ndarray:
    """用指定材质色填充整块新增区域，边缘羽化，带极轻纹理。

    用于腿延伸、飘带接头这类"整块新增"区域——自动取种子色会取到黑/高光，
    必须显式给出该部件的实测材质色。
    """
    if not add.any():
        return arr
    out = arr.astype(np.float32).copy()
    H, W = arr.shape[:2]
    # 距已有可见像素的距离：越近越贴近原 alpha，越远越实心
    d = ndimage.distance_transform_edt(~add)
    t = np.clip(d / 22.0, 0, 1)
    yy, xx = np.mgrid[0:H, 0:W]
    tex = (np.sin(xx * 0.043 + yy * 0.021) * np.cos(yy * 0.037 - xx * 0.015) * texture
           + np.sin(yy * 0.11 + xx * 0.031) * texture * 0.4)
    for c in range(3):
        col = np.full((H, W), tone[c], np.float32) + tex
        out[:, :, c] = np.where(add, col, out[:, :, c])
    soft_alpha = np.clip(alpha * (1.0 - 0.12 * t), 0, 255)
    out[:, :, 3] = np.where(add, soft_alpha, out[:, :, 3])
    return np.clip(out, 0, 255).astype(np.uint8)


def round_cap(arr: np.ndarray, tip: tuple[float, float], direction: tuple[float, float],
              radius: float, extent: float = 46) -> np.ndarray:
    """把平断面用圆盘+短延伸收成圆润端部。direction 指向部件内部。"""
    W, H = arr.shape[1], arr.shape[0]
    a = arr[:, :, 3] > 0
    x, y = tip
    dx, dy = direction
    L = math.hypot(dx, dy)
    dx, dy = dx / L, dy / L
    # 以 tip 为中心、沿反方向延伸一段的胶囊
    pts = [(x + dx*extent, y + dy*extent, radius*0.86),
           (x, y, radius),
           (x - dx*extent*0.55, y - dy*extent*0.55, radius*0.72)]
    add = band_mask(pts, (W, H)) > 0.5
    add &= ~a
    # 只保留紧贴主体的部分，避免凭空长出一截
    touch = ndimage.binary_dilation(a, iterations=6)
    add &= touch
    return inpaint_region(arr, add)


def connect_ribbon(arr: np.ndarray) -> np.ndarray:
    """把飘带左右两段在顶部断口接成一条连续带（断口原被头部遮住）。"""
    H, W = arr.shape[:2]
    a = arr[:, :, 3] > 0
    # 实测端头：左段 (545,431) 向右到 ~(650,442)；右段从 ~(695,440) 起
    pts = [(600, 436, 30), (650, 440, 31), (700, 442, 32), (745, 446, 31)]
    add = band_mask(pts, (W, H)) > 0.5
    add &= ~a
    # 两端各留重叠保证接缝连续
    return inpaint_region(arr, add)


def extend_leg(arr: np.ndarray) -> np.ndarray:
    """膝盖以上缺失：沿原腿轴向上补到大腿根部。"""
    H, W = arr.shape[:2]
    a = arr[:, :, 3] > 0
    # 原腿主体从 (约 610,720) 断面向下到 (约 645,1690)，轴略向右倾
    pts = [(566, 760, 40), (572, 700, 44), (580, 630, 48), (588, 560, 52), (596, 500, 56)]
    shape = band_mask(pts, (W, H)) > 0.5
    add = shape & ~a
    return inpaint_region(arr, add)


def main():
    report = {}
    for name in NAMES:
        path = PARTS / f"{name}.png"
        arr = np.array(Image.open(path).convert("RGBA"))
        before = arr.copy()
        steps = []

        # 1) 白底残留净化（所有部件，arm_r/leg_front 更彻底）
        aggressive = name in ("arm_r", "leg_front", "arm_l")
        arr, nclean = clean_white_edges(arr, aggressive)
        if nclean:
            steps.append(f"白底残留净化 {nclean}px")

        # 2.1) 飘带接成一条（用实测白纱色，避免取到高光形成色块）
        if name == "ribbon":
            a = arr[:, :, 3] > 0
            add = band_mask([(600, 436, 30), (650, 440, 31), (700, 442, 32), (745, 446, 31)],
                            (arr.shape[1], arr.shape[0])) > 0.5
            add &= ~a
            n = int(add.sum())
            arr = fill_with_color(arr, add, (189, 189, 190), alpha=205, texture=2.5)
            steps.append(f"飘带断口接续 {n}px")

        # 2.2) 腿补到大腿（用实测肤色）
        if name == "leg_front":
            H, W = arr.shape[:2]
            a = arr[:, :, 3] > 0
            # 真实断面在 y≈790（上方 720~780 是抠图脏边，已净化）；
            # 腿轴向上略左倾，从 (588,800) 延伸到 (556,470)
            shape = band_mask([(588, 806, 46), (582, 760, 46), (575, 700, 47),
                               (568, 630, 48), (560, 550, 49), (552, 470, 50)], (W, H)) > 0.5
            add = shape & ~a
            n = int(add.sum())
            arr = fill_with_color(arr, add, (208, 187, 176), alpha=245, texture=2.0)
            steps.append(f"腿部向上延伸 {n}px")

        # 2.3) 手臂肩头圆润收口
        if name == "arm_l":
            arr = round_cap(arr, (289, 300), (0.55, 0.84), 46, 44)
            steps.append("肩头收口")
        if name == "arm_r":
            arr = round_cap(arr, (942, 234), (-0.38, 0.92), 46, 44)
            steps.append("肩头收口")

        changed = not np.array_equal(before, arr)
        if changed:
            Image.fromarray(arr, "RGBA").save(path)
        report[name] = {"changed": changed, "steps": steps}
        print(f"{name:12s} {' | '.join(steps) if steps else 'no change'}")

    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[done] {REPORT}")


if __name__ == "__main__":
    main()
