# 仙途（xiantu）— AI 项目速览

> 面向 AI 接手的项目说明。读完本文件即可理解项目全貌、当前真实状态、各系统职责与关键约定。
> 更详细的原始策划见 `docs/design.md`；注意 `README.md` 部分内容（怒气/布阵/结算页）已过时，**以本文件为准**。

## 1. 项目概览

仙侠题材 **3v3 回合制战斗 Web 小游戏**，仿大话西游 2 的 UI 与法术表现。

| 项 | 值 |
|---|---|
| 技术栈 | Phaser 4.1 + TypeScript 5.6 + Vite 6，纯前端无后端 |
| 画布 | 960×540 固定，`Scale.FIT` + 居中 |
| 关卡 | 3 关（1-1 山门晨雾 / 1-2 / 1-3 妖将·赤炎 boss），均在第 1 章 |
| 战斗规模 | 玩家 3 人 vs 敌人 2~3 只，全场按速度（SPD）降序行动 |
| 玩家操控单位 | 固定为玄剑娥（`p_linger`，仙族水系），其余两名 AI 自动 |
| 会话状态 | 内存 Mock（`SessionProvider` + `SessionService`），刷新重置，无存档/读档 |
| 阶段 | MVP，玩法与表现已成型，数值回归稳定 |

## 2. 快速开始

```bash
npm install
npm run dev        # http://localhost:5173/
npm run typecheck  # tsc --noEmit，strict + noUnusedLocals/Parameters
npm run build      # typecheck + vite build → dist/
npm run sim        # 无头战斗模拟，胜率/回合回归表（重要：改数值必跑）
```

**调试入口**：浏览器控制台 `window.game` 是 Phaser.Game 实例，常用：
```js
game.scene.getScenes(true).map(s => s.scene.key)   // 当前活跃场景
const s = game.scene.getScene('Battle')
s.battleState        // 战斗状态
s.allEvents          // 累计事件（含 History）
s.commandBar         // 指令窗
```

**测试约定**（见 `AGENTS.md`）：生产级代码，禁止 demo 代码、禁止画面模糊；需求冲突/不合理时向用户确认；测试用 `npm run dev`，测完关闭服务。

## 3. 场景流转（当前真实状态）

```
Boot → Title → StageMap(世界地图)
                  │ 点关卡
                  ▼
              Dialogue(前置剧情) ──完成──┐
                  │（无关卡对话时跳过）    │
                  └──────────────────────┤
                                         ▼
                                      Battle
                                    ┌────┴────┐
                                 胜利        失败
                                    ▼          ▼
                      结算写档+回 StageMap   Result(结算页)
                      + 360×38 金币/经验      └→ 下一关: Dialogue→Battle
                        弹出提示(丁零音效)      └→ 再战: Battle
                      (无结算页、无胜利横幅)    └→ 地图: StageMap
```

- **Formation 场景已移除注册，战斗使用 `DEFAULT_FORMATION`**。
- **Dialogue** 通过 `nextScene` + `nextData` 透传跳转目标（现在是 `"Battle"`，仅传 `levelId`）。
- **胜利/失败**：`BattleScene.toResult()` 调用 `SessionService` 结算并回 `StageMap`，通过 toast 展示奖励；不经过存档写入。

## 4. 目录结构与职责

