import Phaser from "phaser";
import { findLevel } from "../data/chapters";
import { type ClassId } from "../data/units";
import { sessionProvider, type GameSessionState } from "../state/session";
import { formationForSession, type FormationSlot } from "../state/formation";
import { ThreeFxLayer } from "../render/threeFx";
import { getSpellSeqFx } from "../render/spellSeqFx";
import { getDbCastLayer } from "../render/dbCastLayer";
import { DamageFloats } from "../render/damageFloats";
import {
  type BattleEvent,
  type BattleCommands,
  type BattleState,
  type EnemyCatalog,
  type PlayerAction,
  type PlayerSlot,
  type UnitRuntime,
} from "../systems/battle";
import { audio } from "../audio/AudioManager";
import { type HitRect } from "../render/standee";
import { FxLayer } from "../render/fx";
import { applyCameraViewport, setBattleViewport } from "../render/quality";
import { ensureBattleTextures, paintBattleStage } from "../render/battleArt";
import {
  type CombatantHud,
  type CommandBar,
  type CommandMenuEntry,
} from "../render/battleHud";
import { type CharacterPanelInkHandle } from "./CharacterPanelInk";

import { getDamageFloats, getThreeFx, playIntro, syncInitialStats, createView } from "./battle/battleViews";
import { rotateNeidanArrays, refreshBattleHud, refreshTeamPlates, drawBars, trailHp, speed, delay, hitStop, profileFor } from "./battle/battleRuntime";
import { livingPlayers, selectedUnit, spellsForActor, masteryFor, spellEntries, itemEntries, rebuildCommandBar, hitRectOf, viewAtPointer, openCharacterPanel, hasOpenCharacterPanel, closeCharacterPanels, selectUnit, commitUnitAction } from "./battle/battleCommands";
import { submitCommands, capturePlaybackState, applyPlaybackState, syncBattleState, startCountdown, stopCountdown, beginSelection, onCommandPick, beginTargeting, commitTarget, cancelTargeting, clearTargeting } from "./battle/battleSelection";
import { syncStatusEvent, windup, impactFx, tweenPos, flash, floatDamage, floatHeal, floatStatus, death, pushLog } from "./battle/battleHitFx";
import { playGroup } from "./battle/battlePlayback";
import { playNext } from "./battle/battleTurn";
import { toResult, finishBattle } from "./battle/battleResult";
import { buildBattleEngine, spawnPlayerViews, spawnEnemyViews, bindBattlePointer, setupBattleHud, bindBattleHotkeys, startBattleIntro } from "./battle/battleSetup";
import { prefersReducedMotion, type BattleData, type FxProfile, type UnitView } from "./battle/battleDefs";

export interface BattleScene {
  getDamageFloats(): DamageFloats;
  getThreeFx(): ThreeFxLayer;
  playIntro(chapterTitle: string, levelName: string): Promise<void>;
  syncInitialStats(
    players: PlayerSlot[],
    enemies: Array<{ unitId: string; row: number; col: number }>,
    catalog: EnemyCatalog,
    seed: number,
  ): void;
  createView(
    rt: UnitRuntime,
    color: number,
    origin: { x: number; y: number },
    row: number,
    col: number,
    isEnemy: boolean,
    bodyScale?: number,
    memberIndex?: number,
    memberCount?: number,
    gridPos?: { x: number; y: number },
  ): UnitView;
  rotateNeidanArrays(round: number): void;
  refreshBattleHud(): void;
  refreshTeamPlates(activeUid?: string): void;
  drawBars(v: UnitView): void;
  trailHp(v: UnitView, beforePct: number): void;
  speed(): number;
  delay(ms: number): Promise<void>;
  hitStop(ms: number): Promise<void>;
  livingPlayers(): UnitRuntime[];
  selectedUnit(): UnitRuntime | null;
  spellsForActor(actor: UnitRuntime): import("../data/skills").SkillDef[];
  masteryFor(actor: UnitRuntime, skillId: string): number;
  spellEntries(actor: UnitRuntime): CommandMenuEntry[];
  itemEntries(actor: UnitRuntime): Array<{ id: string; label: string; detail: string; disabled: boolean }>;
  rebuildCommandBar(): void;
  hitRectOf(view: UnitView): HitRect;
  viewAtPointer(pointer: Phaser.Input.Pointer, filter?: (view: UnitView) => boolean): UnitView | null;
  openCharacterPanel(unitId: string): void;
  hasOpenCharacterPanel(): boolean;
  closeCharacterPanels(): void;
  selectUnit(uid: string): void;
  commitUnitAction(action: PlayerAction): void;
  submitCommands(): void;
  capturePlaybackState(): void;
  applyPlaybackState(): void;
  syncBattleState(): void;
  startCountdown(remainingMs?: number): void;
  stopCountdown(): void;
  beginSelection(): void;
  onCommandPick(id: string): void;
  beginTargeting(id: string, side: "enemy" | "player"): void;
  commitTarget(picked: string): void;
  cancelTargeting(): void;
  clearTargeting(): void;
  profileFor(skillId: string, classId?: ClassId): FxProfile;
  syncStatusEvent(event: Extract<BattleEvent, { t: "status" }>, hasControlApply?: boolean): void;
  playGroup(group: BattleEvent[]): Promise<void>;
  windup(v: UnitView, dir: number, amount: number): Promise<void>;
  impactFx(
    victim: UnitView,
    prof: FxProfile,
    o: { dir: number; power: number; ult: boolean; crit: boolean; basic: boolean; ranged: boolean; tier: 0 | 1 | 2; skillId?: string },
  ): void;
  tweenPos(v: UnitView, x: number, y: number, ms: number): Promise<void>;
  flash(v: UnitView, recoil?: boolean): void;
  floatDamage(v: UnitView, amount: number, crit: boolean): void;
  floatHeal(v: UnitView, amount: number): void;
  floatStatus(v: UnitView, label: string, color?: string): void;
  death(v: UnitView): Promise<void>;
  pushLog(_msg: string): void;
  playNext(): void;
  toResult(winner: "player" | "enemy", rounds: number, playersAlive?: number): void;
  finishBattle(winner: "player" | "enemy", rounds: number): Promise<void>;
}

