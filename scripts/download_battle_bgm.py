#!/usr/bin/env python3
"""下载《大话西游2》官网「野外战斗原声」分类的全部曲目到 public/assets/mp3/battle/。

数据源：官网音乐页引用的 musicData JS（GB2312，曲目名为 \\uXXXX 转义）。
用法：python3 scripts/download_battle_bgm.py
特性：断点续跑、失败重试、原子落盘、完整性校验、重名加官网编号后缀。

注意：这些原声版权归网易所有，仅限个人/本地项目使用，请勿商用或再分发。
"""

import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path
from urllib.request import Request, urlopen

JS_URL = "https://xy2.res.netease.com/pc/zt/20180810154048/js/musicData_f25a240.js"
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "mp3" / "battle"
MIN_SIZE = 300_000  # 战斗曲约 0.8~2MB，低于此视为不完整


def fetch_tracks() -> list[tuple[str, str]]:
    """解析 JS，返回野外战斗分类的 [(文件名, 下载URL)]。重名曲目加官网编号后缀。"""
    req = Request(JS_URL, headers={"User-Agent": "Mozilla/5.0"})
    raw = urlopen(req, timeout=30).read().decode("gb18030", errors="replace")

    matches = re.findall(
        r'url:"([^"]+/fighting/03/(\d+)\.mp3)",name:"((?:[^"\\]|\\.)*)"',
        raw,
    )
    name_count: dict[str, int] = {}
    tracks: list[tuple[str, str]] = []
    for url, num, escaped in matches:
        name = json.loads('"' + escaped + '"')
        name = unicodedata.normalize("NFC", name)
        name = re.sub(r"[/\\\x00-\x1f]", "", name).strip(". ")
        if not name:
            raise ValueError(f"空曲名: {url}")
        # 同名曲目用官网编号区分（如 烽火无烟 出现两次）
        name_count[name] = name_count.get(name, 0) + 1
        if name_count[name] > 1:
            filename = f"{name}_{num}"
        else:
            filename = name
        tracks.append((filename, url))

    if len(tracks) != 17:
        print(f"[警告] 解析到 {len(tracks)} 首战斗曲（预期 17），请核对数据源", file=sys.stderr)
    return tracks


def download_one(name: str, url: str, idx: int, total: int) -> bool:
    dest = OUT_DIR / f"{name}.mp3"
    if dest.exists() and dest.stat().st_size > MIN_SIZE:
        print(f"[{idx:2d}/{total}] 跳过（已存在）{dest.name}  {dest.stat().st_size:,} B")
        return True

    part = OUT_DIR / f"{name}.mp3.part"
    for attempt in range(1, 4):
        try:
            subprocess.run(
                ["curl", "-fsSL", "--retry", "2", "--retry-delay", "2",
                 "--connect-timeout", "20", "-o", str(part), url],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            size = part.stat().st_size
            if size <= MIN_SIZE:
                raise ValueError(f"文件过小 {size} B")
            os.replace(part, dest)
            print(f"[{idx:2d}/{total}] 完成 {dest.name}  {size:,} B")
            return True
        except (subprocess.CalledProcessError, OSError, ValueError) as e:
            if part.exists():
                part.unlink()
            print(f"[{idx:2d}/{total}] 第 {attempt} 次失败 {dest.name}: {e}", file=sys.stderr)
    return False


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"读取曲目数据: {JS_URL}")
    try:
        tracks = fetch_tracks()
    except Exception as e:
        print(f"解析曲目失败: {e}", file=sys.stderr)
        return 1
    print(f"野外战斗分类共 {len(tracks)} 首，保存到 {OUT_DIR}\n")

    failed: list[str] = []
    for i, (name, url) in enumerate(tracks, 1):
        if not download_one(name, url, i, len(tracks)):
            failed.append(name)

    manifest = OUT_DIR / "野外战斗原声清单.txt"
    manifest.write_text(
        "\n".join(f"{i:02d}. {name}" for i, (name, _) in enumerate(tracks, 1)) + "\n",
        encoding="utf-8",
    )

    mp3s = list(OUT_DIR.glob("*.mp3"))
    total_size = sum(p.stat().st_size for p in mp3s)
    print(f"\n=== 结果 ===")
    print(f"mp3 文件: {len(mp3s)} 个，总大小 {total_size / 1024 / 1024:.1f} MB")
    print(f"清单: {manifest}")
    if failed:
        print(f"下载失败 {len(failed)} 首: {', '.join(failed)}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
