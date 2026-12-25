#!/usr/bin/env python3
"""从灵儿单体立绘拆出可动画部件。

方案：每个部件都从原图完整复制像素，只用硬边 mask 决定显示区域。
关键：mask 之间无缝互补（每个不透明像素恰好归属一个部件），
不做羽化、不改颜色 —— 因此按原位叠回可 100% 还原原图，无洞无暗块。
关节处因硬切可能在旋转时露细缝，Q版小幅度动作下可接受。
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path("public/assets/units/linger.png")
OUT = Path("public/assets/units/hd/parts")
OUT.mkdir(parents=True, exist_ok=True)

im = Image.open(SRC).convert("RGBA")
base = np.array(im)
H, W = base.shape[:2]
alpha0 = base[:, :, 3]
yy, xx = np.mgrid[0:H, 0:W]

# 硬分区：每个像素唯一归属
owner = np.full((H, W), -1, dtype=np.int8)
owner[(xx > 640) & (yy < 690)] = 1                                    # 弓
owner[(xx >= 100) & (xx < 385) & (yy >= 375) & (yy < 575) & (owner < 0)] = 2  # 拉弦臂
owner[(xx >= 440) & (xx < 700) & (yy >= 375) & (yy < 575) & (owner < 0)] = 3  # 持弓臂
owner[(yy < 330) & (xx >= 180) & (xx < 540) & (owner < 0)] = 4         # 头
owner[(alpha0 > 0) & (owner < 0)] = 5                                  # 身体

NAMES = {1: "bow.png", 2: "arm_draw.png", 3: "arm_bow.png", 4: "head.png", 5: "body.png"}
POSITIONS: dict[str, list[int]] = {}

for oid, name in NAMES.items():
    m = owner == oid
    ys, xs = np.where(m & (alpha0 > 0))
    if len(ys) == 0:
        continue
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    sub = base[y0:y1, x0:x1].copy()
    sm = m[y0:y1, x0:x1]
    sub[:, :, 3] = np.where(sm, sub[:, :, 3], 0).astype(np.uint8)  # 硬边，不改颜色
    img = Image.fromarray(sub, "RGBA")
    POSITIONS[name] = [x0, y0]
    img.save(OUT / name)
    print(f"{name}: {img.size} @ [{x0},{y0}]")

(OUT / "positions.json").write_text(json.dumps(POSITIONS, indent=2, ensure_ascii=False), encoding="utf-8")

# 验证：原位叠回应等于原图
canvas = Image.new("RGBA", im.size, (0, 0, 0, 0))
for name in ["body.png", "bow.png", "arm_draw.png", "arm_bow.png", "head.png"]:
    part = Image.open(OUT / name).convert("RGBA")
    canvas.alpha_composite(part, tuple(POSITIONS[name]))
canvas.save(OUT / "_composite.png")
recon = np.array(canvas)
diff = np.abs(recon.astype(int) - base.astype(int))
print(f"重组误差: 像素最大差={diff.max()}, 非零像素数={np.any(diff, axis=2).sum()}")