export class BattleScene extends Phaser.Scene {
  levelId = "";
  session!: GameSessionState;
  formation: FormationSlot[] = [];
  /** 实际参战玩家数（待机召唤兽不计入） */
  activePlayerCount = 0;
  views = new Map<string, UnitView>();
  battleEvents: BattleEvent[] = [];
  playbackUnits = new Map<string, UnitRuntime>();
  eventIndex = 0;
  roundText!: Phaser.GameObjects.Text;
  heroHud: CombatantHud | null = null;
  petHud: CombatantHud | null = null;
  restoredPetIds = new Set<string>();
  running = false;
  /** 逐回合战斗状态（手动回合制） */
  battleState!: BattleState;
  allEvents: BattleEvent[] = [];
  /** 玩家选择阶段：select=等玩家选技能, play=回放中, end=已结束 */
  phase: "select" | "play" | "end" = "select";
  commandBar: CommandBar | null = null;
  lastSpellByUnit: Record<string, string> = {};
  /** 当前下达指令的我方单位；每个存活单位在本回合分别下令。 */
  selectedUnitUid: string | null = null;
  commands: BattleCommands = {};
  awaitingTarget: { id: string; side: "enemy" | "player" } | null = null;
  /** 选目标时的合法目标过滤（保护排除自身、道具只针对缺血/蓝单位等） */
  targetFilter: ((view: UnitView) => boolean) | null = null;
  targetEscHandler: ((event: KeyboardEvent) => void) | null = null;
  targetGeneration = 0;
  /** 回合倒计时：选择阶段 30 秒，超时自动普攻（用真实时间戳，浏览器最小化也继续走） */
  countdownText: Phaser.GameObjects.Text | null = null;
  countdownTimer: number | null = null; // setInterval id（非 Phaser 时钟）
  countdownDeadline = 0; // Date.now() 绝对截止时刻
  /** 沧浪诀 Three.js 特效叠层（懒初始化，仅施法时可见） */
  threeFx: ThreeFxLayer | null = null;
  /** 统一的掉血飘字层（DOM 顶层，由 update 按倍速驱动） */
  damageFloats: DamageFloats | null = null;
  quitting = false;
  lifecycleGeneration = 0;
  /** 逃跑成功标记：结算时跳过结算页直接回地图 */
  fled = false;
  characterPanels = new Map<string, CharacterPanelInkHandle>();
  pausedCountdownRemainingMs: number | null = null;
  dim!: Phaser.GameObjects.Image;

  constructor() {
    super("Battle");
  }

  init(data: BattleData): void {
    this.lifecycleGeneration += 1;
    this.levelId = data.levelId;
    this.session = sessionProvider.start();
    this.formation = data.formation?.length ? data.formation : formationForSession(this.session);
    this.views.clear();
    this.heroHud = null;
    this.petHud = null;
    this.restoredPetIds.clear();
    this.battleEvents = [];
    this.allEvents = [];
    this.eventIndex = 0;
    this.running = false;
    this.quitting = false;
    this.fled = false;
    this.phase = "select";
    this.commandBar = null;
    this.selectedUnitUid = null;
    this.commands = {};
    this.lastSpellByUnit = {};
    this.awaitingTarget = null;
    this.targetFilter = null;
    this.targetEscHandler = null;
    this.targetGeneration = 0;
    this.stopCountdown();
    this.countdownDeadline = 0;
    this.threeFx?.stop();
    getSpellSeqFx().stop();
    this.damageFloats?.clear();
  }