```
src/
  main.ts                 Phaser 启动配置；注册 7 个场景；暴露 window.game
  scenes/
    BootScene.ts          启动创建 Mock 会话并跳 Title
    TitleScene.ts         标题页「月下仙门」程序化背景 + 菜单
    StageMapScene.ts      世界地图「长安城」Q版明亮场景；关卡选择；胜利 toast；★大文件
    DialogueScene.ts      对话；点击/空格/回车推进；finish() 按 nextScene 跳转
    CharacterPanelInk.ts  人物/召唤兽属性面板（当前入口）
    BattleScene.ts        ★核心：战斗演出/交互/UI/结算，约 1470 行
    ResultScene.ts        失败结算页（胜利不再进入）
    CharacterPanel.ts     角色面板
    SettingsPanel.ts      设置弹层（音量/静音）
  systems/
    battle.ts             ★纯函数战斗引擎：buildUnits / createBattleState / stepRound / simulateBattle
    progression.ts        奖励、星级 calcStars、applyVictory 会话结算
    sessionService.ts     装备/宠物/背包/章节/胜负业务命令
  data/
    units.ts              ClassId/Element 类型、CLASSES 职业、PLAYER_UNITS 玩家单位、ELEMENT_CN
    skills.ts             技能表（效果列表数据驱动）、EffectTarget 选敌规则
    chapters.ts           ENEMY_DEFS、CHAPTERS 三关、enemyForLevel/findLevel/isLevelUnlocked
  state/
    session.ts            GameSessionState、Mock Fixture、SessionProvider、校验与装备汇总
    formation.ts          DIAG_CELLS、diagSlot、DEFAULT_FORMATION、placeUnit
  render/
    fx.ts                 ★特效基元库（见 §7）
    battleHud.ts          战斗 HUD：指令窗 makeCommandBar、铭牌、横幅、血条等
    painterly.ts/titleArt.ts/mapArt.ts/battleArt.ts/standee.ts/actor.ts  程序化美术与立绘装配
  audio/
    AudioManager.ts       ★音频门面：play(name)/hit/swing/bow/cast/ult/footstep/death/playBgm/bindScene
    sfx.ts                SfxName 联合类型 + 程序合成音效表（click/coin/chime/victory/...）
    synth.ts/bgm.ts/combat.ts/combatSamples.ts/hitDesign.ts  波形合成/BGM/战斗分层音效/CC0采样
scripts/
  sim-battle.ts           npm run sim 的入口
  calibrate.ts            关卡敌人 hpScale/atkScale 二分校准（手动）
  cutout.py              立绘抠图/头像烘焙
public/assets/
  units/                 角色立绘 PNG
  sfx/combat/            19 个 CC0 战斗采样（来源见 SOURCES.md）
docs/design.md           原始完整策划案（部分已过时）
```

## 5. 战斗系统核心（systems/battle.ts）

**纯函数引擎**，与渲染完全解耦。UI 把玩家操作转成 `PlayerAction` 交给 `stepRound`，拿到 `BattleEvent[]` 后逐条演出。

### 5.1 关键类型

```ts
type PlayerAction =
  | { kind: "skill"; skillId: string; targetUid?: string }
  | { kind: "attack"; targetUid?: string }   // 不带 targetUid = 引擎随机选目标
  | { kind: "potion" }
  | { kind: "flee" };

interface BattleState {
  units: UnitRuntime[]; rng: BattleRng; round: number;
  winner: Side | null; maxRounds: number; potions: number;
}
```

**BattleEvent 联合类型**：`round / turn / fizzle / skill / damage / mastery / mp / heal / defend / guard / debuff / rage(保留兼容,引擎不再产) / death / flee / end`。
- `fizzle` 字段：`uid`、`reason?`（`mp/unlearned/invalid`），本回合放弃行动，不耗蓝、不攻击、不涨熟练。
- `damage` 字段：`uid`(受击者)、`attacker`、`amount`、`crit`、`missed`、`hpAfter`、`dead`、`advantage`(五行克制)、`element`、`frenzy?`(法术狂暴)。
- `mastery` 字段：`uid`、`skillId`、`value`，成功施放玄剑娥法术后增长 1 点并同步内存会话。
- UI 不直接改引擎状态，只消费事件；`attacker` 字段用于战报统计。

### 5.2 引擎要点

