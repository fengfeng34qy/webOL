#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给玄剑娥龙骨（src/action/hero/xuanjiane/xuanjiane_ske.json）增加待机动画 idle。

做法
----
* 头发 / 女剑客连体衣裙（含飘带、裙摆）：把原来的图片插槽改成细分网格 mesh，
  idle 动画里用 ffd 时间轴逐帧烘焙顶点位移：
    - 振幅沿「流向」由 0 渐增（腰部 / 发根 / 肩部 不动，末端摆幅最大）；
    - 相位沿流向滞后（行波，不是整块一起晃的刚体摆动）；
    - 主波 + 二倍频小波纹叠加，末端更碎更轻；
    - 所有波的时间项都是 2π·m·t/T（m 为整数），保证 4 秒循环首尾完全一致。
* 全身呼吸：给 root 骨加极轻的 translate/scale 关键帧（脚底位置基本不动）。
* 右胳膊（图片插槽）与左胳膊（magic 用的权重网格）不改几何：右胳膊保持图片是为了不改变
  getLocalBounds（dbCastLayer 靠它算缩放/落点）；左胳膊只给两根手臂骨加极小旋转让手臂轻摆。
* magic 动画原样保留。

用法
----
  python3 scripts/build_xuanjiane_idle.py            # 写回 xuanjiane_ske.json
  python3 scripts/build_xuanjiane_idle.py --mesh-only  # 只做网格化、不加 idle（对齐校验用）
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
BASE_JSON = HERE / "xuanjiane_ske_base.json"
OUT_JSON = ROOT / "src/action/hero/xuanjiane/xuanjiane_ske.json"
ATLAS_JSON = ROOT / "src/action/hero/xuanjiane/xuanjiane_tex.json"
ATLAS_PNG = ROOT / "src/action/hero/xuanjiane/xuanjiane_tex.png"

FPS = 30
DURATION = 120  # 4s 循环
STEP = 3  # 每 3 帧一个关键帧（tweenEasing=0 线性插值）
KEY_FRAMES = list(range(0, DURATION, STEP)) + [DURATION]

# 呼吸：4 秒周期，躯干轻微起伏，脚底基本不动（root 原点约在腰胯，脚底在 y≈470）
BREATH_SCALE = 0.0045  # scaleY 振幅（0.45%）
BREATH_SWAY_X = 1.8  # 水平轻摆（骨架单位 px）
FOOT_Y = 470.0

# 每部件网格与波动配置
#   cols/rows : 网格列数/行数（顶点数 = (cols+1)*(rows+1)）
#   pad       : 内容包围盒外扩像素，防止形变把有效像素拉出网格
#   anchor    : 流向的起点（子图像素坐标，子图画布左上为 0,0）
#   dir       : 流向单位向量（从根部指向末端）
#   s0/s1     : 流向投影上「不动 → 最大摆幅」的过渡区间
#   env_pow   : 包络曲线指数（越大则根部越稳、末端越活）
#   waves     : (振幅A, 波长lam, 循环次数m, 初相phi, 包络幂次pw, 沿流向占比along)
PARTS = [
    dict(
        slot="头发",
        display="头发",
        subtex="头发",
        cols=8,
        rows=8,
        pad=10,
        anchor=(456, 190),
        dir=(0.72, 0.695),
        s0=30,
        s1=560,
        env_pow=1.35,
        waves=[
            (17.0, 430.0, 1, 0.0, 1.0, 0.30),
            (5.0, 195.0, 2, 0.9, 2.0, 0.22),
        ],
    ),
    dict(
        slot="女剑客连体衣裙_无袖无背饰",
        display="女剑客连体衣裙_无袖无背饰",
        subtex="女剑客连体衣裙_无袖无背饰",
        cols=14,
        rows=18,
        pad=10,
        anchor=(415, 640),
        dir=(0.588, 0.809),
        s0=140,
        s1=1150,
        env_pow=1.3,
        waves=[
            (24.0, 640.0, 1, 0.4, 1.0, 0.28),
            (7.0, 300.0, 2, 1.0, 2.0, 0.20),
        ],
    ),
]

# 手臂（权重网格）在待机里的轻摆：骨骼名 → (旋转振幅°, 相位)
ARM_SWAY = {
    "左胳膊股1": (0.55, 0.9),
    "左胳膊骨2": (0.85, 1.6),
}

