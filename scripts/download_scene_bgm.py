#!/usr/bin/env python3
"""下载《大话西游2》官网「场景」分类的全部游戏原声到 public/assets/mp3/。

数据源：官网音乐页引用的 musicData JS（GB2312，曲目名为 \\uXXXX 转义）。
用法：python3 scripts/download_scene_bgm.py
特性：断点续跑（已存在且 >500KB 跳过）、失败重试、原子落盘、完整性校验。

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
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "mp3"
MIN_SIZE = 500_000  # 每首约 1.3~1.7MB，低于此视为不完整


def fetch_tracks() -> list[tuple[str, str]]:
    """解析 JS，返回场景分类的 [(曲名, 下载URL)]。"""
    req = Request(JS_URL, headers={"User-Agent": "Mozilla/5.0"})
    raw = urlopen(req, timeout=30).read().decode("gb18030", errors="replace")

    # 只取 scence/02/ 分类；曲目名可能是 \uXXXX 转义串
    matches = re.findall(
        r'url:"([^"]+/scence/02/\d+\.mp3)",name:"((?:[^"\\]|\\.)*)"',
        raw,
    )
    tracks: list[tuple[str, str]] = []
    for url, escaped in matches:
        name = json.loads('"' + escaped + '"')  # 解 \uXXXX / 转义
        name = unicodedata.normalize("NFC", name)
        name = re.sub(r"[/\\\x00-\x1f]", "", name).strip(". ")
        if not name:
            raise ValueError(f"空曲名: {url}")
        tracks.append((name, url))

    if len(tracks) != 54:
        print(f"[警告] 解析到 {len(tracks)} 首场景曲（预期 54），请核对数据源", file=sys.stderr)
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
    print(f"场景分类共 {len(tracks)} 首，保存到 {OUT_DIR}\n")

    failed: list[str] = []
    for i, (name, url) in enumerate(tracks, 1):
        if not download_one(name, url, i, len(tracks)):
            failed.append(name)

    # manifest
    manifest = OUT_DIR / "场景原声清单.txt"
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
