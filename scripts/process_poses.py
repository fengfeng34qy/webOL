#!/usr/bin/env python3
"""抠图并命名 6 张主角动作帧。复用 process_hd 的 flood fill 去背景逻辑。"""
from __future__ import annotations

from pathlib import Path
import sys

from process_hd import process

POSES = Path("public/assets/units/hd/poses")
OUT = Path("public/assets/units/hd/ready")

PAIRS = [
    ("基于输入的Q版仙侠少女弓手高清立绘_保持完全相同的角色形象__2026-11-20T06-05-59.png", "linger_charge.png"),
    ("基于输入的Q版仙侠少女弓手高清立绘_保持完全相同的角色形象__2026-11-20T06-07-44.png", "linger_attack.png"),
]

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
    for src, dst in PAIRS:
        process(root / POSES / src, root / OUT / dst, dewhite=True)
