"""从单位立绘的 alpha 通道生成紧致命中包围盒，供战斗点击按形象区域判定。

运行：python3 scripts/gen_unit_hitboxes.py
输出：src/data/unitHitboxes.json（源图像素坐标，运行时按显示高度等比换算）
"""

import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ALPHA_MIN = 24  # 过滤抗锯齿半透明噪点，保留真实人物轮廓

src = (ROOT / "src/render/standee.ts").read_text(encoding="utf-8")
block = re.search(r"export const UNIT_IDS = \[(.*?)\] as const;", src, re.S)
if not block:
    raise RuntimeError("未能从 standee.ts 解析 UNIT_IDS")
unit_ids = re.findall(r'"([a-z0-9_]+)"', block.group(1))

hitboxes = {}
for uid in unit_ids:
    path = ROOT / "public/assets/units" / f"{uid}.png"
    with Image.open(path) as im:
        rgba = im.convert("RGBA")
        sw, sh = rgba.size
        bbox = rgba.getchannel("A").point(lambda a: 255 if a >= ALPHA_MIN else 0).getbbox()
    if bbox is None:
        raise RuntimeError(f"{uid}.png 没有非透明像素")
    x0, y0, x1, y1 = bbox
    hitboxes[uid] = {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0, "sw": sw, "sh": sh}

out = ROOT / "src/data/unitHitboxes.json"
out.write_text(json.dumps(hitboxes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"已生成 {out.relative_to(ROOT)}，共 {len(hitboxes)} 个单位")
