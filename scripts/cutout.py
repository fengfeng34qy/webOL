#!/usr/bin/env python3
"""立绘抠图管线：加强多项式背景拟合 → 色差阈值 → 形态学清理 → 水印角清除 →
最大连通域 → 底部投影/亮地板剔除（标量比一致性）→ 孔洞回填 → bbox 裁剪 → RGBA PNG

背景是低频渐变+暗角（影棚布光），用含径向/三次项的多项式拟合边框像素（剔除水印角与
离群点）。前景=像素与模型色差超阈值。投影/亮地板泄漏相对模型是「标量缩放」关系
（色相保持、比值离散度小），角色像素则色相偏离或极暗，据此剔除。

用法: python3 scripts/cutout.py <输入目录> <输出目录> [目标高度=512] [阈值=30]
"""
from __future__ import annotations

import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

BORDER = 10  # 边框采样带宽
BAND_START = 0.62  # 剔除带起始（bbox 高度比例）
SPREAD_MAX = 0.055  # 比值最大-最小 < 此值视为标量缩放（投影/地板）
K_MIN, K_MAX = 0.22, 1.32  # 标量范围（过暗=角色黑部件保留，过亮=高光保留）
BASE_STRIP = 0.06  # 底部贴地投影带比例（在此带内激进剔除平滑投影）
HOLE_MAX = 1500


def _features(X: np.ndarray, Y: np.ndarray) -> np.ndarray:
    r2 = X * X + Y * Y
    return np.stack([
        np.ones_like(X), X, Y,
        X * X, X * Y, Y * Y,
        X * X * X, X * X * Y, X * Y * Y, Y * Y * Y,
        X * X * Y * Y, r2, r2 * X, r2 * Y,
    ], axis=1)


def _fit_lstsq(fb: np.ndarray, bb: np.ndarray, rounds: int = 2) -> np.ndarray:
    """最小二乘拟合并迭代剔除离群行。"""
    coef, *_ = np.linalg.lstsq(fb, bb, rcond=None)
    for _ in range(rounds):
        resid = np.abs(fb @ coef - bb).max(axis=1)
        keep = resid <= max(6.0, np.percentile(resid, 85))
        if keep.all():
            break
        coef, *_ = np.linalg.lstsq(fb[keep], bb[keep], rcond=None)
    return coef


