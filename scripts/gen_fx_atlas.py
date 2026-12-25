#!/usr/bin/env python3
"""
gen_fx_atlas.py — 生成"图集方案"法术特效预览资源

用途：为 Web 项目评估"程序化特效 -> 序列帧图集"的退化方案。
产出：
  fx-atlas-preview/atlas.png     序列帧图集
  fx-atlas-preview/manifest.json 帧索引与法术元数据

纯 Pillow 实现，无第三方数值库依赖。确定性随机（固定 seed），可复现。
"""
import json
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

FW = FH = 372            # 单帧尺寸
NF = 72                  # 每法术帧数
SPELLS = ["fire", "thunder", "water", "ice"]
COLS = 12                # 图集列数
OUT = "fx-atlas-preview"

NAME_CN = {
    "fire": "地狱烈火",
    "thunder": "雷霆霹雳",
    "water": "龙卷雨击",
    "ice": "九龙冰封",
}
DESC = {
    "fire": "火柱升腾 · 火星飞散 · 熔岩辉光",
    "thunder": "天雷劈落 · 分叉电弧 · 瞬时闪光",
    "water": "水浪盘旋 · 水滴迸溅 · 涟漪扩散",
    "ice": "冰锥生长 · 碎冰四散 · 霜雾弥漫",
}
ACCENT = {
    "fire": "#ff8a3d",
    "thunder": "#b9a6ff",
    "water": "#6fd2ff",
    "ice": "#a9ecff",
}


def clamp(v, a, b):
    return max(a, min(b, v))


def lerp(a, b, t):
    return a + (b - a) * t


def envelope(t):
    """通用生命周期包络：快速出现 -> 保持 -> 缓慢消散"""
    appear = clamp(t / 0.16, 0, 1)
    decay = clamp((1.0 - t) / 0.34, 0, 1)
    return appear * decay


def add_glow(base, glow, blur=16, strength=2):
    """把辉光层模糊后多次叠加到底图，制造 additive 光感"""
    g = glow.filter(ImageFilter.GaussianBlur(blur))
    for _ in range(strength):
        base.alpha_composite(g)


def fire_frame(i):
    t = i / (NF - 1)
    rng = random.Random(9101 + i)
    base = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    glow = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    gd = ImageDraw.Draw(glow)
    amp = envelope(t)
    cx = FW / 2
    ground = FH * 0.82

    # 地面熔岩辉光
    gw = lerp(20, 150, amp)
    gd.ellipse([cx - gw, ground - 26, cx + gw, ground + 18],
               fill=(255, 90, 20, int(150 * amp)))

    # 多层火舌
    layers = [
        ((190, 42, 18), 7, 1.00),
        ((255, 104, 24), 6, 0.86),
        ((255, 176, 48), 5, 0.68),
        ((255, 226, 120), 4, 0.50),
        ((255, 250, 205), 3, 0.32),
    ]
    for li, (col, n, hs) in enumerate(layers):
        alpha = int(clamp(amp * (0.95 - li * 0.08), 0, 1) * 235)
        for k in range(n):
            spread = (16 + li * 14) * (0.6 + 0.4 * amp)
            fx = cx + rng.uniform(-1, 1) * spread
            h = (70 + li * 26) * hs * amp * (0.75 + 0.5 * rng.random())
            w = (30 - li * 3.4) * (0.8 + 0.4 * rng.random())
            sway = rng.uniform(-16, 16) * (0.4 + 0.6 * t)
            pts = [
                (fx - w / 2, ground),
                (fx + w / 2, ground),
                (fx + sway * 0.5, ground - h * 0.55),
                (fx + sway, ground - h),
            ]
            d.polygon(pts, fill=col + (alpha,))
            gd.polygon(pts, fill=col + (int(alpha * 0.7),))

    # 上升火星
    for _ in range(46):
        px = cx + rng.uniform(-1, 1) * lerp(30, 110, t)
        py = ground - rng.uniform(0, 210) * (0.35 + 0.65 * amp) - t * 34
        r = rng.uniform(1.0, 3.2)
        c = (255, rng.randint(150, 240), rng.randint(40, 130),
             int(rng.uniform(90, 230) * amp))
        d.ellipse([px - r, py - r, px + r, py + r], fill=c)
        gd.ellipse([px - r * 2, py - r * 2, px + r * 2, py + r * 2],
                   fill=(255, 170, 50, int(60 * amp)))

    add_glow(base, glow, blur=14, strength=2)
    return base