- **确定性**：`makeRng(seed)` 种子随机，同 seed 可复现（sim 有断言）。
- **规则**：技能效果由 `skills.ts` 的 `EffectTarget` 驱动；指定主目标时，群法其余目标按速度降序。玄剑娥仙法目标数由 `spellTargetCount(spell, mastery)` 按官网阶数阈值计算；其他群体技能使用 `SkillDef.maxTargets`（缺省 5）。
- **五行克制**：使用五元素分布的连续修正，`advantage` 计入伤害，但**战斗 UI 已全局不显示"相克"飘字**（伤害照常）。
- **无怒气**：绝技/怒气是历史遗留字段，引擎已不产生 rage，不再自动放绝技。
- **法术必中**：按 `damageType === "magic"`/技能效果判定，不依赖 `mpCost`；不可被躲闪（`resolveAttack` 的 `noDodge`）。普攻与物理技能照旧按命中-躲闪判定。必中分支仍消费 1 次 rng 保持同 seed 可复现。
- **敌人 AI**：关卡 `data/chapters.ts` 当前所有敌人仍只普攻；引擎启用敌方法术时，AI 会检查 MP 并扣除 `spellMpCost`，蓝量不足自动普攻。
- **法力**：玄剑娥仙法按 `spellMpCost(spell, mastery)` 动态耗蓝；其他法术使用固定 `mpCost`。已移除自然回蓝，MP 只靠道具恢复；蓝药回 40。
- **逃跑**：`flee` 成功率固定 86%；成功 `winner="enemy"` 退出，失败消耗本回合出手。
- **autoPlayerCommands**：仅 sim 使用。玄剑娥在已学习、MP 足够且经典版历史基础伤害 > 1 的最高阶法术中等价轮换，避免只培养水系；0 级或无可用法术时普攻，不会用 flee。

### 5.3 玄剑娥15技能（数据驱动）

`src/data/skills.ts` 的 `LINGER_SPELL_IDS` 定义火/雷/水各 5 个技能，菜单与战斗共用 `lingerSpells()`。名称与定位来自大话西游2官网/官方百科，完整技能表、来源与待核实事项见 `README.md` 第五节。

| 系别 | 一阶 | 二阶 | 三阶 | 四阶 | 五阶 |
|---|---|---|---|---|---|
| 火 | 地狱烈火 | 天雷怒火 | 三味真火 | 烈火骄阳 | 九阴纯火 |
| 雷 | 雷霆霹雳 | 日照光华 | 雷神怒击 | 电闪雷鸣 | 天诛地灭 |
| 水 | 龙卷雨击 | 龙腾水溅 | 龙啸九天 | 蛟龙出海 | 九龙冰封 |

- 一/二/四阶单体；三阶初始 2 目标，熟练 720/5215/16610 增至 3/4/5；五阶初始 3 目标，熟练 558/5621 增至 4/5。0 转熟练上限 10000。
- 初始仅三系一阶熟练 1；项目用“前一阶熟练 100”替代尚未实现的官方称谓任务链，该阈值不是官方规则。
- 玄剑娥基础伤害使用 `classicReferenceSpellBaseDamage(level, tier, mastery)`，属于经典版历史参考而非官网现行公式；0 级为 0，最终伤害由官方最低 1 点规则兜底。禁止恢复 `159.4 × level` 或自创逐技能倍率。
- 2026 官方结算链：基础伤害 → 忽视/抗性 → 强法 → 固定法伤/法防 → 五行克 → 强力克 → 法术狂暴 → 其他，最终向下取整且最低 1。物理暴击不能替代法术狂暴。
- 雷法使用 `element="metal"`，伤害结算读取 `resistances.thunder`（抗雷）。

## 6. BattleScene 交互与演出（★改动最频繁）

### 6.1 回合流程

```
playIntro → beginSelection()  [phase=select]
  ├─ 启动 30 秒倒计时（顶部"⏱ 倒计时 Ns"，最后5秒变红，超时自动普攻）
  ├─ 玩家操作：点右侧指令窗 或 直接点敌人普攻 或 Alt+A/Alt+S 快捷键
  └─ submitCommands() [phase=play] → 停倒计时、逐事件演出 → playNext()
       → 回合结束 → beginSelection() 或 finishBattle()
```

### 6.2 指令窗（`makeCommandBar` in battleHud.ts）

- 右侧竖排面板，四按钮**横排文字**：攻击/法术/道具/逃跑（12px）。
- 点法术/道具 → **屏幕中上 (x 居中, y=96) 半透明列表**（宽 380），选后整窗 `setVisible(false)` 隐藏，Esc 取消恢复。
- **按钮和条目一律用 `zone.on('pointerdown')`，禁止 `once`**——否则隐藏再恢复后监听丢失，无法重选（曾踩坑）。
- 深度层级（重要）：敌人点击区 depth=20 < 指令窗 55 < 选目标区 58；故选择阶段点敌人=普攻，选法术后点敌人由目标区接管走技能，互不干扰。