  create(): void {
    // 战斗切到 800×600（4:3 官方大界面），退出战斗时恢复宽屏视口
    setBattleViewport(true);
    applyCameraViewport(this.cameras.main);
    // 玄剑娥施法骨骼层：进入战斗即开始加载资源，播完后由动画回调恢复立绘
    void getDbCastLayer().init();
    // 进入战斗必隐藏世界地图的聊天输入框（跨场景残留防护）
    const chat = document.getElementById("chat-input");
    if (chat) chat.style.display = "none";
    const found = findLevel(this.levelId);
    if (!found) {
      this.scene.start("StageMap", {});
      return;
    }
    const { chapter, level } = found;
    audio.playBgm("battle");
    audio.bindScene(this);
    // 场景关闭（切地图/结算/重开）时隐藏并释放 Three 特效叠层
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setBattleViewport(false);
      this.lifecycleGeneration += 1;
      this.stopCountdown();
      this.closeCharacterPanels();
      this.game.canvas.style.cursor = "default";
      this.threeFx?.destroy();
      this.threeFx = null;
      // 序列帧特效层与资源跨场景复用，只停不销毁
      getSpellSeqFx().stop();
      this.damageFloats?.destroy();
      this.damageFloats = null;
      // 停止骨骼待机/施法，层与资源跨场景复用，不销毁单例
      getDbCastLayer().finish();
    });
    ensureBattleTextures(this, chapter.id);
    paintBattleStage(this, { chapterId: chapter.id, reducedMotion: prefersReducedMotion() });


    const battleSetup = buildBattleEngine(this, level);
    spawnPlayerViews(this, battleSetup.activeFormation);
    spawnEnemyViews(this, level);
    bindBattlePointer(this);
    setupBattleHud(this, chapter, level, battleSetup.activeFormation);
    this.syncInitialStats(battleSetup.players, battleSetup.enemies, battleSetup.catalog, battleSetup.seed);
    bindBattleHotkeys(this);
    startBattleIntro(this, chapter, level);
  }

  /** 每帧驱动特效与飘字；delta 按游戏速度缩放，场景暂停时 update 不跑，两者同步暂停 */
  update(_time: number, delta: number): void {
    const scaled = Math.min(delta, 50) * this.speed();
    this.threeFx?.syncCamera(this.cameras.main);
    this.damageFloats?.syncCamera(this.cameras.main);
    getDbCastLayer().syncCamera(this.cameras.main);
    getSpellSeqFx().syncCamera(this.cameras.main);
    // 骨骼角色没有 Phaser body，需按每帧站位更新 Pixi 层锚点
    for (const v of this.views.values()) v.rig?.syncDbCast();
    if (this.threeFx?.active) {
      this.threeFx.update(scaled);
      this.threeFx.render();
    }
    if (getSpellSeqFx().active) {
      getSpellSeqFx().update(scaled);
      getSpellSeqFx().render();
    }
    this.damageFloats?.update(scaled);
  }

  // ---------- 事件回放 ----------


  fxLayer?: FxLayer;

  get fx(): FxLayer {
    this.fxLayer ??= new FxLayer(this, () => this.speed(), 60);
    return this.fxLayer;
  }



}


/**
 * 把 battle/ 下的纯函数挂到场景原型上：调用 this.drawBars(...) 时自动把场景实例作为首参传入，
 * 既保留原 BattleScene 方法调用面，又让各职责模块保持为可独立测试的纯函数。
 */
const sceneMethods: Record<string, (scene: BattleScene, ...args: never[]) => unknown> = {
  getDamageFloats, getThreeFx, playIntro, syncInitialStats, createView, rotateNeidanArrays, refreshBattleHud, refreshTeamPlates, drawBars, trailHp, speed, delay, hitStop, livingPlayers, selectedUnit, spellsForActor, masteryFor, spellEntries, itemEntries, rebuildCommandBar, hitRectOf, viewAtPointer, openCharacterPanel, hasOpenCharacterPanel, closeCharacterPanels, selectUnit, commitUnitAction, submitCommands, capturePlaybackState, applyPlaybackState, syncBattleState, startCountdown, stopCountdown, beginSelection, onCommandPick, beginTargeting, commitTarget, cancelTargeting, clearTargeting, profileFor, syncStatusEvent, playGroup, windup, impactFx, tweenPos, flash, floatDamage, floatHeal, floatStatus, death, pushLog, playNext, toResult, finishBattle,
};
for (const [name, fn] of Object.entries(sceneMethods)) {
  (BattleScene.prototype as unknown as Record<string, unknown>)[name] = function (this: BattleScene, ...args: unknown[]) {
    return fn(this, ...(args as never[]));
  };
}