def thunder_frame(i):
    t = i / (NF - 1)
    rng = random.Random(2207 + i)
    base = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    glow = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    gd = ImageDraw.Draw(glow)
    amp = envelope(t)

    # 闪光周期：前段强闪，后段余辉
    flash = clamp((0.30 - abs(t - 0.22)) / 0.30, 0, 1)

    def bolt_path(startx, top, bottom, step=22):
        x = startx
        pts = [(x, top)]
        y = top
        while y < bottom:
            x = clamp(x + rng.uniform(-26, 26), 14, FW - 14)
            y += rng.uniform(step * 0.6, step * 1.4)
            pts.append((x, min(y, bottom)))
        return pts

    mains = []
    for b in range(2 if t < 0.5 else 1):
        sx = FW / 2 + rng.uniform(-70, 70)
        pts = bolt_path(sx, -10, FH * lerp(0.35, 0.92, amp))
        mains.append(pts)
        # 辉光粗线
        gd.line(pts, fill=(70, 120, 255, int(150 * amp)), width=18, joint="curve")
        gd.line(pts, fill=(150, 190, 255, int(190 * amp)), width=9, joint="curve")
        # 亮芯
        d.line(pts, fill=(240, 246, 255, int(250 * amp)), width=3, joint="curve")

        # 分叉
        for _ in range(rng.randint(2, 4)):
            k = rng.randint(1, max(1, len(pts) - 2))
            bx, by = pts[k]
            br = bolt_path(bx, by, by + rng.uniform(30, 90), step=16)
            gd.line(br, fill=(110, 150, 255, int(120 * amp)), width=7)
            d.line(br, fill=(220, 235, 255, int(200 * amp)), width=2)

    # 落点冲击环
    if mains:
        ex, ey = mains[0][-1]
        rr = lerp(6, 70, clamp((t - 0.15) / 0.5, 0, 1))
        gd.ellipse([ex - rr, ey - rr * 0.35, ex + rr, ey + rr * 0.35],
                   outline=(150, 200, 255, int(150 * amp)), width=4)

    # 全屏冷色闪光
    if flash > 0:
        gd.rectangle([0, 0, FW, FH], fill=(150, 175, 255, int(60 * flash)))

    add_glow(base, glow, blur=18, strength=3)
    return base


def water_frame(i):
    t = i / (NF - 1)
    rng = random.Random(3313 + i)
    base = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    glow = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    gd = ImageDraw.Draw(glow)
    amp = envelope(t)
    cx = FW / 2
    ground = FH * 0.72

    # 盘旋水浪：多条相位错开的正弦带
    for band in range(6):
        phase = t * math.pi * 2.4 + band * 0.55
        rw = lerp(18, 118, amp) * (0.7 + 0.05 * band)
        pts = []
        for a in range(0, 361, 5):
            rad = math.radians(a)
            xx = cx + math.cos(rad + phase) * rw * 1.15
            yy = ground - 46 + math.sin(rad + phase) * rw * 0.42 - t * 26
            pts.append((xx, yy))
        col = (70 + band * 12, 170 + band * 10, 245, int(clamp(amp * (0.85 - band * 0.09), 0, 1) * 220))
        d.line(pts, fill=col, width=max(2, 7 - band))
        gd.line(pts, fill=(90, 190, 255, int(90 * amp)), width=14)

    # 中央水柱：由下到上逐段收窄并降低不透明度，形成半透明水幕
    segments = 14
    for k in range(segments):
        f = k / segments
        h = (150 + 40 * amp) * amp
        seg_h = h / segments
        w = lerp(46, 8, f)
        y0 = ground - f * h
        y1 = y0 - seg_h
        sway = math.sin(t * 8 + f * 5) * 6 * f
        pts = [
            (cx - w + sway, y0),
            (cx + w + sway, y0),
            (cx + w * 0.82 + sway, y1),
            (cx - w * 0.82 + sway, y1),
        ]
        alpha = int(lerp(150, 26, f) * amp)
        d.polygon(pts, fill=(int(lerp(90, 190, f)), int(lerp(180, 235, f)), 255, alpha))
        gd.polygon(pts, fill=(110, 205, 255, int(50 * amp)))

    # 水滴
    for _ in range(52):
        px = cx + rng.uniform(-1, 1) * lerp(24, 140, t)
        py = ground - rng.uniform(-20, 190) * (0.4 + 0.6 * amp) - t * 40
        r = rng.uniform(1.2, 3.4)
        d.ellipse([px - r, py - r, px + r, py + r],
                  fill=(190, 235, 255, int(rng.uniform(90, 220) * amp)))

    # 地面涟漪
    rr = lerp(10, 130, clamp((t - 0.1) / 0.6, 0, 1))
    gd.ellipse([cx - rr, ground - rr * 0.28, cx + rr, ground + rr * 0.28],
               outline=(130, 215, 255, int(140 * amp)), width=5)

    add_glow(base, glow, blur=15, strength=2)
    return base