### 6.3 快捷键

- **Option/Alt + A**：为当前单位下达普攻指令（`commitUnitAction({kind:'attack'})`）；不指定目标时由引擎随机选取，其他单位继续下令后统一提交。
- **Option/Alt + S**：释放默认法术 = `lastSpellByUnit`（上次用的法术，初始取当前已学列表首项）。
- **Option/Alt + W**：打开法术二级列表。
- 在 `create()` 注册 `keydown-A/S/W`，检查 `e.altKey && phase==='select'`，并 `preventDefault()` 阻止浏览器菜单。

### 6.4 倒计时

- `TURN_TIMEOUT_SEC = 30`，`this.time.addEvent({delay:1000, repeat:29})` **真实时间**，独立于演出时长。
- 顶部 x=480,y=48 带底衬文本（padding 只留左右）；提交指令即 `stopCountdown()`；玄剑娥阵亡回合不启动。

### 6.5 点击敌人普攻

- `createView` 为每个敌人挂 `clickZone`（depth 20），回调检查 `phase==='select' && !awaitingTarget && alive` 后 `commitUnitAction({kind:'attack', targetUid})`。

### 6.6 特效接入（impactFx）

`impactFx(victim, prof, o)` 按 `o.skillId` 分支：
- 玄剑娥15法术 → `fx.spellImpact` 按技能播放火柱/火陨/日轮/阴焰、雷击/日光/天雷地裂、雨浪等矢量命中演出；暴击再叠 `impactBurst`。`jiaolongchuhai` 与 `longtengshuijian` 在命中前对所有伤害目标并行播放 `fx.jiaolongImpact`，每个目标都有完整蛟龙破水演出
- `jiulongbingfeng` → 由 **ThreeFxLayer** 统一呈现（impactFx 直接 return，不再叠 Phaser 特效）；施法段 `getThreeFx().play(caster, targets)` + `await delay(THREE_FX_IMPACT_MS)` 等冰冻长出后结算伤害
- 其他 → 按 `prof.kind`（slash/wave/claw/crack/pierce）走通用特效

`prof` 由 `SKILL_PROFILE` → `CLASS_PROFILE`（按职业）→ `YAO_PROFILE` 回退。`stepRound` 前先深拷贝运行时到 `playbackUnits`，回放使用回合初快照，回放结束后才同步引擎最终状态，避免单位本回合后续死亡导致其技能起手/弹道被提前跳过。

### 6.7 胜利结算（toResult）

`finishBattle` 设置 `phase=end`；逃跑直接回世界地图且不发奖励，其余交给 `toResult`。胜利通过 `sessionService.applyVictory` 提交会话后回地图提示，失败通过 `applyDefeat` 发安慰银两；不再调用旧 `saveSave` 或独立结算场景。

## 7. 特效与音频

### 7.1 fx.ts（FxLayer）

程序化特效库，构造 `new FxLayer(scene, speedFn, depthBase)`，BattleScene 里通过 `get fx()` 懒加载。
方法：`slashArc / impact / critBurst / shockwave / dust / crack / claw / speedLines / afterimage / hitFlash / castAura / embers / arrow / orb / beam / wave / screenFlash / skillPop / chargeAura / slashSweep / impactBurst / spellSingle / frostImpact / spellAll`。

**Three.js 特效叠层** `render/threeFx.ts`：九龙冰封专用。Phaser 单 canvas 之上叠一张透明 WebGL canvas（懒创建、Scale.FIT 下用绝对定位铺满父容器、pointer-events:none），坐标为游戏逻辑 960×540。`ThreeFxLayer.play(caster, targets)` 播放；由 BattleScene.`update(time,delta)` 按 `delta` 驱动 `update()/render()`，播完自动 display:none；SHUTDOWN 时 destroy。粒子池 GPU Points（水滴/碎冰两 shader 分支），冰封罩 shader 用 `uRise` 自下而上长 + 地面冰锥 + 裂纹。依赖 `three` + `@types/three`（npm）。独立原型见 `prototypes/canglang-three/` 与 `prototypes/canglang-fx/`。

