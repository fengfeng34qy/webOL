# 女仙 · 可动部件与 LoongBones 骨架

本套素材是**按真实可动部件整体重做**的分层资源，目标是拖进 LoongBones 后能直接绑骨做动画，而不是只求静态叠回严丝合缝。

## 1. 核心设计

| 设计 | 做法 | 动画收益 |
| --- | --- | --- |
| 按关节分段 | 上臂 / 前臂 / 手、袖上段 / 袖摆段、大腿 / 小腿 / 足、三节后发、四片裙、头 / 前发 / 冠 / 剑各自成件 | 每段绕自己的关节转，不再整片硬摆 |
| 一件一骨一 slot | 27 件部件对应 27 个 slot，每件 pivot 就是该段关节 | 拖入后按表绑骨，旋转轴天然正确 |
| 双向关节余量 | 段形状沿骨轴两端各延伸约 60–70px，端帽成圆盘；相邻段在关节处互相重叠 | 旋转时由邻段余量接住缝隙，不露边、不露底 |
| 形状内实心 | 被袖遮住的胳膊、被头挡住的飘带、被裙盖住的裙面，全部按结构走向与局部材质补成连续内容 | 部件内部无空白破洞，转动时不露出背景 |
| 层级与连接关系 | `rig.json` 给出骨骼树、slot z-order、每件部件的父骨、关节、裁切框 | 前后遮挡与父子旋转关系固定，避免穿插 |
| 飘带连续带 | 一张完整带子 PNG + 一条 14 节骨骼链 + 一个连续网格的权重 | 随链自然摆动，不是碎片 |

可见部分仍是**原图原位原色逐像素**取用，没有重绘、没有模糊；补全区只填原图不透明区内的隐藏部分与关节余量，颜色/透明度贴合相邻内容。

## 2. 文件

| 路径 | 用途 |
| --- | --- |
| `parts/*.png` | 27 件裁紧 RGBA 部件，可直接拖入 LoongBones；另有 `parts/ribbon.png` 为一张完整连续飘带（两段合成，用于整体查看/绑定） |
| `positions.json` | 每件部件在原图 1280×1920 中的 `[x,y,w,h]`、关节 pivot、绑定骨、slot 顺序 |
| `manifest.json` | 层级、部件语义、验证结果的完整清单 |
| `rig/nvxian_ske.json` | DragonBones 5.5 骨架：39 根骨、27 个 slot、skin display、内嵌飘带 mesh 权重、`idle` 待机动画 |
| `rig/nvxian_tex.json` + `rig/nvxian_tex.png` | 28 张子图的图集（4096×4096），供骨架数据采样 |
| `rig/ribbon_mesh.json` | 飘带两段 mesh display 的原始定义（与 ske.json 内嵌的一致） |
| `rig/rig.json` | 人可读的骨骼树、连接关系、关节余量与飘带链说明 |
| `rig/joint_map.png` | 青=原图可见像素，橙=关节余量补全，黄点=关节 |
| `rig/static_compare.png` / `rig/static_check.png` | 原图与分层叠回对照、叠回成图 |
| `rig/motion_test.png` / `rig/motion_report.json` | 三姿态运动压力测试对照与数值 |
| `base/parts_overview.png` | 27 件部件总览 |
| `base/nvxian_full.png` | 原图 |
| `scripts/build_nvxian_rig.py` | 生成脚本（可复现全部产出） |
| `scripts/test_nvxian_rig_motion.py` | 运动压力测试脚本 |

旧的按区域拆分方案脚本 `scripts/split_nvxian_layers.py` 仅作历史保留，不再对应当前产出。

## 3. 部件与骨骼连接（后 → 前）

骨骼树：`root → pelvis → spine → neck → head → crown / hair_front / hair_b0..b3`；
`spine → upperarm_L/R → forearm_L/R → hand_L/R → sword`；
`pelvis → skirt_back / skirt_L / skirt_R / skirt_front / thigh_L → shin_L → foot_L`；
`root → ribbon_00 … ribbon_13`（飘带链，逐节父子相连）。

