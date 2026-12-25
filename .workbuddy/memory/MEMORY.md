# 项目长期约定（webOL / 仙途）

## 测试流程规范（用户明确要求，2026-12-05）

- **每次浏览器/端口测试结束后，必须主动关停测试服务、释放端口**（3001 后端 API、5173 Vite、5174 备用）。不要等用户提醒。
- 验证方式：用 `lsof -nP -iTCP:<port> -sTCP:LISTEN` 复查，确认端口已释放再结束。
- 浏览器测试用 agent-browser，测完 `agent-browser close`。
- 临时截图/脚本放 /tmp，测完清理。

## 数据操作规范

- **不要用 SQL 直改 DB 做测试**（曾因此把神羽/玄火变成"既不在穿戴也不在背包"的孤儿实例）。优先走游戏内 UI 或 SessionService 的正常流程，它们会原子处理穿戴/背包迁移。
- 若必须直改 DB，恢复原状时要把装备放回 `user_bag_slot`，不能只删 `user_equipment_slot`。
- DB 连接：本地 MySQL 127.0.0.1:3306 / xiantu，账号 xiantu_app。`character` 是保留字，SQL 里要加反引号。
- MySQL 实际运行在 **OrbStack（Docker）容器 `xiantu-mysql`**（mysql:8.0），不是本机原生安装；数据卷在 `db/data/`。若 3306 不通：先看 `orbctl status`，必要时 `orbctl start`，再 `docker start xiantu-mysql`。
- 已设置开机/登录自启：OrbStack `app.start_at_login=true`；容器重启策略 `unless-stopped`。OrbStack 启动时会带起该容器。
- 项目根目录当前无 `.env`，server 靠内置默认密码运行；若用 `docker compose up -d` 重建容器，必须先按实际密码（容器 env 中 `MYSQL_ROOT_PASSWORD`）补 `.env`，否则 compose 会把密码带为空。
- **数据目录崩溃/覆盖根因（2026-12-19）**：db/data 用 bind mount 挂到 /var/lib/mysql，宿主机属主 `sunfengfeng:staff`，但 mysqld 以 mysql(uid 999) 运行 → 对 redo 无写权限 → InnoDB 报 `Operation not permitted` 崩溃 → 官方 mysql entrypoint 见数据目录异常就重新初始化覆盖。当前 db/data 下文件属主混乱（root:root / sunfengfeng 混着）。
  - 根治：把 `db/data` 属主改成容器内 mysql 的 uid:gid，即宿主执行 `sudo chown -R 999:999 db/data`（macOS 需先让 OrbStack/Docker Desktop 允许该目录共享）；或改用 named volume 让 Docker 自动管权限。
  - 兜底：**必须定期备份**——`docker exec xiantu-mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --all-databases' > 备份.sql`，放 db/data 之外。重建可用 `node scripts/gen-schema.mjs` 生成 db/schema.sql 后灌回（只恢复配置表，玩家数据需备份才有）。
  - 不要在有数据的库上随意 `docker compose down -v`、`docker rm` 容器或删 db/data。

## 美术资产 / 拆部件（女仙，2026-12-14 第二次整体重做）

- **当前方案**：`scripts/build_nvxian_rig.py` 生成 27 件按真实关节分段的部件 + 一张完整飘带 + DragonBones 5.5 骨架（39 骨 / 27 slot / 内嵌飘带 mesh / idle）；`scripts/test_nvxian_rig_motion.py` 做运动压力测试；`scripts/split_nvxian_layers.py` 是已废弃的静态对位旧方案（仅历史保留）。
- 面向动画的设计：**一件一骨一 slot、pivot 即关节、段两端各延伸 60–70px 双向关节余量、形状内补成实心连续内容、层级=袖覆于臂前/手在袖前**。可见像素仍唯一归属、原位原色；补全色/alpha 贴合原位内容与局部材质，避免静态影子。
- 关键经验：
  - 材质判定必须与 `alpha>=60` 相交，否则抠图残留的灰背景（RGB 约 127–150）会被判成白纱，补全出灰带/灰斑。
  - 归属只能做一轮"材质相符 + 前层优先"，再加最近邻吸附；做"无材质二次 claim"会让靠前实体部件抢走纱/金饰纹理。
  - 形状内全补若允许在原图透明区补实，多层叠加会出现明显灰色影子；非带形部件只在 `alpha>0` 区补，飘带例外但背景段 alpha 降权。
  - 飘带形状要从原图白纱像素反推中心线偏移与半宽（`corrected_ribbon`），理想化路径会画出影子带。
  - DragonBones mesh 的 `weights` 与 `bonePose` 首项都是**骨架 bone 数组的全局索引**；权重数组长度必须能被 `[count, idx, w, ...]` 逐顶点解析完，否则蒙皮顶点全落 (0,0)。