BG_SLOTS = ["Background", "Background-(1)", "Background-(2)", "Background-(3)", "Background-(4)"]


def normalize(v):
    n = math.hypot(v[0], v[1])
    return (v[0] / n, v[1] / n)


def subtex_map(atlas):
    out = {}
    for st in atlas["SubTexture"]:
        assert not st.get("rotated"), "不支持的旋转子图: " + st["name"]
        out[st["name"]] = st
    return out


def content_bbox(img, st, thresh=8):
    crop = img.crop((st["x"], st["y"], st["x"] + st["width"], st["y"] + st["height"]))
    alpha = crop.getchannel("A").point(lambda v: 255 if v > thresh else 0)
    return alpha.getbbox()


def build_grid(part, bbox, W, H):
    cols, rows, pad = part["cols"], part["rows"], part["pad"]
    l, t, r, b = bbox
    x0 = max(0.0, l - pad)
    y0 = max(0.0, t - pad)
    x1 = min(float(W), r + pad)
    y1 = min(float(H), b + pad)

    coords = []
    vertices = []
    uvs = []
    for j in range(rows + 1):
        py = y0 + (y1 - y0) * j / rows
        for i in range(cols + 1):
            px = x0 + (x1 - x0) * i / cols
            coords.append((px, py))
            vertices += [round(px - W / 2, 3), round(py - H / 2, 3)]
            uvs += [round(px / W, 6), round(py / H, 6)]

    triangles = []
    for j in range(rows):
        for i in range(cols):
            a = j * (cols + 1) + i
            b_ = a + 1
            c = a + cols + 1
            d = c + 1
            triangles += [a, b_, c, b_, d, c]

    edges = []
    for j in range(rows + 1):
        for i in range(cols + 1):
            idx = j * (cols + 1) + i
            if i < cols:
                edges += [idx, idx + 1]
            if j < rows:
                edges += [idx, idx + cols + 1]

    return coords, vertices, uvs, triangles, edges


def idle_offsets(part, coords, frame):
    """返回某帧下每个网格顶点的 (dx, dy) 偏移（mesh 局部坐标，y 向下）。"""
    ax, ay = part["anchor"]
    fx, fy = normalize(part["dir"])
    nx, ny = fy, -fx  # 垂直于流向的横向矢量
    s0, s1 = part["s0"], part["s1"]
    env_pow = part["env_pow"]
    out = []
    for px, py in coords:
        s = (px - ax) * fx + (py - ay) * fy
        u = (s - s0) / (s1 - s0)
        if u <= 0:
            out += [0.0, 0.0]
            continue
        if u > 1:
            u = 1.0
        env = u ** env_pow
        tr = 0.0
        al = 0.0
        for A, lam, m, phi, pw, along in part["waves"]:
            th = 2.0 * math.pi * s / lam - 2.0 * math.pi * m * frame / DURATION + phi
            ew = env ** pw
            tr += A * ew * math.sin(th)
            al += A * along * ew * math.cos(th)
        out += [round(nx * tr + fx * al, 3), round(ny * tr + fy * al, 3)]
    return out


def dur_at(i):
    return KEY_FRAMES[i + 1] - KEY_FRAMES[i] if i + 1 < len(KEY_FRAMES) else 0


def bone_timeline_curve(bone_name, fn):
    """fn(tau) -> dict(fields) 生成带 duration/tweenEasing 的关键帧数组。"""
    frames = []
    for i, f in enumerate(KEY_FRAMES):
        tau = 2.0 * math.pi * f / DURATION
        fr = {"duration": dur_at(i), "tweenEasing": 0}
        fr.update(fn(tau))
        frames.append(fr)
    return frames