**统一掉血飘字** `render/damageFloats.ts`：所有单位/技能共用一套 DOM 飘字层（z-index 6，浮在 Three 特效之上），不再按技能分流、不再有 Phaser Text 飘字。`DamageFloats.spawn(x,y,amount,crit)` 生成，`update(dt)` 推进。由 BattleScene.`update(time,delta)` 用 `delta` 驱动；Phaser `scene.pause()` 时 update 不跑，飘字自动暂停。`BattleScene.floatDamage()` 是唯一入口。`clear()` 在 init 调用、`destroy()` 在 SHUTDOWN 调用。

**Phaser 4 API 坑**：
- 画多边形用 `graphics.fillPoints([new Phaser.Math.Vector2(x,y), ...], true)`；`Phaser.Geom.Point` 不存在，普通 `{x,y}` 也不行。
- 给 nodes 的 `x` 做 `onUpdate` 赋值时，不要再叠加无限 `repeat:-1` 的 yoyo tween（冲突 + 对象销毁后残留）。

### 7.2 音频

`audio` 是 `AudioManager` 单例（`import { audio } from "../audio/AudioManager"`）。
- `audio.play(name)` 播放 UI 音效；SfxName 见 `sfx.ts`：`click/hover/page/whoosh/hit/crit/ult/death/round/rageReady/coin/levelup/victory/defeat/star/chime/stamp`。
- `chime` = 磬声"丁零"，胜利 toast 弹出时用。
- 战斗打击音：`audio.hit/swing/bow/cast/ult/death/footstep`（含 CC0 采样 + 程序化分层）。
- `play()` 内部 try-catch + 静音判断，缺音频上下文不阻塞游戏。

## 8. 数据层约定

- **关卡**：`chapters.ts` 的 `CHAPTERS`，id 形如 `1-1`；敌人由 `ENEMY_DEFS` 基础属性 × `level.hpScale/atkScale` 缩放（`enemyForLevel`）。
  - ⚠️ 血量校准敏感：曾把 `yaojun` 113→1130、`yaojiang` 556→5560（多打一个 0）导致胜率崩盘。**改敌人血量务必跑 `npm run sim`**。
- **星级**：通关 1 星 + 无人阵亡 +1 + ≤20 回合 +1。
- **技能**：`skills.ts` 数据驱动，`effects` 数组支持 damage/buff/debuff，`target` 决定选敌。
- **单位属性**：`units.ts` 的 `playerStatsAt(classId, level)` 按等级成长。

## 9. 验证流程（每次改动必做）

```bash
npm run typecheck   # 类型
npm run sim         # 数值回归：三关胜率应 100% / 100% / 72%（60-75% 区间）
npm run build       # 构建
```

**当前基准**：1-1 100%、1-2 100%、1-3 100%（敌人改只普攻后 boss 变简单，用户确认保留、后续加困难关卡；达标 2/3）；平均绝技 0（已取消怒气）；暴击 ~10%、躲闪 ~10%（仅普攻/物理技能，法术必中）、五行克制生效、法力事件正常、同 seed 可复现。

**实机验证**：`npm run dev` 后用浏览器自动化（agent-browser）进入场景，通过 `window.game` 直接操作；改动后 HMR 会让进行中的战斗状态错乱，需刷新重进。测完关闭服务。

## 10. 常见修改指引

| 需求 | 位置 |
|---|---|
| 改技能数值/耗蓝/效果 | `data/skills.ts` + `BattleScene.beginSelection()` 的菜单文案/detail |
| 加法术特效 | `render/fx.ts` 加方法 → `BattleScene.impactFx` 按 skillId 分支 |
| 改敌人属性/关卡 | `data/chapters.ts`（改血量必跑 sim） |
| 改战斗 UI/交互 | `render/battleHud.ts`（指令窗/横幅/铭牌）+ `BattleScene` 对应回调 |
| 改进度/奖励 | `systems/progression.ts` |
| 改会话结构 | `state/session.ts`（Mock Fixture + `validateSession`），写操作统一放 `systems/sessionService.ts` |
| 加音效 | `audio/sfx.ts` 加 SfxName + 合成表 → `audio.play('新名字')` |
| 改场景流转 | 各 `scene.start(...)` 调用点（见 §3 流转图） |
