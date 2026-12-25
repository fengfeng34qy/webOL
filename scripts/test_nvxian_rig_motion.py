#!/usr/bin/env python3
"""女仙分层部件的运动压力测试。

按真实骨骼层级把关节旋转施加到每一件部件上，用仿射变换叠回，
量化关节邻域的"露缝/露洞"像素，并与"没有关节余量"的对照版本比较。

输出：rig/motion_test.png（三姿态对照）、rig/motion_report.json
用法：/usr/local/bin/python3 scripts/test_nvxian_rig_motion.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import build_nvxian_rig as B

ROOT = Path(__file__).resolve().parents[1]
UNIT = ROOT / "public/assets/units/nvxian"
RIG = UNIT / "rig"
CANVAS = B.CANVAS

ORIGIN = (640, 960)


# ---------------------------------------------------------------- 骨骼数学
def ident():
    return np.eye(3)


def T(x, y):
    m = np.eye(3)
    m[0, 2], m[1, 2] = x, y
    return m


def R(deg):
    a = math.radians(deg)
    m = np.eye(3)
    m[0, 0] = m[1, 1] = math.cos(a)
    m[0, 1], m[1, 0] = -math.sin(a), math.sin(a)
    return m


def bone_tree():
    """从 ske.json 读出骨骼层级与绑定位置（转换为原图像素坐标 y 向下）。"""
    ske = json.loads((RIG / "nvxian_ske.json").read_text(encoding="utf-8"))
    arm = ske["armature"][0]
    bone = {}
    for b in arm["bone"]:
        bone[b["name"]] = b
    bind = {}
    for b in arm["bone"]:
        par = b["parent"]
        tx, ty = b["transform"]["x"], b["transform"]["y"]
        # DragonBones y 向上 -> 原图像素 y 向下
        if par:
            px, py = bind[par]
            bind[b["name"]] = (px + tx, py - ty)
        else:
            bind[b["name"]] = (ORIGIN[0] + tx, ORIGIN[1] - ty)
    return arm["bone"], bind


def global_matrices(bones, bind, pose):
    """G_cur = G_parent · T(local) · R(theta)，绑定姿态 G_bind = G_cur(theta=0)。"""
    cur, gb = {}, {}
    for b in bones:
        n = b["name"]
        par = b["parent"]
        dx = bind[n][0] - (bind[par][0] if par else ORIGIN[0])
        dy = bind[n][1] - (bind[par][1] if par else ORIGIN[1])
        cur[n] = (cur[par] if par else ident()) @ T(dx, dy) @ R(pose.get(n, 0.0))
        gb[n] = (gb[par] if par else ident()) @ T(dx, dy)
    return cur, gb


def pil_affine(m):
    """3x3 输入->输出矩阵 -> PIL AFFINE 的 输出->输入 系数。"""
    inv = np.linalg.inv(m)
    return (inv[0, 0], inv[0, 1], inv[0, 2],
            inv[1, 0], inv[1, 1], inv[1, 2])


# ---------------------------------------------------------------- 叠回
def compose_pose(parts_img, order, bone_of, part_pivot, cur, gb, pose):
    """把每件部件按其父骨的世界变换 warp 到画布并按 z-order 叠回。"""
    out = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    for k in order:
        bn = bone_of[k]
        # 画布坐标 -> 骨架(原点 ORIGIN)坐标 -> 绑定姿态到当前姿态的变形
        M = (T(*ORIGIN) @ cur[bn] @ np.linalg.inv(gb[bn])
             @ T(-ORIGIN[0], -ORIGIN[1]))
        layer = Image.fromarray(parts_img[k], "RGBA")
        warped = layer.transform(CANVAS, Image.AFFINE, pil_affine(M),
                                 resample=Image.BICUBIC)
        out.alpha_composite(warped)
    return np.array(out)


def joint_discs(bind, radius=62):
    """真实关节邻域（排除舞台 root 与纯空间锚点）。"""
    yy, xx = np.ogrid[:CANVAS[1], :CANVAS[0]]
    discs = []
    for name, (x, y) in bind.items():
        if name == "root" or not (0 < x < CANVAS[0] and 0 < y < CANVAS[1]):
            continue
        discs.append((name, (xx - x) ** 2 + (yy - y) ** 2 <= radius ** 2))
    return discs


POSES = [
    ("挥剑抬臂", {
        "upperarm_L": -30, "forearm_L": 34, "hand_L": -12, "sword": 16,
        "spine": -4, "head": 6, "hair_b1": -8, "hair_b2": -12,
        "sleeve_lo_R": 6,
    }),
    ("侧身回望", {
        "head": 13, "neck": 5, "hair_front": 5,
        "hair_b0": -6, "hair_b1": -13, "hair_b2": -16, "hair_b3": -18,
        "upperarm_R": 24, "forearm_R": -20, "hand_R": 10,
        "skirt_L": 11, "skirt_R": -10, "skirt_front": 6, "crown": 3,
    }),
    ("施法展袖", {
        "root": 2, "spine": -7, "neck": -4, "head": -9,
        "upperarm_L": -26, "forearm_L": 22, "hand_L": -14, "sword": 22,
        "upperarm_R": 28, "forearm_R": 18, "hand_R": -8,
        "sleeve_up_L": -8, "sleeve_up_R": 9, "sleeve_lo_L": 12, "sleeve_lo_R": -12,
        "skirt_L": 14, "skirt_R": -13, "skirt_back": 4,
        "hair_b0": -5, "hair_b1": -11, "hair_b2": -17, "hair_b3": -20,
    }),
]


def main():
    pos_doc = json.loads((UNIT / "positions.json").read_text(encoding="utf-8"))
    pos, order = pos_doc["parts"], pos_doc["draw_order"]
    pivots = {k: tuple(v) for k, v in pos_doc["pivots"].items()}
    bone_of = pos_doc["bones"]
    bones, bind = bone_tree()

    # 有余量版本：交付的裁紧部件贴回全画布
    full = {}
    for k in order:
        im = Image.open(UNIT / "parts" / f"{k}.png").convert("RGBA")
        x, y, _w, _h = pos[k]
        layer = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
        layer.alpha_composite(im, (x, y))
        full[k] = np.array(layer)

    # 无余量对照：仅可见像素（每个原图像素唯一归属，无补全、无端帽）
    arr = np.array(Image.open(B.SRC).convert("RGBA"))
    base, alpha = arr[:, :, :3].astype(np.uint8), arr[:, :, 3].astype(np.uint8)
    mats = B.material(base)
    mats = {k: v & (alpha >= 60) for k, v in mats.items()}
    B.mats_local.update(mats)
    soft, geo = B.build_shapes(mats, alpha)
    owner, ids, vis = B.build_owner(base, alpha, soft, mats)
    bare = {}
    for k in order:
        la = np.zeros((*alpha.shape, 4), np.uint8)
        la[vis[k], :3] = base[vis[k]]
        la[vis[k], 3] = alpha[vis[k]]
        bare[k] = la

    discs = joint_discs(bind)
    report, panels = {}, []
    for pname, pose in POSES:
        cur, gb = global_matrices(bones, bind, pose)
        a_full = compose_pose(full, order, bone_of, pivots, cur, gb, pose)
        a_bare = compose_pose(bare, order, bone_of, pivots, cur, gb, pose)
        holes_full = holes_bare = recovered = 0
        per_joint = []
        for name, disc in discs:
            hole_b = disc & (a_bare[:, :, 3] < 24)
            hole_f = disc & (a_full[:, :, 3] < 24)
            holes_bare += hole_b.sum()
            holes_full += hole_f.sum()
            recovered += (hole_b & (a_full[:, :, 3] >= 24)).sum()
            if hole_b.sum() > 400:
                per_joint.append((name, int(hole_b.sum()), int(hole_f.sum())))
        rate = 1 - holes_full / max(holes_bare, 1)
        report[pname] = {
            "pose_degrees": pose,
            "joint_disc_holes_without_overlap": int(holes_bare),
            "joint_disc_holes_with_overlap": int(holes_full),
            "seam_pixels_recovered": int(recovered),
            "gap_reduction": round(rate, 4),
            "worst_joints": sorted(per_joint, key=lambda q: -q[1])[:6],
        }
        # 面板：无余量 / 有余量，深色底便于观察缝隙
        for tag, a in (("无余量", a_bare), ("含关节余量", a_full)):
            im = Image.fromarray(a, "RGBA")
            bg = Image.new("RGBA", CANVAS, (38, 40, 46, 255))
            bg.alpha_composite(im)
            panels.append((f"{pname} · {tag}", bg.convert("RGB")))

    W, H = 340, 510
    cols, rows = 2, 3
    out = Image.new("RGB", (cols * W, rows * (H + 34) + 46), (26, 28, 34))
    d = ImageDraw.Draw(out)
    d.text((14, 12), "运动姿态压力测试：左=仅可见像素（无余量），右=本次交付部件（含关节余量）",
           font=B.font(19, True), fill=(238, 224, 190))
    for i, (tag, im) in enumerate(panels):
        cx, cy = (i % cols) * W, 46 + (i // cols) * (H + 34)
        out.paste(im.resize((W, H), Image.LANCZOS), (cx, cy))
        d.text((cx + 10, cy + H + 6), tag, font=B.font(15), fill=(210, 220, 235))
    out.save(RIG / "motion_test.png")
    (RIG / "motion_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for name, r in report.items():
        print(f"{name}: 关节缝隙 {r['joint_disc_holes_without_overlap']} -> "
              f"{r['joint_disc_holes_with_overlap']} (减少 {r['gap_reduction'] * 100:.1f}%), "
              f"补回 {r['seam_pixels_recovered']} px")


if __name__ == "__main__":
    main()
