#!/usr/bin/env python3
"""切分施法动作序列帧：按波谷边界切 6 帧，抠白底但保留绿色法术光晕，去水印，统一画布。

与之前切帧脚本的区别：
- 不用等分/自动连通域，而是接受手工标定的边界（光晕扩散导致自动检测失败）
- 抠图只抠"近纯白"，保留高饱和的绿色光晕
- 裁掉底部水印条
- 统一画布时按角色包围盒底对齐 + 水平居中
"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image

SRC = Path("public/assets/units/hd/seq_cast/An_animation_reference_sheet_s_2026-11-21T10-30-02.png")
OUT = Path("public/assets/units/hd/seq_cast/frames")
OUT.mkdir(exist_ok=True)

# 手工标定的 6 格边界（来自列非白像素波谷分析），左右各内缩 5px 避免带入相邻格内容
_RAW = [(0, 336), (336, 688), (688, 1008), (1008, 1392), (1392, 1712), (1712, 2000)]
BOUNDS = [(x0 + (5 if i > 0 else 0), x1 - 5) for i, (x0, x1) in enumerate(_RAW)]
WATERMARK_CUT = 48  # 裁掉底部像素，去水印


def cut_white_keep_glow(rgb):
    """抠近纯白背景，保留高饱和彩色（法术光晕）。"""
    h, w = rgb.shape[:2]
    r, g, b = [rgb[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    # 背景：近白 + 低饱和。高饱和的绿色光晕 sat 很大，不会被选中
    bg = (mn >= 228) & (sat < 22)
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


def clear_enclosed_white(rgba, min_area=120):
    """清除"封闭白块"：不透明、近白、且整块连通的区域（flood fill 进不去的白底）。
    判定整块都是近白才清，避免误伤角色内部的高光。"""
    h, w = rgba.shape[:2]
    al = rgba[:, :, 3]
    r, g, b = [rgba[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    cand = (al > 0) & (mn >= 232) & (sat < 16)
    visited = np.zeros((h, w), bool)
    out = rgba.copy()
    for sy in range(h):
        for sx in range(w):
            if not cand[sy, sx] or visited[sy, sx]:
                continue
            q = deque([(sy, sx)])
            visited[sy, sx] = True
            cells = []
            all_white = True
            while q:
                y, x = q.popleft()
                cells.append((y, x))
                if not cand[y, x]:
                    all_white = False
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and cand[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
            # 整块近白且面积够大 → 是封闭白底，清掉
            if all_white and len(cells) >= min_area:
                for y, x in cells:
                    out[y, x, 3] = 0
    return out


im = Image.open(SRC).convert("RGB")
a = np.array(im)
H, W = a.shape[:2]

# 统一 y 裁切窗口：原图 6 个角色在同一条基线上，用同一窗口裁切可保证脚底天然对齐。
# 底边取"真实角色像素"（排除白底与浅灰阴影）的最底行，避免把脚下阴影算进来。
r_all, g_all, b_all = [a[:, :, i].astype(int) for i in range(3)]
mn_all = np.minimum(np.minimum(r_all, g_all), b_all)
mx_all = np.maximum(np.maximum(r_all, g_all), b_all)
sat_all = mx_all - mn_all
white_all = (mn_all >= 238) & (sat_all < 12)          # 白底
shadow_all = (mn_all >= 192) & (sat_all < 26)          # 浅灰阴影
real = ~white_all & ~shadow_all                        # 真实角色像素
rows = real.sum(axis=1)
ys = np.where(rows > 6)[0]
Y_TOP = max(0, int(ys.min()) - 4) if len(ys) else 0
Y_BOT = min(H - WATERMARK_CUT, int(ys.max()) + 6) if len(ys) else H - WATERMARK_CUT
print(f"统一裁切 y 范围: {Y_TOP} ~ {Y_BOT}（已排除脚下阴影）")


def clear_bottom_shadow(rgb):
    """清掉脚下浅灰阴影/白底残块。
    两步：①底部区域大范围清浅灰(mn>=174)；②连通域面积过滤，清掉孤立的
    小块残渣（靴子是连成大块的，不会被误清）。只作用于底部 y>0.72h 区域。"""
    h, w = rgb.shape[0], rgb.shape[1]
    out = rgb.copy()
    al = out[:, :, 3]
    r, g, b = [out[:, :, i].astype(int) for i in range(3)]
    mn = np.minimum(np.minimum(r, g), b)
    mx = np.maximum(np.maximum(r, g), b)
    sat = mx - mn
    yy = np.arange(h)[:, None]
    bottom = yy > h * 0.72
    # 第一步：明显的浅灰阴影
    shadow = bottom & (al > 0) & (mn >= 174) & (sat < 32)
    out[shadow, 3] = 0

    # 第二步：底部区域内，冷白/浅灰的孤立小连通块（面积<320）清掉
    cand = bottom & (out[:, :, 3] > 0) & (mn >= 158) & (sat < 36)
    visited = np.zeros((h, w), bool)
    for sy in range(int(h * 0.72), h):
        for sx in range(w):
            if not cand[sy, sx] or visited[sy, sx]:
                continue
            q = deque([(sy, sx)])
            visited[sy, sx] = True
            cells = []
            while q:
                y, x = q.popleft()
                cells.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and cand[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
            if len(cells) < 320:      # 小孤块 → 残渣
                for y, x in cells:
                    out[y, x, 3] = 0
    return out


frames = []
for i, (x0, x1) in enumerate(BOUNDS):
    sub = a[Y_TOP:Y_BOT, x0:x1].copy()
    bgmask = cut_white_keep_glow(sub)
    rgba = np.dstack([sub, np.where(bgmask, 0, 255).astype(np.uint8)])
    rgba = clear_enclosed_white(rgba)
    rgba = clear_bottom_shadow(rgba)
    img = Image.fromarray(rgba, "RGBA")
    # 注意：不逐帧 crop bbox —— 保持统一 y 裁切，确保脚底对齐
    frames.append(img)
    print(f"frame{i + 1}: {img.size}")

# 统一画布：所有帧等尺寸，直接并排（脚底已在同一水平线）
TW = max(f.width for f in frames)
TH = max(f.height for f in frames)
for i, f in enumerate(frames):
    canvas = Image.new("RGBA", (TW, TH), (0, 0, 0, 0))
    canvas.alpha_composite(f, ((TW - f.width) // 2, 0))
    canvas.save(OUT / f"cast_{i + 1}.png")
print(f"统一输出 {TW}x{TH}，共 {len(frames)} 帧")

# 品红验证第4帧（光晕帧）
chk = Image.open(OUT / "cast_4.png").convert("RGBA")
bg = Image.new("RGBA", chk.size, (255, 0, 255, 255))
Image.alpha_composite(bg, chk).convert("RGB").save("/tmp/cast4_mag.png")
print("品红验证图: /tmp/cast4_mag.png")