def ice_frame(i):
    t = i / (NF - 1)
    rng = random.Random(4409 + i)
    base = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    glow = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    gd = ImageDraw.Draw(glow)
    amp = envelope(t)
    cx = FW / 2
    ground = FH * 0.86

    # 霜雾
    fw = lerp(30, 165, amp)
    gd.ellipse([cx - fw, ground - 70, cx + fw, ground + 20],
               fill=(170, 230, 255, int(110 * amp)))

    # 冰锥生长：多根，高度随进度错峰
    for k in range(9):
        idx = (k - 4)
        fx = cx + idx * 34 + rng.uniform(-9, 9)
        local = clamp((t - k * 0.022) / 0.55, 0, 1)
        h = (56 + rng.random() * 76) * local * amp
        w = 13 + rng.uniform(0, 8)
        pts = [(fx - w, ground), (fx + w, ground), (fx + rng.uniform(-5, 5), ground - h)]
        d.polygon(pts, fill=(168, 226, 252, int(215 * amp)))
        # 高光面
        d.polygon([(fx - w, ground), (fx, ground - h), (fx + 1, ground)],
                  fill=(232, 250, 255, int(200 * amp)))
        gd.polygon(pts, fill=(150, 220, 255, int(90 * amp)))

    # 冰罩轮廓（目标脚下的结冰圈）
    rr = lerp(10, 96, clamp((t - 0.1) / 0.5, 0, 1))
    gd.ellipse([cx - rr, ground - rr * 0.3 - 20, cx + rr, ground + rr * 0.3],
               outline=(190, 240, 255, int(150 * amp)), width=5)
    d.ellipse([cx - rr * 0.92, ground - rr * 0.26 - 18, cx + rr * 0.92, ground + rr * 0.26],
              outline=(220, 248, 255, int(170 * amp)), width=2)

    # 碎冰菱形
    for _ in range(44):
        px = cx + rng.uniform(-1, 1) * lerp(28, 145, t)
        py = ground - rng.uniform(0, 200) * (0.35 + 0.65 * amp) - t * 30
        s = rng.uniform(2, 5)
        poly = [(px, py - s), (px + s * 0.7, py), (px, py + s), (px - s * 0.7, py)]
        d.polygon(poly, fill=(225, 248, 255, int(rng.uniform(100, 230) * amp)))

    add_glow(base, glow, blur=13, strength=2)
    return base


GENERATORS = {
    "fire": fire_frame,
    "thunder": thunder_frame,
    "water": water_frame,
    "ice": ice_frame,
}


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = math.ceil((NF * len(SPELLS)) / COLS)
    atlas = Image.new("RGBA", (FW * COLS, FH * rows), (0, 0, 0, 0))
    manifest = {
        "version": 1,
        "frameSize": [FW, FH],
        "atlasSize": [FW * COLS, FH * rows],
        "columns": COLS,
        "fps": 24,
        "spells": {},
    }

    n = 0
    for sp in SPELLS:
        frames = []
        gen = GENERATORS[sp]
        for i in range(NF):
            img = gen(i)
            col = n % COLS
            row = n // COLS
            x, y = col * FW, row * FH
            atlas.alpha_composite(img, (x, y))
            frames.append({"x": x, "y": y, "w": FW, "h": FH})
            n += 1
            if i % 12 == 0:
                print(f"  {sp}: {i+1}/{NF}", flush=True)
        manifest["spells"][sp] = {
            "name": NAME_CN[sp],
            "desc": DESC[sp],
            "accent": ACCENT[sp],
            "frames": frames,
        }

    atlas_path = os.path.join(OUT, "atlas.png")
    # optimize=False 保留更多高频细节，贴近真实图集体积
    atlas.save(atlas_path, "PNG", optimize=False, compress_level=6)
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))

    size = os.path.getsize(atlas_path)
    print(f"\natlas: {atlas_path}")
    print(f"size : {size/1024/1024:.2f} MB")
    print(f"grid : {COLS}x{rows}, {n} frames")
    print(f"manifest written")


if __name__ == "__main__":
    main()
