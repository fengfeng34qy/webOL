# 战斗采样来源与加工说明

本目录音效均来自 CC0 素材，已做裁剪、单声道化、淡入淡出与峰值归一化（-1.3 dBFS，44.1kHz / 16-bit PCM WAV）。运行时还会叠加程序化低频、瞬态与空间层，不直接播放原始素材。

| 文件 | 来源 | 原始文件 | 作者 | 许可证 |
| --- | --- | --- | --- | --- |
| `hit_light_*.wav`、`hit_heavy_*.wav`、`hit_blunt_*.wav`、`body_fall.wav` | [37 hits/punches](https://opengameart.org/content/37-hitspunches) | `hit09`、`hit19`–`hit23`、`hit33`、`hit35`、`hit37` | Independent.nu（由 qubodup 提交） | CC0 |
| `hit_metal_*.wav` | [20 Sword Sound Effects (Attacks and Clashes)](https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes) | `sword_clash.2`、`sword_clash.5`、`sword_clash.10` | StarNinjas | CC0 |
| `whoosh_light_*.wav`、`whoosh_heavy_*.wav` | 同上 | `sword.3`、`sword.4`、`sword.6`、`sword.7`、`sword.8` | StarNinjas | CC0 |
| `bow_release.wav` | [Battle Sound Effects](https://opengameart.org/content/battle-sound-effects) | `Bow.wav` | artisticdude（由 Ogrebane 提交） | CC0（该页同时提供 CC-BY / GPL 选项，本项目按 CC0 使用） |

未使用任何需要署名或 copyleft 的素材。若后续替换采样，请同步更新本文件，并保持文件名与 `src/audio/combatSamples.ts` 中的 manifest 一致。