| z | 部件 | 绑定骨 | 关节 pivot | 说明 |
| --- | --- | --- | --- | --- |
| 0–2 | hair_back_0/1/2 | hair_b0/b1/b2 | 发束各节 | 三节后发，逐节摆动 |
| 3 | ribbon_back | ribbon_00 | 带起点 | 飘带后环长段（mesh） |
| 4 | skirt_back | skirt_back | (670,880) | 最底裙后片 |
| 5–6 | skirt_L / skirt_R | 同名骨 | 腰侧 | 两片蓝紫裙摆 |
| 7–9 | thigh_L / shin_L / foot_L | 同名骨 | 膝/踝 | 前伸腿三段 |
| 10 | skirt_front | skirt_front | (670,900) | 前中白裙片 |
| 11 | torso | spine | (670,620) | 胸衣腰封，承接双臂与头颈 |
| 12–15 | upperarm_L/R, forearm_L/R | 同名骨 | 肩/肘 | 皮肤肢体，被袖遮住的段已补成完整手臂 |
| 16–19 | sleeve_up_L/R, sleeve_lo_L/R | upperarm/forearm | 肩/肘 | 白纱袖覆于肢体之上 |
| 20 | ribbon_front | ribbon_00 | 带中段 | 飘带前穿长段（mesh） |
| 21–22 | hand_L / hand_R | 同名骨 | 腕 | 手从袖口伸出，hand_L 末端挂剑 |
| 23–25 | head / hair_front / crown | 同名骨 | 颈/发根/冠 | 头部三件 |
| 26 | sword | sword | (370,960) | 长剑随腕转 |

精确 pivot、裁切框见 `positions.json` 与 `rig.json`。

## 4. 飘带

`parts/ribbon.png` 是**一张完整连续的披帛**：左肩后起 → 绕头后上环 → 右斜带 → 右下大回环 → 腰前横带 → 左下回环 → 末端。

骨架数据中它是一条中心线网格（1263 个顶点、1680 个三角形；两段 display 合计 1266，接缝列共用）沿 `ribbon_00…ribbon_13` 一条链做线性权重；为表达原图的前后穿插，网格按中心线索引 140 分成 `ribbon_back` / `ribbon_front` **两个连续长段 display**，两者共享同一套顶点、同一条链、同一套权重公式，接缝列顶点完全一致，所以摆动时是一条不会脱节的带子，而不是切碎的图块。两段分别位于人物之后与之前。

## 5. 在 LoongBones 中使用

1. **快速方式**：把 `rig/nvxian_ske.json`、`rig/nvxian_tex.json`、`rig/nvxian_tex.png` 一起导入，骨架、层级、pivot、mesh 权重与 `idle` 动画已就位，可直接在此基础上加关键帧。
2. **手动拖拽方式**：把 `parts/` 下需要的 PNG 拖进画布，按 `rig.json` 的骨骼树建骨并设父子，按 `positions.json` 的 `pivots` 把每件图片的锚点对准关节，按 `draw_order` 排列 slot；飘带建议用 `ribbon.png` 建网格后绑定到 `ribbon_00…13` 并自动生成权重（或用 `rig/ribbon_mesh.json` 的网格/权重定义）。
3. 动画时优先旋转骨而非平移图片；关节余量允许单关节约 ±25–30° 的动作，超出该范围建议同时旋转相邻子骨分摊角度。

## 6. 验证结果

- **静态逐像素**：仅可见像素按 slot 叠回，与原图 alpha / RGB 差异 **0 像素**。
- **含余量叠回**：`rig/static_compare.png` 与原图目视一致，差异集中在半透明纱与关节余量叠加处（预乘色 >2 的像素 342993 个，主要为纱面轻微亮度变化，无残影、无灰块）。
- **运动压力测试**（挥剑抬臂 / 侧身回望 / 施法展袖，见 `rig/motion_test.png`）：与"仅可见像素、无余量"版本对比，关节邻域缝隙分别减少 **39.2% / 54.2% / 46.0%**，补回 49556 / 65315 / 70064 个缝隙像素；交付版肢体、裙袖、飘带保持连续，无黑色破洞。
- **官方解析器**：LoongBones 官方 `dragonBones.js` 的 `ObjectDataParser` 解析通过，识别 version 5.5、39 骨、27 slot、`idle` 动画、2 个内嵌 mesh display（合计 1266 个显示顶点）、28 张图集子图。
- **浏览器实测**：按骨架播放 `idle` 多个关键帧，部件配合连贯，飘带随骨骼链摆动且保持一条完整带子，无露边、错位或穿插。

## 7. 已知限制

- 补全区是按结构与局部材质推断的，不是原画底层；平时被上层完全覆盖，只有做大角度旋转才会显露。
- 飘带原图有前后穿插，用一条 slot 无法同时表达，因此骨架里分为两个连续长段 display（共链、共网格）。若要做极大幅度挥带，可继续沿链细分 display，但不要再按图像块切。
- `idle` 是轻微待机动画，仅用于验证骨架可用性；正式动作需要在编辑器里另做关键帧。

## 8. 复现

```bash
/usr/local/bin/python3 scripts/build_nvxian_rig.py
/usr/local/bin/python3 scripts/test_nvxian_rig_motion.py
```