- `demo/lib/dragonBones.js` 是**被截断的文件**（停在 BinaryDataParser.prototyp），浏览器加载会报 Unexpected end of input；官方完整 runtime 可从 `https://www.loongbones.com/editor/libs/dragonBones/dragonBones.js?v=0.0.11` 下载（约 807KB），其 `ObjectDataParser` 可校验 ske.json。
- 部件导入：`parts/` 按 `positions.json` 对位，或直接导入 `rig/nvxian_ske.json` + `nvxian_tex.json/png`；`rig/rig.json` 有骨骼树/连接关系，`manifest.json` 由生成脚本自动汇总。
- 图像处理用 `/usr/local/bin/python3`（自带 PIL/numpy/scipy）；中文字体用 `/System/Library/Fonts/Hiragino Sans GB.ttc` index=0（旧记录的 STHeiti 也可用）。

## 代码组织

- 内丹法阵绘制已独立为 `src/render/neidanArrayArt.ts`（四界配色/图案/烘焙）；显示层仍在 BattleScene。后续光环样式迭代只改前者。
- 用户偏好：单处调用的逻辑不要过度提取公共方法（曾确认保持现状）；但会持续迭代、代码量大的模块应拆独立文件。

## DragonBones / Pixi 叠加层（2026-12-19 验证）

- `src/action/hero/xuanjiane/` 现有两个动画：`magic`（30 帧，约 1 秒）与 `idle`（120 帧，资源自带 `playTimes=0` 循环）；骨架数据版本 `6.0`，当前 Pixi 运行库只支持到 5.6。
- 验证可行的技术栈：`pixi.js@8` + `dragonbones-pixijs@1.0.5`；解析前在内存中把 `ske.version` 改为 `"5.6"` 即可正常播放该资源。`pixi-dragonbones-runtime@8.0.3` 会直接拒绝 6.0 数据。
- 该资源含 `Background*` 插槽，会在骨架原点重复画静态角色；正式接入前要把这些 slot 的 `displayIndex` 设为 `-1`。
- 资源含 `defaultActions: magic`，构建 display 即自动播放；构建后必须立即 `animation.stop()`，再按 idle/magic 状态显式播放。
- Pixi 透明叠加层可用 `syncCanvasLayer()` 对齐 Phaser canvas；缩放时必须监听 `Phaser.Scale.Events.RESIZE`，并配合双 `requestAnimationFrame` 延迟同步，否则会错位。

## 玄剑娥骨骼角色正式接入（2026-12-19）

- 已正式接入：`src/render/dbCastLayer.ts`（Pixi 透明叠加层 + DragonBones 单例，含类型声明 `src/dragonbones-pixijs.d.ts`）。依赖 `pixi.js@8.24.0` + `dragonbones-pixijs@1.0.5` 为 devDependencies。
- **当前行为**：玄剑娥在战斗中常驻显示 DragonBones 骨骼角色（不再用原立绘）；平时循环 `idle`，施法切 `magic` 一次，播完自动回 `idle`。死亡时隐藏骨骼层；Scene shutdown 时 `finish()`，资源与单例跨场景复用。
- 接入点：`ActorRig` 构造时调用 `showIdle()` 并隐藏 body；`cast()` 调 `play()`；`die()`/`destroy()` 停层；`BattleScene.update()` 每帧 `syncCamera()` 并遍历 views 调 `rig.syncDbCast()` 同步锚点。
- 抑制原立绘特效：`BattleScene.flash()` 与近战残影处用 `rig.usesDbCast` 守卫，避免隐藏的立绘以闪白/残影形式重新出现。
- 关键实现：缓存骨架本地包围盒做锚点（底边对齐脚下、水平中心对齐 unit），`flipX` 用负 scaleX；锚点包含 body 的局部位移与 alpha，入场淡入也能跟随；画布常驻透明（不要 `display:none`，否则 `clientWidth=0` 导致相机同步失效）；magic 完成用定时器 `MAGIC_MS/speed + 80` 兜底。
- 浏览器验证通过：idle 两帧角色像素确实变化；magic 动作正确并在约 1 秒后回 idle；body 始终隐藏；原立绘闪白被抑制；死亡后骨骼隐藏；760×428 缩放后仍对齐；重进战斗后待机恢复；控制台仅有 dragonbones-pixijs 内部 Pixi 8 旧 API 弃用警告，无错误。测试后端口与浏览器均已关闭。

## 规则
- 在需要我提供资料或截图前，请先通过官网、公开文档或其他可靠公开渠道自行搜索并核实；仅在无法获取、信息不完整或存在不确定时，再明确说明需要我补充的具体资料、截图内容及用途。