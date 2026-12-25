"""从立绘生成圆形头肩像（供对话框使用）。

用法：python3 scripts/portraits.py [src_dir] [dst_dir] [size]

立绘为紧凑 bbox 的 RGBA PNG；取上部 60% 高度作为头肩区域，
水平以该区域的 alpha 质心对齐，缩放到 size×size 后应用圆形 alpha 遮罩。
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("public/assets/units")
DST_NAME = sys.argv[2] if len(sys.argv) > 2 else ""
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 176
SS = 4  # 圆形遮罩超采样倍数


def circle_mask(size: int, ss: int = SS) -> np.ndarray:
    n = size * ss
    yy, xx = np.mgrid[0:n, 0:n]
    c = (n - 1) / 2.0
    r = n / 2.0 - ss * 0.5
    d = np.sqrt((xx - c) ** 2 + (yy - c) ** 2)
    m = np.clip((r - d) / ss + 0.5, 0.0, 1.0)
    return m.reshape(size, ss, size, ss).mean(axis=(1, 3))


def make_portrait(src: Path, dst: Path, size: int) -> str:
    im = Image.open(src).convert("RGBA")
    a = np.asarray(im)
    alpha = a[:, :, 3]
    ys, xs = np.nonzero(alpha > 8)
    if ys.size == 0:
        return "EMPTY"
    y0, y1 = int(ys.min()), int(ys.max())
    H = y1 - y0 + 1
    W = im.width

    band = alpha[y0 + int(H * 0.08) : y0 + int(H * 0.32)]
    bxs = np.nonzero(band)[1]
    cx = float(bxs.mean()) if bxs.size else W / 2.0

    side = max(8, int(H * 0.62))
    x0 = int(round(cx - side / 2))
    x0 = max(0, min(W - side, x0))
    box = (x0, y0, x0 + side, y0 + side)

    head = im.crop(box).resize((size, size), Image.LANCZOS)
    arr = np.asarray(head).astype(np.float64)
    arr[:, :, 3] *= circle_mask(size)
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")

    dst.parent.mkdir(parents=True, exist_ok=True)
    out.save(dst)
    return f"ok {size}x{size}"


def main() -> None:
    if not SRC.is_dir():
        raise SystemExit(f"src_dir 不存在：{SRC}")
    dst_dir = Path(DST_NAME) if DST_NAME else SRC
    dst_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for p in sorted(SRC.glob("*.png")):
        if p.name.startswith("portrait_"):
            continue
        dst = dst_dir / f"portrait_{p.stem}.png"
        try:
            msg = make_portrait(p, dst, SIZE)
        except Exception as e:  # noqa: BLE001
            msg = f"ERR {e}"
        if msg.startswith("ok"):
            count += 1
        print(f"{p.name:22s} -> {msg}")
    print(f"完成 {count} 张圆形头像")


if __name__ == "__main__":
    main()