def build_idle(arm, meshes, texinfo):
    # 说明：3 个插槽的 display 已在 main() 里替换为 mesh，这里只生成 idle 动画数据。

    # --- 1) ffd 时间轴（每部件逐帧烘焙） ---
    ffd_list = []
    for part, info in zip(PARTS, meshes):
        coords = info[0]
        frames = []
        for i, f in enumerate(KEY_FRAMES):
            offs = idle_offsets(part, coords, f % DURATION)
            frames.append({"duration": dur_at(i), "tweenEasing": 0, "vertices": offs})
        ffd_list.append({"skin": "default", "slot": part["slot"], "name": part["display"], "frame": frames})

    # --- 3) 骨骼时间轴：root 呼吸 + 手臂轻摆 ---
    bone_tls = []

    def root_translate(tau):
        delta = BREATH_SCALE * math.sin(tau)
        return {
            "x": round(BREATH_SWAY_X * math.sin(tau), 3),
            "y": round(-FOOT_Y * delta, 3),  # 抵消 root 缩放对脚底的抬升，脚底基本不动
        }

    def root_scale(tau):
        delta = BREATH_SCALE * math.sin(tau)
        return {"x": round(1.0 + 0.35 * delta, 5), "y": round(1.0 + delta, 5)}

    bone_tls.append({"name": "root", "translateFrame": bone_timeline_curve("root", root_translate),
                     "scaleFrame": bone_timeline_curve("root", root_scale)})

    for bone_name, (amp, phase) in ARM_SWAY.items():
        def rot_fn(tau, amp=amp, phase=phase):
            return {"rotate": round(amp * math.sin(tau + phase), 3)}
        bone_tls.append({"name": bone_name, "rotateFrame": bone_timeline_curve(bone_name, rot_fn)})

    idle = {
        "duration": DURATION,
        "name": "idle",
        "playTimes": 0,
        "bone": bone_tls,
        "ffd": ffd_list,
    }
    return idle


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mesh-only", action="store_true", help="只做网格化，不加 idle 动画（对齐校验用）")
    args = ap.parse_args()

    ske = json.loads(BASE_JSON.read_text(encoding="utf-8"))
    atlas = json.loads(ATLAS_JSON.read_text(encoding="utf-8"))
    texinfo = subtex_map(atlas)
    img = Image.open(ATLAS_PNG).convert("RGBA")

    arm = ske["armature"][0]

    # 收集网格信息
    meshes = []
    for part in PARTS:
        st = texinfo[part["subtex"]]
        bbox = content_bbox(img, st)
        W, H = st["width"], st["height"]
        coords, vertices, uvs, triangles, edges = build_grid(part, bbox, W, H)
        meshes.append((coords, vertices, uvs, triangles, edges))
        part["_vertices"] = vertices
        part["_uvs"] = uvs
        part["_triangles"] = triangles
        part["_edges"] = edges
        part["_coords"] = coords
        print(f"[mesh] {part['slot']}: bbox={bbox} grid={part['cols']}x{part['rows']} verts={len(coords)}")

    # 替换为 mesh（两种模式都做）
    for part in PARTS:
        slot_name = part["slot"]
        skin_slot = next(s for s in arm["skin"][0]["slot"] if s["name"] == slot_name)
        disp = skin_slot["display"][0]
        assert disp["name"] == part["display"], (disp["name"], part["display"])
        st = texinfo[part["subtex"]]
        W, H = st["width"], st["height"]
        assert disp.get("width") == W and disp.get("height") == H, (slot_name, disp.get("width"), disp.get("height"), W, H)
        skin_slot["display"] = [{
            "name": disp["name"],
            "path": disp["path"],
            "width": W,
            "height": H,
            "type": "mesh",
            "transform": disp["transform"],
            "edges": part["_edges"],
            "userEdges": [],
            "triangles": part["_triangles"],
            "vertices": part["_vertices"],
            "uvs": part["_uvs"],
        }]

    if not args.mesh_only:
        # 清掉可能已存在的 idle（基于 base 快照时本来没有）
        arm["animation"] = [a for a in arm.get("animation", []) if a.get("name") != "idle"]
        idle = build_idle(arm, meshes, texinfo)
        arm["animation"].append(idle)
        # 序列化前去掉临时字段
        print(f"[idle] duration={DURATION}f ({DURATION/FPS:.1f}s) keys={len(KEY_FRAMES)} "
              f"ffd_meshes={len(idle['ffd'])} bones={[b['name'] for b in idle['bone']]}")

    for part in PARTS:
        for k in ("_vertices", "_uvs", "_triangles", "_edges", "_coords"):
            part.pop(k, None)

    OUT_JSON.write_text(json.dumps(ske, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"written: {OUT_JSON} ({OUT_JSON.stat().st_size} bytes) mesh_only={args.mesh_only}")


if __name__ == "__main__":
    main()