def fit_background_model(rgb: np.ndarray, thresh: float = 30.0) -> np.ndarray:
    """加强多项式背景模型：边框初始化拟合，再用全部非前景像素迭代重拟合，
    以准确捕捉暖色地板渐变/暗角（边框之外的局部色偏）。"""
    h, w, _ = rgb.shape
    ys, xs = np.mgrid[0:h, 0:w]
    X = (xs / (w - 1)) * 2 - 1
    Y = (ys / (h - 1)) * 2 - 1
    feats = _features(X.ravel(), Y.ravel())
    flat = rgb.reshape(-1, 3)

    border = np.zeros((h, w), dtype=bool)
    border[:BORDER, :] = True
    border[-BORDER:, :] = True
    border[:, :BORDER] = True
    border[:, -BORDER:] = True
    border[int(h * 0.82):, int(w * 0.72):] = False  # 水印角排除

    coef = _fit_lstsq(feats[border.ravel()], flat[border.ravel()])
    model = np.clip((feats @ coef).reshape(h, w, 3), 0, 255)

    for _ in range(2):
        diff = np.abs(rgb - model).max(axis=2)
        fg = diff > thresh
        fg = morph(fg, "open", 1)
        fg[int(h * 0.82):, int(w * 0.72):] = False  # 水印角排除
        # 前景膨胀一圈，避免抗锯齿边缘污染拟合
        fg = morph(fg, "dilate", 2)
        idx = np.flatnonzero(~fg.ravel())
        if idx.size < 500:
            break
        if idx.size > 60000:
            idx = idx[:: max(1, idx.size // 60000)]
        coef = _fit_lstsq(feats[idx], flat[idx])
        model = np.clip((feats @ coef).reshape(h, w, 3), 0, 255)
    return model


def local_std(gray: np.ndarray, win: int = 7) -> np.ndarray:
    """滑动窗口标准差（积分图加速）。"""
    pad = win // 2
    g = np.pad(gray, pad, mode="edge")
    ii = np.zeros((g.shape[0] + 1, g.shape[1] + 1))
    ii[1:, 1:] = np.cumsum(np.cumsum(g, axis=0), axis=1)
    ii2 = np.zeros_like(ii)
    ii2[1:, 1:] = np.cumsum(np.cumsum(g * g, axis=0), axis=1)
    h, w = gray.shape
    ys = np.arange(h)
    xs = np.arange(w)
    Y0, Y1 = ys[:, None], ys[:, None] + win
    X0, X1 = xs[None, :], xs[None, :] + win
    s = ii[Y1, X1] - ii[Y0, X1] - ii[Y1, X0] + ii[Y0, X0]
    s2 = ii2[Y1, X1] - ii2[Y0, X1] - ii2[Y1, X0] + ii2[Y0, X0]
    n = float(win * win)
    var = np.clip(s2 / n - (s / n) ** 2, 0, None)
    return np.sqrt(var)


def morph(m: np.ndarray, op: str, n: int = 1) -> np.ndarray:
    for _ in range(n):
        if op == "dilate":
            m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
        elif op == "erode":
            m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
        elif op == "open":
            m = morph(m, "erode", 1)
            m = morph(m, "dilate", 1)
        elif op == "close":
            m = morph(m, "dilate", 1)
            m = morph(m, "erode", 1)
    return m


def largest_component(fg: np.ndarray) -> np.ndarray:
    h, w = fg.shape
    seen = np.zeros_like(fg)
    best = np.zeros_like(fg)
    best_count = 0
    for y0 in range(h):
        for x0 in range(w):
            if not fg[y0, x0] or seen[y0, x0]:
                continue
            comp = np.zeros_like(fg)
            q = deque([(y0, x0)])
            comp[y0, x0] = True
            seen[y0, x0] = True
            count = 0
            while q:
                y, x = q.popleft()
                count += 1
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and fg[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        comp[ny, nx] = True
                        q.append((ny, nx))
            if count > best_count:
                best_count = count
                best = comp
    return best


def fill_small_holes(fg: np.ndarray, max_area: int) -> np.ndarray:
    h, w = fg.shape
    bg = ~fg
    seen = np.zeros_like(bg)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and bg[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    holes = bg & ~seen
    if not holes.any():
        return fg
    # 只回填小孔洞（脚部内部）；大块孔洞（腿间透底）保留
    for y0 in range(h):
        for x0 in range(w):
            if holes[y0, x0]:
                # 收集该孔洞
                comp = np.zeros_like(fg)
                qq = deque([(y0, x0)])
                comp[y0, x0] = True
                holes[y0, x0] = False
                area = 0
                while qq:
                    y, x = qq.popleft()
                    area += 1
                    for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                        if 0 <= ny < h and 0 <= nx < w and holes[ny, nx]:
                            holes[ny, nx] = False
                            comp[ny, nx] = True
                            qq.append((ny, nx))
                if area <= max_area:
                    fg = fg | comp
    return fg


def kill_floor_artifacts(rgb: np.ndarray, model: np.ndarray, fg: np.ndarray,
                         y_start: int) -> np.ndarray:
    """底部区域剔除投影/亮地板：像素≈模型×标量（色相保持）→ 视为地板而非角色。"""
    ratios = rgb / np.clip(model, 1.0, None)
    k = ratios.mean(axis=2)
    spread = ratios.max(axis=2) - ratios.min(axis=2)
    kill = fg.copy()
    kill[:y_start, :] = False
    kill &= spread < SPREAD_MAX
    kill &= (k > K_MIN) & (k < K_MAX)
    return fg & ~kill


def kill_floor_by_row(
    rgb: np.ndarray,
    fg: np.ndarray,
    y_start: int,
) -> np.ndarray:
    """同一行内用左右已知地板像素做水平插值估计真实地板色，再按标量比剔除
    投影/地板泄漏。可处理多项式模型外推色偏的暖色地板渐变。"""
    h, w, _ = rgb.shape
    kill = np.zeros_like(fg)
    xs = np.arange(w)
    for y in range(max(0, y_start), h):
        row_fg = fg[y]
        if not row_fg.any():
            continue
        anchors = np.flatnonzero(~row_fg)
        if anchors.size < 8:
            continue
        floor = np.empty((w, 3), dtype=np.float64)
        for c in range(3):
            floor[:, c] = np.interp(xs, anchors, rgb[y, anchors, c])
        ratios = rgb[y] / np.clip(floor, 1.0, None)
        k = ratios.mean(axis=1)
        spread = ratios.max(axis=1) - ratios.min(axis=1)
        kill[y] = row_fg & (spread < 0.06) & (k > K_MIN) & (k < K_MAX)
    return kill


def kill_floor_by_block(
    rgb: np.ndarray,
    fg: np.ndarray,
    y_start: int,
    block: int = 32,
) -> np.ndarray:
    """分块局部地板估计：每块只用附近（±半块）的已知地板像素做水平插值，
    避免长跨度插值把左右色偏混在一起。投影/地板泄漏表现为标量缩放。"""
    h, w, _ = rgb.shape
    kill = np.zeros_like(fg)
    half = block // 2
    for y in range(max(0, y_start), h):
        row_fg = fg[y]
        anchors = np.flatnonzero(~row_fg)
        if anchors.size < 4:
            continue
        for b0 in range(0, w, block):
            b1 = min(w, b0 + block)
            lo = int(np.searchsorted(anchors, max(0, b0 - half)))
            hi = int(np.searchsorted(anchors, min(w, b1 + half)))
            a = anchors[lo:hi]
            if a.size < 4:
                continue
            xs = np.arange(b0, b1)
            ratios = np.empty((b1 - b0, 3))
            for c in range(3):
                floor = np.interp(xs, a, rgb[y, a, c])
                ratios[:, c] = rgb[y, b0:b1, c] / np.clip(floor, 1.0, None)
            k = ratios.mean(axis=1)
            spread = ratios.max(axis=1) - ratios.min(axis=1)
            kill[y, b0:b1] = row_fg[b0:b1] & (spread < 0.06) & (k > K_MIN) & (k < K_MAX)
    return kill


def trim_short_bottom_runs(fg: np.ndarray, band_ratio: float = 0.20,
                           max_run_ratio: float = 0.12,
                           center_guard: float = 0.30) -> np.ndarray:
    """删除底部区域里「孤立且矮小」的连通片段（贴地投影外延）。
    与本体连通的脚/兵器/袍角不会被误删。"""
    h, w = fg.shape
    ys, _ = np.nonzero(fg)
    if ys.size == 0:
        return fg
    y0, y1 = int(ys.min()), int(ys.max())
    H = max(1, y1 - y0)
    band_top = y1 - int(H * band_ratio)
    max_run = max(6, int(H * max_run_ratio))
    cx = float(np.nonzero(fg)[1].mean())
    guard_lo, guard_hi = cx - w * center_guard, cx + w * center_guard
    out = fg.copy()
    for x in range(w):
        if guard_lo <= x <= guard_hi:
            continue
        col = fg[:, x]
        y = h - 1
        while y >= band_top:
            if not col[y]:
                y -= 1
                continue
            top = y
            while top - 1 >= 0 and col[top - 1]:
                top -= 1
            if top >= band_top and (y - top + 1) <= max_run:
                out[top:y + 1, x] = False
            y = top - 1
    return out


def process(src: Path, dst: Path, target_h: int, thresh: float) -> str:
    im = Image.open(src).convert("RGB")
    scale = target_h / im.height
    im = im.resize((max(1, round(im.width * scale)), target_h), Image.LANCZOS)
    rgb = np.asarray(im).astype(np.float64)

    model = fit_background_model(rgb, thresh)
    diff = np.abs(rgb - model).max(axis=2)

    fg = diff > thresh
    fg = morph(fg, "open", 1)
    fg = morph(fg, "close", 1)

    # 水印角（右下）强制清除
    h, w = fg.shape
    fg[int(h * 0.84):, int(w * 0.76):] = False

    if not fg.any():
        return "EMPTY"
    fg = largest_component(fg)
    if not fg.any():
        return "NOCOMP"

    ys, xs = np.nonzero(fg)
    y0, y1 = int(ys.min()), int(ys.max())
    y_start = y0 + int((y1 - y0) * BAND_START)

    fg = kill_floor_artifacts(rgb, model, fg, y_start)
    fg = morph(fg, "open", 1)
    fg = largest_component(fg)
    if not fg.any():
        return "NOSURV"

    # 贴底细窄投影带：仅对最底部 6% 里「平滑 + 标量匹配」的像素做激进剔除
    ys, xs = np.nonzero(fg)
    y0, y1 = int(ys.min()), int(ys.max())
    y_base = y1 - int((y1 - y0) * BASE_STRIP)
    ratios = rgb / np.clip(model, 1.0, None)
    k = ratios.mean(axis=2)
    spread = ratios.max(axis=2) - ratios.min(axis=2)
    std = local_std(rgb.mean(axis=2))
    kill = fg.copy()
    kill[:y_base, :] = False
    kill &= (spread < 0.08) & (std < 5.0) & (k > K_MIN) & (k < K_MAX)
    fg = fg & ~kill

    # 同行地板插值剔除：底部 30% 内（全局 + 分块局部两种估计取并集）
    y_row = y1 - int((y1 - y0) * 0.30)
    fg = fg & ~kill_floor_by_row(rgb, fg, y_row)
    fg = fg & ~kill_floor_by_block(rgb, fg, y_row)

    # 底部孤立的矮小连通片段（贴地投影外延）直接删除
    fg = trim_short_bottom_runs(fg)

    fg = largest_component(fg)
    if not fg.any():
        return "NOSURV2"

    # 最大连通域之后再清一次（单次：避免 bbox 逐轮收缩把脚也吃掉）
    fg = trim_short_bottom_runs(fg)
    fg = largest_component(fg)
    fg = fill_small_holes(fg, HOLE_MAX)

    # 软边：外扩 2px 按色差羽化
    expanded = morph(fg, "dilate", 2)
    alpha = np.where(expanded, np.clip((diff - thresh) / 14.0, 0, 1), 0.0)
    alpha = np.maximum(alpha, fg.astype(np.float64))
    alpha8 = (alpha * 255).astype(np.uint8)

    rgba = np.dstack([np.asarray(im), alpha8])
    out = Image.fromarray(rgba, "RGBA")
    box = out.getbbox()
    if not box:
        return "NOBBOX"
    out = out.crop(box)
    out.save(dst)
    cov = 100.0 * fg.sum() / fg.size
    return f"ok {out.width}x{out.height} fgcov={cov:.1f}%"


def main() -> None:
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    src_dir = Path(sys.argv[1])
    dst_dir = Path(sys.argv[2])
    target_h = int(sys.argv[3]) if len(sys.argv) > 3 else 512
    thresh = float(sys.argv[4]) if len(sys.argv) > 4 else 30.0
    dst_dir.mkdir(parents=True, exist_ok=True)
    for p in sorted(src_dir.glob("*")):
        if p.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        dst = dst_dir / (p.stem + ".png")
        try:
            msg = process(p, dst, target_h, thresh)
        except Exception as e:  # noqa: BLE001
            msg = f"ERR {e}"
        print(f"{p.name:20s} -> {msg}")


if __name__ == "__main__":
    main()
