#!/usr/bin/env python3
"""切分"侧身朝右施法"序列帧。

关键技巧（复用 docs/cast-animation.md）：
- 分格用头部区域(y<220)检测：法术光晕在下半身会填平格间白隙，头部干净
- 抠图只抠近纯白(sat<22)，保留绿色光晕
- 底部浅灰阴影(mn>=174)清理 + 孤立小连通块(<320)过滤
- 统一 y 裁切窗口保证脚底对齐（不逐帧 bbox）
"""
from pathlib import Path
from collections import deque
import numpy as np
from PIL import Image

SRC = Path("public/assets/units/hd/seq_cast_hit2/An_animation_reference_sheet_s_2026-11-21T10-50-19.png")
OUT = Path("public/assets/units/hd/seq_cast_hit2/frames")
OUT.mkdir(exist_ok=True)

im = Image.open(SRC).convert("RGB")
a = np.array(im)
H, W = a.shape[:2]

# ---- 用头部区域检测 6 个角色中心，取相邻中心中点作为分格边界 ----
top = a[:220]
white_t = (top[:, :, 0] > 240) & (top[:, :, 1] > 240) & (top[:, :, 2] > 240)
nzc = (~white_t).sum(axis=0)
segs = []
st = None
for x in range(W):
    if nzc[x] > 2 and st is None:
        st = x
    elif nzc[x] <= 2 and st is not None:
        segs.append((st, x - 1))
        st = None
if st is not None:
    segs.append((st, W - 1))
segs = [s for s in segs if s[1] - s[0] > 60]
assert len(segs) == 6, f"期望6格，检测到{len(segs)}格，终止"
centers = [(s[0] + s[1]) // 2 for s in segs]
print("6格中心:", centers)
# 相邻头部中心的中点为边界。本次素材无光效，手臂右伸是动作本身需保留。
BOUNDS = []
for i in range(6):
    left = 0 if i == 0 else (centers[i - 1] + centers[i]) // 2
    right = W if i == 5 else (centers[i] + centers[i + 1]) // 2
    BOUNDS.append((left, right))
print("分格边界:", BOUNDS)


def cut_white_keep_glow(rgb):
    h, w = rgb.shape[:2]
    r, g, b = [rgb[:, :, i].astype(int) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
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


def keep_main_body(rgba):
    """只保留与主体连通的最大区域，清掉切进来的邻格手臂碎块。
    第4帧伸出的手臂与身体相连，属于最大连通域，会被保留。"""
    h, w = rgba.shape[:2]
    al = rgba[:, :, 3]
    solid = al > 40
    visited = np.zeros((h, w), bool)
    largest = []
    for sy in range(h):
        for sx in range(w):
            if not solid[sy, sx] or visited[sy, sx]:
                continue
            q = deque([(sy, sx)])
            visited[sy, sx] = True
            cells = []
            while q:
                y, x = q.popleft()
                cells.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and solid[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
            if len(cells) > len(largest):
                largest = cells
    keep = np.zeros((h, w), bool)
    for y, x in largest:
        keep[y, x] = True
    out = rgba.copy()
    out[(al > 0) & (~keep), 3] = 0
    return out


def clear_bottom(rgb):
    h, w = rgb.shape[:2]
    out = rgb.copy()
    al = out[:, :, 3]
    r, g, b = [out[:, :, i].astype(int) for i in range(3)]
    mn = np.minimum(np.minimum(r, g), b)
    mx = np.maximum(np.maximum(r, g), b)
    sat = mx - mn
    yy = np.arange(h)[:, None]
    bottom = yy > h * 0.72
    out[bottom & (al > 0) & (mn >= 174) & (sat < 32), 3] = 0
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
            if len(cells) < 320:
                for y, x in cells:
                    out[y, x, 3] = 0
    return out


# ---- 统一 y 裁切窗口（排除白底+浅灰阴影，保证脚底对齐）----
r_all, g_all, b_all = [a[:, :, i].astype(int) for i in range(3)]
mn_all = np.minimum(np.minimum(r_all, g_all), b_all)
mx_all = np.maximum(np.maximum(r_all, g_all), b_all)
sat_all = mx_all - mn_all
real = ~((mn_all >= 238) & (sat_all < 12)) & ~((mn_all >= 192) & (sat_all < 26))
rows = real.sum(axis=1)
ys = np.where(rows > 6)[0]
Y_TOP = max(0, int(ys.min()) - 4)
Y_BOT = int(ys.max()) + 6
print(f"统一 y 裁切: {Y_TOP}~{Y_BOT}")

frames = []
for i, (x0, x1) in enumerate(BOUNDS):
    sub = a[Y_TOP:Y_BOT, x0:x1].copy()
    bgmask = cut_white_keep_glow(sub)
    rgba = np.dstack([sub, np.where(bgmask, 0, 255).astype(np.uint8)])
    rgba = keep_main_body(rgba)
    rgba = clear_bottom(rgba)
    img = Image.fromarray(rgba, "RGBA")
    # 水平方向：按 alpha 包围盒居中（角色本体在格内位置不一，避免播放左右跳）
    box = img.getchannel("A").getbbox()
    if box:
        # 只水平裁剪，垂直保持完整（保脚底对齐）
        img = img.crop((box[0], 0, box[2], img.height))
    frames.append(img)
    print(f"frame{i+1}: {img.size}")

# 统一画布：宽度取最大，水平居中；高度一致(都来自统一 y 窗口)直接放
TW = max(f.width for f in frames)
TH = frames[0].height
for i, f in enumerate(frames):
    canvas = Image.new("RGBA", (TW, TH), (0, 0, 0, 0))
    canvas.alpha_composite(f, ((TW - f.width) // 2, 0))
    canvas.save(OUT / f"cast_{i+1}.png")
print(f"统一输出 {TW}x{TH}")

# 品红底并排验证图
mag = Image.new("RGBA", (TW * 6 + 70, TH + 20), (240, 0, 240, 255))
x = 10
for f in frames:
    mag.alpha_composite(f, (x, 10))
    x += TW + 10
mag.convert("RGB").save("/tmp/casthit_frames.png")
print("并排验证图: /tmp/casthit_frames.png")
