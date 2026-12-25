import Phaser from "phaser";
import { enemyForLevel, findLevel } from "../data/chapters";
import { CLASSES, HERO_ELEMENTS, HERO_RESISTANCES, PLAYER_UNITS, expToNext, type ClassId } from "../data/units";
import { aggregateNeidans } from "../data/neidans";
import {
  SKILLS, learnedSpellsForUnit, masteryCapForClass,
  petSpellsForLevel, spellMpCost, spellTargetCount,
} from "../data/skills";
import { itemById } from "../data/items";
import { cloneBag, equipmentLoadout, sessionProvider, type GameSessionState } from "../state/session";
import { battleVitalSnapshots, sessionService } from "../systems/sessionService";
import { formationForSession, diagSlot, slotForCount, type FormationSlot } from "../state/formation";
import { calcStars, consolationGold, rewardFor } from "../systems/progression";
import { ThreeFxLayer, THREE_FX_IMPACT_MS } from "../render/threeFx";
import { getSpellSeqFx, SPELL_FX_IMPACT_MS } from "../render/spellSeqFx";
import { getDbCastLayer } from "../render/dbCastLayer";
import { DamageFloats } from "../render/damageFloats";
import {
  buildUnits,
  createBattleState,
  stepRound,
  type BattleEvent,
  type BattleCommands,
  type BattleState,
  type EnemyCatalog,
  type PlayerAction,
  type PlayerSlot,
  type UnitRuntime,
} from "../systems/battle";
import { audio } from "../audio/AudioManager";
import { materialForUnit, type HitMaterial, type HitWeapon } from "../audio/combat";
import { standeeHitRect, unitAvatarKey, unitPortraitKey, type HitRect, type Standee } from "../render/standee";
import { FxLayer } from "../render/fx";
import { applyCameraViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH, setBattleViewport } from "../render/quality";
import { ActorRig, createActorRig } from "../render/actor";
import { SERIF } from "../render/titleArt";
import { addGroundPool, ensureBattleTextures, paintBattleStage, swashTexture } from "../render/battleArt";
import { NEIDAN_ARRAY_KEYS } from "../render/neidanArrayArt";
import {
  addHudBands,
  chineseNumber,
  drawUnitBars,
  makeChapterTag,
  makeCombatantHud,
  makeRoundMedallion,
  makeCommandBar,
  type CombatantHud,
  type CommandBar,
  type CommandMenuEntry,
  showRoundBanner,
  showUltBanner,
} from "../render/battleHud";
import { showToast } from "../render/toast";
import { openCharacterPanelInk, type CharacterPanelInkHandle } from "./CharacterPanelInk";

interface BattleData {
  levelId: string;
  /** 缺省用默认阵型（已移除布阵界面） */
  formation?: FormationSlot[];
}

const PLAYER_ORIGIN = { x: 720, y: 300 }; // 玩家在右
const ENEMY_ORIGIN = { x: 240, y: 300 }; // 敌人在左
/** 斜向 5 位站阵：双方统一沿 "/" 排布（30°），实际 3v3 占中间 3 位 */
const SLOT_X = 78;
const SLOT_Y = 45; // 斜率 45/78 ≈ 30°
/** 槽位沿 "/" 斜线排布：槽越大越靠右上；双方同向，仅区域中心不同 */
function slotPositionByIndex(
  origin: { x: number; y: number }, s: number,
): { x: number; y: number } {
  const x = origin.x + (s - 2) * SLOT_X;
  const y = origin.y - (s - 2) * SLOT_Y;
  return { x, y };
}

/**
 * 大话2 风格 10v10 两列斜阵：每方两列、每列 5 位，各沿"近垂直略右倾"的斜线排布。
 * 倾角按参考图绿色箭头：约 15°（相对垂直），即相邻位 x+18、y-70。
 * 我方（右）：人物列靠右、召唤兽列靠左（召唤兽在前/靠中央）；
 * 敌方（左）：人物列靠左、召唤兽列靠右（镜像，召唤兽同样靠中央）。
 * 同一 slot(0..4) 的人物与召唤兽横向并排一一对应；单人放中间 slot=2。
 *
 * slot 0=最后排(下方)，slot 4=最前排(上方)。
 */
const GRID_STEP_X = 18; // 列内相邻位的水平偏移（轻微右倾）
const GRID_STEP_Y = 70; // 列内相邻位的垂直间距（arctan(18/70)≈14.4°）
/** 立绘脚底在 root 容器内的 y 偏移（同时用于命中区换算） */
const FEET_Y = 30;

/** 各列基准中心（slot=2 位）。召唤兽列相对人物列朝战场中央偏移 100px */
const COL_BASE = {
  playerHero: { x: 720, y: 300 },
  playerPet: { x: 620, y: 300 },
  enemyHero: { x: 210, y: 300 },
  enemyPet: { x: 310, y: 300 },
};
function gridPosition(isEnemy: boolean, isPet: boolean, slot: number): { x: number; y: number } {
  const s = Phaser.Math.Clamp(slot, 0, 4) - 2; // -2..2，中间为 0
  const base = isEnemy ? (isPet ? COL_BASE.enemyPet : COL_BASE.enemyHero)
                       : (isPet ? COL_BASE.playerPet : COL_BASE.playerHero);
  return { x: base.x + s * GRID_STEP_X, y: base.y - s * GRID_STEP_Y };
}

/** 玩家选择回合的倒计时（真实秒），超时自动普攻 */
const TURN_TIMEOUT_SEC = 30;

/** 内丹法阵：圆形纹路整体逆时针流转，20 秒一圈 */
const NEIDAN_ARRAY_PERIOD_MS = 20000;
/** 法阵显示边长（压扁前），较旧版 150 缩小一倍 */
const NEIDAN_ARRAY_SIZE = 75;
/** 椭圆压扁比例：78/150，保持原观感 */
const NEIDAN_ARRAY_FLATTEN = 78 / 150;

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface FxProfile {
  color: number;
  css: string;
  kind: "slash" | "wave" | "claw" | "crack" | "pierce";
  heavy: boolean;
}

const CLASS_PROFILE: Record<ClassId, FxProfile> = {
  ren: { color: 0xe4c47f, css: "#ffe3a6", kind: "slash", heavy: false },
  mo: { color: 0xb983e6, css: "#dfb8ff", kind: "claw", heavy: true },
  xian: { color: 0x7fc8f0, css: "#b8e4ff", kind: "pierce", heavy: false },
  chongwu: { color: 0xd8ecf8, css: "#eaf6ff", kind: "claw", heavy: false },
};

const SKILL_PROFILE: Record<string, FxProfile> = {
  guanyunjian: { color: 0x9ff0b4, css: "#c9ffd8", kind: "pierce", heavy: true },
  yaozhua: { color: 0xc08cff, css: "#d9bcff", kind: "claw", heavy: false },
  bolan: { color: 0xc08cff, css: "#d9bcff", kind: "wave", heavy: false },
  lieci: { color: 0xb48cff, css: "#d0baff", kind: "pierce", heavy: false },
  shikuilei: { color: 0xb8a98f, css: "#d8ccb6", kind: "crack", heavy: true },
  yaojiang: { color: 0xff7a5c, css: "#ffb09a", kind: "slash", heavy: true },
  shilingbo: { color: 0xb066ff, css: "#d8b0ff", kind: "wave", heavy: true },
  shixinkuangluan: { color: 0xd9a7ff, css: "#ead0ff", kind: "wave", heavy: false },
  bairimian: { color: 0x8fc7e8, css: "#c8e7ff", kind: "wave", heavy: false },
  simianchuge: { color: 0xd7bb73, css: "#f4dfa7", kind: "pierce", heavy: false },
  qiankunjiesu: { color: 0x8fe0c0, css: "#c8ffe8", kind: "wave", heavy: false },
  moshenfushen: { color: 0xef8f68, css: "#ffc2a5", kind: "crack", heavy: true },
  yanluozhuiming: { color: 0x9e6bd4, css: "#d8b3ff", kind: "claw", heavy: true },
  diyuliehuo: { color: 0xff6b35, css: "#ffb08a", kind: "crack", heavy: true },
  tianleinuhuo: { color: 0xff8747, css: "#ffc09b", kind: "wave", heavy: false },
  sanweizhenhuo: { color: 0xffa53d, css: "#ffd39a", kind: "wave", heavy: false },
  liehuojiaoyang: { color: 0xffc45c, css: "#ffe4a3", kind: "pierce", heavy: true },
  jiuyinchunhuo: { color: 0xb94bff, css: "#e2b7ff", kind: "wave", heavy: true },
  leitingpili: { color: 0xb99aff, css: "#e0d2ff", kind: "pierce", heavy: true },
  rizhaoguanghua: { color: 0xffe6a3, css: "#fff4cf", kind: "pierce", heavy: false },
  leishennuji: { color: 0xc49bff, css: "#e8d7ff", kind: "crack", heavy: true },
  dianshanleiming: { color: 0x9db8ff, css: "#d5e1ff", kind: "pierce", heavy: false },
  tianzhudimie: { color: 0xf1eaff, css: "#ffffff", kind: "crack", heavy: true },
  longjuanyuji: { color: 0x69c8f0, css: "#bceeff", kind: "wave", heavy: false },
  longtengshuijian: { color: 0x76dcf4, css: "#c9f5ff", kind: "wave", heavy: true },
  longxiaojiusian: { color: 0x4da9e8, css: "#b5e5ff", kind: "wave", heavy: true },
  jiaolongchuhai: { color: 0x55cbe8, css: "#bff4ff", kind: "wave", heavy: true },
  jiulongbingfeng: { color: 0x8fdcff, css: "#d5f5ff", kind: "wave", heavy: true },
};

const YAO_PROFILE: FxProfile = { color: 0xc08cff, css: "#d9bcff", kind: "claw", heavy: false };
const CONTROL_LABELS = { chaos: "混乱", sleep: "昏睡", seal: "封印" } as const;
const BUFF_LABELS = { atk: "攻击", def: "防御", spd: "速度" } as const;

/** 技能 → 命中武器层，决定“剑入肉/钝器砸甲/爪撕/箭镞/灵法”的音色。 */
const WEAPON_BY_SKILL: Record<string, HitWeapon> = {
  guanyunjian: "arrow",
  yaozhua: "claw",
  bolan: "spirit",
  lieci: "spirit",
  shikuilei: "blunt",
  yaojiang: "blade",
  shilingbo: "spirit",
};

const WEAPON_BY_CLASS: Record<ClassId, HitWeapon> = {
  ren: "blade",
  mo: "blunt",
  xian: "spirit",
  chongwu: "claw",
};

function weaponFor(
  material: HitMaterial,
  skillId: string,
  classId: ClassId | undefined,
  ranged: boolean,
): HitWeapon {
  if (ranged) return "arrow";
  const bySkill = WEAPON_BY_SKILL[skillId];
  if (bySkill) return bySkill;
  if (classId) return WEAPON_BY_CLASS[classId];
  switch (material) {
    case "armor":
    case "stone":
    case "wood":
      return "blunt";
    case "spirit":
      return "spirit";
    case "blade":
      return "blade";
    default:
      return "claw";
  }
}

/** 单位 → 受击人声：男低/女高/妖低吼/石傀闷响/灵体尖啸。 */
const VOICE_BY_UNIT: Record<string, { voice: number; pitch: number }> = {
  xuanjiane: { voice: 0.5, pitch: 1.18 },
  jianxiake: { voice: 0.58, pitch: 0.96 },
  hutouguai: { voice: 0.72, pitch: 0.7 },
  yaojun: { voice: 0.55, pitch: 0.88 },
  langyao: { voice: 0.62, pitch: 0.8 },
  shituo: { voice: 0.28, pitch: 0.7 },
  hengpai: { voice: 0.58, pitch: 0.78 },
  lieguan: { voice: 0.55, pitch: 0.9 },
  diasha: { voice: 0.5, pitch: 1.06 },
  yaojiang: { voice: 0.72, pitch: 0.76 },
  yaojiang2: { voice: 0.7, pitch: 0.72 },
  shiwang: { voice: 0.55, pitch: 1.32 },
};

function voiceFor(defId: string, side: "player" | "enemy"): { voice: number; pitch: number } {
  return VOICE_BY_UNIT[defId] ?? (side === "player" ? { voice: 0.5, pitch: 1 } : { voice: 0.55, pitch: 0.86 });
}

interface UnitView {
  root: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Graphics;
  nameText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  /** 立绘（纹理缺失时为 null，回退程序化小人） */
  standee: Standee | null;
  /** 回退小人的受击闪光块 */
  flashRect: Phaser.GameObjects.Rectangle | null;
  runtime: UnitRuntime;
  rig: ActorRig | null;
  /** 血条延迟残影比例 */
  ghostPct: number;
  ghostTw?: Phaser.Tweens.Tween;
  homeX: number;
  homeY: number;
  /** 内丹法阵旋转体（圆形纹理；无内丹为 null） */
  neidanArray: Phaser.GameObjects.Image | null;
  /** 法阵外壳：把圆形旋转压扁成椭圆，使纹路沿椭圆流转 */
  neidanArrayRoot: Phaser.GameObjects.Container | null;
  /** 法阵流转补间（死亡时停止） */
  neidanTw?: Phaser.Tweens.Tween;
}

/** 战斗表现层：按序回放引擎事件（策划案 6.4/6.5 打击感与关键帧） */
export class BattleScene extends Phaser.Scene {
  private levelId = "";
  private session!: GameSessionState;
  private formation: FormationSlot[] = [];
  /** 实际参战玩家数（待机召唤兽不计入） */
  private activePlayerCount = 0;
  private views = new Map<string, UnitView>();
  private battleEvents: BattleEvent[] = [];
  private playbackUnits = new Map<string, UnitRuntime>();
  private eventIndex = 0;
  private roundText!: Phaser.GameObjects.Text;
  private heroHud: CombatantHud | null = null;
  private petHud: CombatantHud | null = null;
  private restoredPetIds = new Set<string>();
  private running = false;
  /** 逐回合战斗状态（手动回合制） */
  private battleState!: BattleState;
  private allEvents: BattleEvent[] = [];
  /** 玩家选择阶段：select=等玩家选技能, play=回放中, end=已结束 */
  private phase: "select" | "play" | "end" = "select";
  private commandBar: CommandBar | null = null;
  private lastSpellByUnit: Record<string, string> = {};
  /** 当前下达指令的我方单位；每个存活单位在本回合分别下令。 */
  private selectedUnitUid: string | null = null;
  private commands: BattleCommands = {};
  private awaitingTarget: { id: string; side: "enemy" | "player" } | null = null;
  /** 选目标时的合法目标过滤（保护排除自身、道具只针对缺血/蓝单位等） */
  private targetFilter: ((view: UnitView) => boolean) | null = null;
  private targetEscHandler: ((event: KeyboardEvent) => void) | null = null;
  private targetGeneration = 0;
  /** 回合倒计时：选择阶段 30 秒，超时自动普攻（用真实时间戳，浏览器最小化也继续走） */
  private countdownText: Phaser.GameObjects.Text | null = null;
  private countdownTimer: number | null = null; // setInterval id（非 Phaser 时钟）
  private countdownDeadline = 0; // Date.now() 绝对截止时刻
  /** 沧浪诀 Three.js 特效叠层（懒初始化，仅施法时可见） */
  private threeFx: ThreeFxLayer | null = null;
  /** 统一的掉血飘字层（DOM 顶层，由 update 按倍速驱动） */
  private damageFloats: DamageFloats | null = null;
  private quitting = false;
  private lifecycleGeneration = 0;
  /** 逃跑成功标记：结算时跳过结算页直接回地图 */
  private fled = false;
  private characterPanels = new Map<string, CharacterPanelInkHandle>();
  private pausedCountdownRemainingMs: number | null = null;
  private dim!: Phaser.GameObjects.Image;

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

    // ---- 构建引擎入参 ----
    const equip = equipmentLoadout(this.session);
    // 待机召唤兽不参与战斗
    const activeFormation = this.formation.filter((slot) => {
      const def = PLAYER_UNITS[slot.unitId];
      if (def?.classId === "chongwu") {
        return this.session.units.find((u) => u.unitId === slot.unitId)?.idle !== true;
      }
      return true;
    });
    this.activePlayerCount = activeFormation.length;
    const players = activeFormation.map((slot) => {
      const progress = this.session.units.find((u) => u.unitId === slot.unitId);
      return {
        unitId: slot.unitId,
        name: progress?.name,
        level: progress?.level ?? 0,
        attributes: progress?.attributes,
        spellMastery: progress?.spellMastery,
        hp: progress?.hp,
        mp: progress?.mp,
        row: slot.row,
        col: slot.col,
        equip,
        neidans: progress?.neidans,
      };
    });
    const enemies = level.enemies.map((e) => ({
      unitId: e.unitId,
      row: e.row,
      col: e.col,
    }));

    const catalog: EnemyCatalog = {
      get: (id) => enemyForLevel(level, id),
    };

    const seed = (Date.now() ^ (level.id.charCodeAt(2) << 16)) >>> 0;
    // 每关蓝药补满 3，战斗道具使用会话背包的独立快照
    this.battleState = createBattleState({ seed, players, enemies, bag: this.session.bag.slots, potions: 3 }, catalog);
    this.battleEvents = [];
    this.allEvents = [];

    // ---- 渲染单位（大话2 两列斜阵） ----
    // 人物与召唤兽各自按上阵顺序编号，同一编号占相同 slot → 两列并排一一对应
    const heroList = activeFormation.filter((s) => PLAYER_UNITS[s.unitId]?.classId !== "chongwu");
    const petList = activeFormation.filter((s) => PLAYER_UNITS[s.unitId]?.classId === "chongwu");
    for (const [pi, slot] of activeFormation.entries()) {
      const def = PLAYER_UNITS[slot.unitId];
      const progress = this.session.units.find((unit) => unit.unitId === slot.unitId);
      const cls = CLASSES[def.classId!];
      const isPet = def.classId === "chongwu";
      const idxInGroup = isPet ? petList.indexOf(slot) : heroList.indexOf(slot);
      // slot 铺开顺序：先中间(2)，再前(3)、后(1)、最前(4)、最后(0)
      const slotOrder = [2, 3, 1, 4, 0];
      const gridSlot = slotOrder[Math.min(idxInGroup, 4)];
      // 内丹汇总为纯函数：一次算完供技能与法阵两处使用
      const ndAgg = aggregateNeidans(progress?.neidans);
      const rt: UnitRuntime = {
        uid: `p_${slot.unitId}`,
        defId: slot.unitId,
        name: progress?.name?.trim() || def.name,
        side: "player",
        classId: def.classId,
        level: 0,
        row: slot.row,
        col: slot.col,
        hp: 1,
        maxHp: 1,
        atk: 0,
        def: 0,
        spd: 0,
        crit: 0,
        dodge: 0,
        hit: 0,
        mp: 0,
        maxMp: 0,
        element: cls.element,
        race: cls.race,
        elements: { ...HERO_ELEMENTS },
        spellMastery: {},
        spellIgnore: 0,
        spellPower: 0,
        spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
        spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
        spellDamage: 0,
        spellDefense: 0,
        spellCounter: {},
        spellFrenzy: 0,
        spellFrenzyDegree: 0.5,
        resistances: { ...HERO_RESISTANCES },
        rage: 0,
        attackSkillId: "attack",
        buffs: [],
        statuses: [],
        empowerHitTurns: 0,
        alive: true,
        neidanSkills: isPet ? ndAgg.skills : {},
        neidanRealms: isPet ? ndAgg.realms : [],
      };
      // HP 等显示值由 syncInitialStats 从引擎 buildUnits 同步
      this.views.set(rt.uid, this.createView(rt, cls.color, PLAYER_ORIGIN, slot.row, slot.col, false, 1, pi, activeFormation.length, gridPosition(false, isPet, gridSlot)));
    }
    for (const [ei, spawn] of level.enemies.entries()) {
      const def = enemyForLevel(level, spawn.unitId)!;
      const rt: UnitRuntime = {
        uid: `e_${spawn.unitId}_${spawn.row}${spawn.col}`,
        defId: spawn.unitId,
        name: def.name,
        side: "enemy",
        level: 0,
        row: spawn.row,
        col: spawn.col,
        hp: def.stats.hp,
        maxHp: def.stats.hp,
        atk: def.stats.atk,
        def: def.stats.def,
        spd: def.stats.spd,
        crit: def.crit ?? 0.05,
        dodge: def.dodge ?? 0.03,
        hit: def.hit ?? 0.9,
        mp: def.mp ?? 60,
        maxMp: def.mp ?? 60,
        element: def.element ?? "wood",
        race: "yao",
        elements: { metal: 0, wood: 0, water: 0, fire: 0, earth: 0, [def.element ?? "wood"]: 100 },
        spellMastery: {},
        spellIgnore: 0,
        spellPower: 0,
        spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
        spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
        spellDamage: 0,
        spellDefense: 0,
        spellCounter: {},
        spellFrenzy: 0,
        spellFrenzyDegree: 0.5,
        resistances: { ...def.resistances },
        rage: 0,
        isYaoguai: true,
        attackSkillId: def.attackSkillId ?? "attack",
        ultimateSkillId: def.ultimateSkillId,
        buffs: [],
        statuses: [],
        empowerHitTurns: 0,
        alive: true,
        neidanSkills: {},
        neidanRealms: [],
      };
      // 敌方两列：前 5 个在人物列(靠左)，第 6~10 个在第二列(靠中央)；各列按 30° 斜排
      const secondColumn = ei >= 5;
      const idxInCol = secondColumn ? ei - 5 : ei;
      const enemySlot = [2, 3, 1, 4, 0][Math.min(idxInCol, 4)];
      this.views.set(
        rt.uid,
        this.createView(rt, 0xb04a4a, ENEMY_ORIGIN, spawn.row, spawn.col, true, def.scale ?? 1, ei, level.enemies.length, gridPosition(true, secondColumn, enemySlot)),
      );
    }

    const battlefieldClickZone = this.add
      .zone(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .setOrigin(0)
      .setInteractive()
      .setDepth(54);
    battlefieldClickZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      if (pointer.rightButtonDown() || this.phase !== "select" || this.quitting
        || this.hasOpenCharacterPanel()) return;
      // 选目标阶段与快捷普攻共用形象区域判定，避免固定大矩形提前命中
      if (this.awaitingTarget) {
        const picked = this.viewAtPointer(pointer, this.targetFilter ?? undefined);
        if (picked) this.commitTarget(picked.runtime.uid);
        return;
      }
      const view = this.viewAtPointer(pointer);
      if (!view || view.runtime.uid === this.selectedUnitUid) return;
      const actor = this.selectedUnit();
      if (!actor) return;
      const control = actor.statuses.find((status) => status.duration > 0);
      if (control?.kind === "sleep") {
        showToast(this, "昏睡中只能使用补血道具", { duration: 1200 });
        return;
      }
      if (control) {
        showToast(this, control.kind === "chaos" ? "混乱中无法接受指令，将随机攻击其他单位" : "封印中无法行动", { duration: 1200 });
        return;
      }
      this.commitUnitAction({ kind: "attack", targetUid: view.runtime.uid });
    });
    battlefieldClickZone.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      const filter = this.awaitingTarget ? (this.targetFilter ?? undefined) : undefined;
      const clickable = this.phase === "select" && !this.quitting && !this.hasOpenCharacterPanel()
        && this.viewAtPointer(pointer, filter);
      this.game.canvas.style.cursor = clickable ? "pointer" : "default";
    });
    battlefieldClickZone.on("pointerout", () => {
      this.game.canvas.style.cursor = "default";
    });

    // ---- HUD：左侧召唤兽、右侧主角、中央题签与召唤兽下方回合数 ----
    addHudBands(this);
    makeChapterTag(this, chapter.title, level.name).setX(388);
    const medallion = makeRoundMedallion(this, 40, 94);
    this.roundText = medallion.text;
    this.roundText.setText("第 一 回合");

    const heroId = activeFormation.find((slot) => PLAYER_UNITS[slot.unitId]?.classId !== "chongwu")?.unitId;
    const petId = activeFormation.find((slot) => PLAYER_UNITS[slot.unitId]?.classId === "chongwu")?.unitId;
    for (const [side, unitId] of [["left", petId], ["right", heroId]] as const) {
      if (!unitId) continue;
      const def = PLAYER_UNITS[unitId];
      const progress = this.session.units.find((unit) => unit.unitId === unitId);
      const hud = makeCombatantHud(this, {
        side,
        avatarKey: unitAvatarKey(unitId),
        portraitKey: unitPortraitKey(unitId),
        fallbackChar: def.name.slice(0, 1),
        ringColor: CLASSES[def.classId!].color,
        expPct: progress ? Math.min(1, progress.exp / expToNext(progress.level)) : 0,
      });
      if (side === "left") this.petHud = hud;
      else this.heroHud = hud;
      const uid = `p_${unitId}`;
      const switchZone = this.add
        .zone(side === "left" ? 140 : 820, 32, 58, 58)
        .setInteractive({ useHandCursor: true })
        .setDepth(62);
      switchZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (!pointer.leftButtonDown()) return;
        this.selectUnit(uid);
        this.openCharacterPanel(unitId);
      });
      switchZone.on("pointerover", () => {
        if (this.phase === "select" && !this.awaitingTarget && this.selectedUnitUid !== uid) {
          this.game.canvas.style.cursor = "pointer";
        }
      });
      switchZone.on("pointerout", () => {
        this.game.canvas.style.cursor = "default";
      });
    }
    this.dim = this.add
      .image(480, 270, "b_dim")
      .setDisplaySize(960, 540)
      .setDepth(56)
      .setVisible(false);

    // 从引擎结果同步初始 HP/怒气（通过扫 damage 前的快照不可得，用 buildUnits 再跑一次拿初始状态）
    this.syncInitialStats(players, enemies, catalog, seed);

    // 快捷键：Option/Alt+A 普攻、Option/Alt+D 防御、Option/Alt+S 上次使用的法术、Option/Alt+W 打开法术列表
    // 注：macOS 的 Option 键在浏览器中即为 altKey，故 Alt/Option 共用同一判断
    this.input.keyboard?.on("keydown-A", (e: KeyboardEvent) => {
      if (e.altKey && !this.hasOpenCharacterPanel() && this.phase === "select" && !this.quitting) {
        e.preventDefault();
        this.commitUnitAction({ kind: "attack" });
      }
    });
    this.input.keyboard?.on("keydown-D", (e: KeyboardEvent) => {
      if (e.altKey && !this.hasOpenCharacterPanel() && this.phase === "select" && !this.quitting) {
        e.preventDefault();
        this.commitUnitAction({ kind: "defend" });
      }
    });
    this.input.keyboard?.on("keydown-S", (e: KeyboardEvent) => {
      if (e.altKey && !this.hasOpenCharacterPanel() && this.phase === "select" && !this.quitting) {
        e.preventDefault();
        const actor = this.selectedUnit();
        if (!actor) return;
        const spells = this.spellsForActor(actor);
        const spellId = this.lastSpellByUnit[actor.uid] ?? spells[0]?.id;
        if (!spellId) {
          showToast(this, "召唤兽10级掌握一阶法术", { duration: 1200 });
          return;
        }
        this.onCommandPick(spellId);
      }
    });
    // Alt/Option+W：打开法术二级列表（先恢复指令窗，确保菜单能弹出）
    this.input.keyboard?.on("keydown-W", (e: KeyboardEvent) => {
      if (e.altKey && !this.hasOpenCharacterPanel() && this.phase === "select" && !this.quitting) {
        e.preventDefault();
        if (!this.commandBar) return;
        this.commandBar.setVisible(true);
        this.commandBar.openSpellMenu();
      }
    });

    this.cameras.main.fadeIn(420, 4, 8, 14);
    const generation = this.lifecycleGeneration;
    void this.playIntro(chapter.title, level.name).then(async () => {
      if (generation !== this.lifecycleGeneration) return;
      this.running = true;
      const entries = [...this.views.values()].map((v, i) =>
        this.delay(i * 55).then(() => {
          if (generation !== this.lifecycleGeneration) return;
          if (v.runtime.alive) return v.rig?.enter(v.runtime.side === "player" ? -1 : 1);
          return undefined;
        }),
      );
      await Promise.all(entries);
      if (generation !== this.lifecycleGeneration) return;
      this.refreshTeamPlates();
      this.beginSelection();
    });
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

  /** 懒获取统一飘字层，挂在 Phaser canvas 的父容器上 */
  private getDamageFloats(): DamageFloats {
    if (!this.damageFloats) {
      const parent = this.game.canvas.parentElement ?? document.body;
      this.damageFloats = new DamageFloats(parent, 960, 540);
    }
    return this.damageFloats;
  }

  /** 懒获取 Three 特效叠层，挂在 Phaser canvas 的父容器上 */
  private getThreeFx(): ThreeFxLayer {
    if (!this.threeFx) {
      const parent = this.game.canvas.parentElement ?? document.body;
      this.threeFx = new ThreeFxLayer(parent);
    }
    return this.threeFx;
  }

  private async playIntro(chapterTitle: string, levelName: string): Promise<void> {
    const c = this.add.container(480, 248).setDepth(74).setAlpha(0);
    const swash = this.add.image(0, 0, swashTexture()).setDisplaySize(720, 220).setAlpha(0.82);
    const kicker = this.add
      .text(0, -76, "第 一 章", { fontFamily: SERIF, fontSize: "12px", color: "#b99a61" })
      .setOrigin(0.5);
    const title = this.add
      .text(0, -18, chapterTitle, { fontFamily: SERIF, fontSize: "40px", color: "#ece2c8" })
      .setOrigin(0.5)
      .setScale(0.94);
    const rule = this.add.rectangle(0, 24, 210, 1, 0xe8d9a0, 0.5);
    const sub = this.add
      .text(0, 48, levelName, { fontFamily: SERIF, fontSize: "14px", color: "#93a8ba" })
      .setOrigin(0.5);
    c.add([swash, kicker, title, rule, sub]);
    await new Promise<void>((resolve) => {
      this.tweens.add({
        targets: c,
        alpha: 1,
        duration: 380 / this.speed(),
        ease: "Cubic.easeOut",
        onComplete: () => resolve(),
      });
    });
    await this.delay(760);
    await new Promise<void>((resolve) => {
      this.tweens.add({
        targets: c,
        alpha: 0,
        duration: 340 / this.speed(),
        ease: "Cubic.easeIn",
        onComplete: () => {
          c.destroy();
          resolve();
        },
      });
    });
  }

  private syncInitialStats(
    players: PlayerSlot[],
    enemies: Array<{ unitId: string; row: number; col: number }>,
    catalog: EnemyCatalog,
    seed: number,
  ): void {
    const units = buildUnits({ seed, players, enemies }, catalog);
    for (const u of units) {
      const v = this.views.get(u.uid);
      if (v) {
        v.runtime = u;
        v.ghostPct = u.maxHp > 0 ? u.hp / u.maxHp : 0;
        v.hpBar.clear();
        this.drawBars(v);
        if (!u.alive) void this.death(v);
      }
    }
  }

  private createView(
    rt: UnitRuntime,
    color: number,
    origin: { x: number; y: number },
    row: number,
    col: number,
    isEnemy: boolean,
    bodyScale = 1,
    memberIndex?: number,
    memberCount?: number,
    gridPos?: { x: number; y: number },
  ): UnitView {
    // 大话2 两列阵型优先；否则回退旧斜排
    const pos = gridPos ?? (() => {
      const s = memberIndex !== undefined && memberCount !== undefined
        ? slotForCount(memberIndex, memberCount)
        : diagSlot(row, col);
      return slotPositionByIndex(origin, s);
    })();
    const x = pos.x;
    const y = pos.y;

    const root = this.add.container(x, y).setDepth(10 + Math.round(y / 10));

    const feetY = FEET_Y;
    // 前排(col0)稍大、后排稍小，强化斜排纵深
    const standeeHeight = ([108, 100, 92][col] ?? 100) * bodyScale;
    addGroundPool(this, x, y + feetY + 3, isEnemy ? 0x7080c0 : 0xffc07a, isEnemy ? 0.07 : 0.09);
    const rig = createActorRig(this, root, rt.defId, {
      height: standeeHeight,
      flipX: !isEnemy,
      feetY,
      speed: () => this.speed(),
    });
    const standee = rig?.standee ?? null;

    let flashRect: Phaser.GameObjects.Rectangle | null = null;
    if (!rig) {
      // ---- 回退：程序化小人 ----
      const body = this.add.graphics();
      body.fillStyle(color, 1);
      body.fillRoundedRect(-14, -6, 28, 34, 6);
      body.fillStyle(0xf0d8b0, 1);
      body.fillCircle(0, -18, 13);
      body.lineStyle(2, 0x0b0e14, 1);
      body.strokeCircle(0, -18, 13);
      body.lineStyle(3, 0xffffff, 0.85);
      if (!isEnemy) {
        body.lineBetween(16, -4, 26, -22);
      } else if (isEnemy) {
        body.lineStyle(3, 0x6a2030, 1);
        body.lineBetween(-16, -4, -26, -16);
      }
      root.add(body);

      flashRect = this.add
        .rectangle(0, 0, 40, 56, 0xffffff, 0)
        .setBlendMode(Phaser.BlendModes.ADD);
      root.add(flashRect);
    }

    const hpBar = this.add.graphics();
    // drawBars 条块占 y-47..y-31；+29 使其底边落在头顶上方 4px
    if (standee) hpBar.setY(feetY - standeeHeight + 29);
    root.add(hpBar);

    const nameText = this.add
      .text(0, feetY + 6, rt.name, {
        fontFamily: SERIF,
        fontSize: "12px",
        color: isEnemy ? "#dfb8b0" : "#d6e0ea",
      })
      .setOrigin(0.5)
      .setShadow(0, 1, "#000000", 3);
    root.add(nameText);

    const statusText = this.add
      .text(0, feetY + 23, "", {
        fontFamily: SERIF,
        fontSize: "10px",
        color: "#d8b8ff",
      })
      .setOrigin(0.5)
      .setShadow(0, 1, "#000000", 3);
    root.add(statusText);

    // 内丹法阵：圆形纹理先旋转，再由外层容器压扁成椭圆，纹路整体沿环流转（逆时针 20s/圈）
    let neidanArray: Phaser.GameObjects.Image | null = null;
    let neidanArrayRoot: Phaser.GameObjects.Container | null = null;
    let neidanTw: Phaser.Tweens.Tween | undefined;
    const firstRealm = rt.neidanRealms[0];
    if (firstRealm && NEIDAN_ARRAY_KEYS[firstRealm]) {
      // 外壳只做压扁：scaleY<1 把圆转成椭圆；旋转发生在内部 Image，轮廓不会歪斜
      neidanArrayRoot = this.add
        .container(x, y + feetY + -16)
        .setScale(1, NEIDAN_ARRAY_FLATTEN)
        .setDepth(9.6) // 脚下地面层：高于光池(9.5)、低于立绘 root(10+)，不遮挡角色
        .setAlpha(0.9);
      neidanArray = this.add
        .image(0, 0, NEIDAN_ARRAY_KEYS[firstRealm])
        .setDisplaySize(NEIDAN_ARRAY_SIZE, NEIDAN_ARRAY_SIZE); // 正方形纹理，压扁后为 SIZE×(SIZE*FLATTEN)
      neidanArrayRoot.add(neidanArray);
      neidanTw = this.tweens.add({
        targets: neidanArray,
        angle: -360, // 屏幕坐标 y 向下，负角度为逆时针
        duration: NEIDAN_ARRAY_PERIOD_MS,
        repeat: -1,
        ease: "Linear",
      });
    }

    const view: UnitView = {
      root,
      hpBar,
      nameText,
      statusText,
      standee,
      flashRect,
      runtime: rt,
      rig,
      ghostPct: 1,
      homeX: x,
      homeY: y,
      neidanArray,
      neidanArrayRoot,
      neidanTw,
    };
    this.drawBars(view);

    return view;
  }

  /** 每回合按界别轮换召唤兽脚下内丹法阵（官方：多内丹光环轮流展现） */
  private rotateNeidanArrays(round: number): void {
    for (const view of this.views.values()) {
      const arr = view.neidanArray;
      if (!arr) continue;
      const realms = view.runtime.neidanRealms;
      if (!realms.length) continue;
      const realm = realms[((round - 1) % realms.length + realms.length) % realms.length];
      const key = NEIDAN_ARRAY_KEYS[realm];
      if (key && this.textures.exists(key)) {
        arr.setTexture(key);
        // 旋转体沿用同一 tween，纹路切换不影响流转
        // 轻微脉冲提示切换
        this.tweens.add({ targets: arr, alpha: { from: 1, to: 0.9 }, duration: 420, ease: "Sine.easeOut" });
      }
    }
  }

  private refreshBattleHud(): void {
    const update = (hud: CombatantHud | null, pet: boolean): void => {
      if (!hud) return;
      const runtime = [...this.views.values()].find((view) =>
        view.runtime.side === "player" && (view.runtime.classId === "chongwu") === pet,
      )?.runtime;
      if (!runtime) return;
      const progress = this.session.units.find((unit) => unit.unitId === runtime.defId);
      const restored = pet && this.restoredPetIds.has(runtime.defId);
      hud.update({
        hp: restored ? progress!.hp : runtime.hp,
        maxHp: runtime.maxHp,
        mp: runtime.mp,
        maxMp: runtime.maxMp,
        alive: runtime.alive || restored,
      });
    };
    update(this.petHud, true);
    update(this.heroHud, false);
  }

  private refreshTeamPlates(activeUid = this.selectedUnitUid): void {
    for (const view of this.views.values()) {
      if (view.runtime.side !== "player") continue;
      const active = view.runtime.uid === activeUid && view.runtime.alive;
      view.nameText.setColor(active ? "#ffe9a0" : this.commands[view.runtime.uid] ? "#8fc79a" : "#d6e0ea");
    }
  }

  private drawBars(v: UnitView): void {
    const { runtime } = v;
    const labels = [
      ...runtime.statuses.map((status) => `${CONTROL_LABELS[status.kind]} ${status.duration}`),
      ...runtime.buffs.filter((buff) => buff.duration > 0).map((buff) =>
        `${BUFF_LABELS[buff.stat]}${buff.value >= 0 ? "+" : ""}${buff.value}% ${buff.duration}`,
      ),
    ];
    v.statusText.setText(labels.join(" · "));
    v.statusText.setColor(runtime.statuses.some((status) => status.kind === "seal") ? "#e8d9a0" : "#d8b8ff");
    const hpPct = Phaser.Math.Clamp(runtime.hp / runtime.maxHp, 0, 1);
    const mpPct = runtime.maxMp > 0 ? Phaser.Math.Clamp(runtime.mp / runtime.maxMp, 0, 1) : 0;
    drawUnitBars(v.hpBar, {
      hpPct,
      ghostPct: Math.max(hpPct, v.ghostPct),
      mpPct,
      side: runtime.side,
    });
    this.refreshBattleHud();
  }

  /** 先保留旧血量为残影，再让残影追上真实血量。 */
  private trailHp(v: UnitView, beforePct: number): void {
    v.ghostTw?.remove();
    v.ghostPct = beforePct;
    this.drawBars(v);
    const hpPct = Phaser.Math.Clamp(v.runtime.hp / v.runtime.maxHp, 0, 1);
    v.ghostTw = this.tweens.add({
      targets: v,
      ghostPct: hpPct,
      duration: 420 / this.speed(),
      ease: "Cubic.easeOut",
      onUpdate: () => this.drawBars(v),
      onComplete: () => {
        v.ghostPct = hpPct;
        this.drawBars(v);
      },
    });
  }

  // ---------- 事件回放 ----------

  private speed(): number {
    return 1;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.time.delayedCall(ms / this.speed(), () => resolve());
    });
  }

  /** 微顿帧：短暂冻结补间动画（不冻结计时器），强化打击顿挫感 */
  private async hitStop(ms: number): Promise<void> {
    if (ms <= 0) return;
    this.tweens.timeScale = 0.06;
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms / this.speed());
    });
    this.tweens.timeScale = 1;
  }

  private playNext(): void {
    if (!this.running) return;
    if (this.eventIndex >= this.battleEvents.length) {
      this.syncBattleState();
      // 一回合回放完毕且未分出胜负 → 回到玩家选择阶段
      if (this.phase === "play" && !this.battleState.winner) this.beginSelection();
      return;
    }

    // 按“回合”分组：turn .. 下一个 turn/end 之间的事件（skill 摘要在组尾，回放时先播）
    const ev = this.battleEvents[this.eventIndex];
    if (ev.t === "round") {
      // ev.round 是本回合结算后的序号（stepRound 已 +1），界面应显示"即将进行的下一回合"
      this.roundText.setText(`第 ${chineseNumber(ev.round + 1)} 回合`);
      audio.play("round");
      this.rotateNeidanArrays(ev.round);
      this.eventIndex += 1;
      void showRoundBanner(this, ev.round, this.speed()).then(() => this.playNext());
      return;
    }
    if (ev.t === "end") {
      this.eventIndex += 1;
      this.syncBattleState();
      void this.finishBattle(ev.winner, ev.rounds);
      return;
    }
    if (ev.t === "turn") {
      // 收集本组
      const group: BattleEvent[] = [];
      let i = this.eventIndex;
      while (i < this.battleEvents.length) {
        const e = this.battleEvents[i];
        if (e.t === "turn" || e.t === "round" || e.t === "end") {
          if (e.t !== "turn" || group.length > 0) break;
        }
        group.push(e);
        i += 1;
        if (e.t === "skill") break; // skill 为组尾
      }
      this.eventIndex = i;
      void this.playGroup(group).then(() => {
        this.time.delayedCall(80 / this.speed(), () => this.playNext());
      });
      return;
    }
    // 散落事件：回合末回蓝的 mp 事件不隶属任何 turn 组，在这里直接消费
    if (ev.t === "mp") {
      const v = this.views.get(ev.uid);
      if (v) {
        v.runtime.mp = ev.value;
        v.runtime.maxMp = ev.max;
        this.drawBars(v);
      }
      this.eventIndex += 1;
      this.playNext();
      return;
    }
    // 散落事件：回合末控制状态递减/解除（不隶属任何 turn 组），直接同步 UI 回合数
    if (ev.t === "status") {
      this.syncStatusEvent(ev);
      this.eventIndex += 1;
      this.playNext();
      return;
    }
    // 其余未消费事件直接跳过
    this.eventIndex += 1;
    this.playNext();
  }

  private livingPlayers(): UnitRuntime[] {
    return this.battleState.units.filter((u) => u.side === "player" && u.alive);
  }

  private selectedUnit(): UnitRuntime | null {
    return this.battleState.units.find((u) => u.uid === this.selectedUnitUid && u.alive) ?? null;
  }

  private spellsForActor(actor: UnitRuntime) {
    return actor.classId === "chongwu" ? petSpellsForLevel(actor.level) : learnedSpellsForUnit(actor.defId);
  }

  private masteryFor(actor: UnitRuntime, skillId: string): number {
    if (!actor.classId || actor.classId === "chongwu") return 1;
    return actor.spellMastery[skillId] ?? masteryCapForClass(actor.classId, actor.level);
  }

  private spellEntries(actor: UnitRuntime): CommandMenuEntry[] {
    if (actor.classId === "chongwu") {
      return petSpellsForLevel(actor.level).map((spell, index) => ({
        id: spell.id,
        label: spell.name,
        detail: `水系${["一", "二", "三", "四"][index]}阶 · 单体 · ${[10, 30, 50, 70][index]}级掌握 · 耗蓝${spell.mpCost}`,
        disabled: actor.mp < (spell.mpCost ?? 0),
        disabledReason: `法力不足：需要 ${spell.mpCost} 点，当前 ${actor.mp} 点`,
        element: spell.element ?? "water",
        category: "water",
        categoryLabel: "水",
      }));
    }
    return this.spellsForActor(actor).map((spell) => {
      const mastery = this.masteryFor(actor, spell.id);
      const cost = spellMpCost(spell, mastery);
      const sleeping = actor.statuses.some((status) => status.kind === "sleep");
      const targetCount = spellTargetCount(spell, mastery);
      const target = spell.targetRule === "allAllies" ? "友方" : targetCount > 1 ? `最多${targetCount}目标` : "单体";
      const duration = spell.controlMaxTurns ? ` · 最高${spell.controlMaxTurns}回合` : "";
      const tier = spell.spellTier ? `${spell.spellTier}阶` : spell.categoryLabel ?? "法术";
      const note = spell.verificationNote ? ` · ${spell.verificationNote}` : spell.controlNote ? ` · ${spell.controlNote}` : "";
      return {
        id: spell.id,
        label: spell.name,
        detail: `${tier} · ${target}${duration} · 熟练${mastery} · 耗蓝${cost}${note}`,
        disabled: sleeping || actor.mp < cost,
        disabledReason: sleeping
          ? "昏睡中不能施法，只能使用补血道具"
          : `法力不足：需要 ${cost} 点，当前 ${actor.mp} 点 · ${spell.verificationNote ?? ""}`,
        element: spell.element ?? (spell.category === "wind" ? "earth" : spell.category === "poison" ? "wood" : "water"),
        category: spell.category,
        categoryLabel: spell.categoryLabel,
      };
    });
  }

  private itemEntries(actor: UnitRuntime): Array<{ id: string; label: string; detail: string; disabled: boolean }> {
    const entries: Array<{ id: string; label: string; detail: string; disabled: boolean }> = [];
    const sleeping = actor.statuses.some((status) => status.kind === "sleep");
    entries.push({
      id: "potion",
      label: `蓝药（剩余 ${this.battleState.potions}）`,
      detail: "占用一回合 · 恢复 40 点法力",
      disabled: sleeping || this.battleState.potions <= 0 || actor.mp >= actor.maxMp,
    });
    const counts = new Map<string, number>();
    for (const slot of this.battleState.bag) {
      if (slot) counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.count);
    }
    for (const [itemId, count] of counts) {
      const item = itemById(itemId);
      if (!item?.use) continue;
      const usable = this.livingPlayers().some((unit) =>
        (!sleeping || (item.use?.hp ?? 0) > 0)
        && (item.id !== "pet_food" || unit.race === "beast")
        && ((item.use?.hp ?? 0) > 0 && unit.hp < unit.maxHp
          || (item.use?.mp ?? 0) > 0 && unit.mp < unit.maxMp),
      );
      entries.push({
        id: item.id,
        label: `${item.name}（${count}）`,
        detail: `${item.desc} · 占用一回合${item.id === "pet_food" ? " · 仅召唤兽" : ""}`,
        disabled: !usable,
      });
    }
    return entries;
  }

  private rebuildCommandBar(): void {
    const actor = this.selectedUnit();
    this.commandBar?.destroy();
    this.commandBar = null;
    if (!actor) return;
    const isPet = actor.classId === "chongwu";
    this.commandBar = makeCommandBar(
      this,
      {
        spell: () => this.spellEntries(actor),
        item: () => this.itemEntries(actor),
        spellEmpty: () => actor.classId === "chongwu" && actor.level < 10
          ? "召唤兽10级掌握一阶法术"
          : "暂无已掌握法术",
      },
      (id) => this.onCommandPick(id),
      55,
    );
    this.commandBar.setUnitKind(isPet);
    const itemCount = this.itemEntries(actor).reduce((sum, entry) => {
      if (entry.id === "potion") return sum + this.battleState.potions;
      return sum + this.battleState.bag.reduce((count, slot) => count + (slot?.itemId === entry.id ? slot.count : 0), 0);
    }, 0);
    this.commandBar.setState(itemCount);
    this.refreshTeamPlates(actor.uid);
  }

  /** 单位形象区域命中矩形：玄剑娥用骨骼包围盒，其余用立绘 alpha 紧致包围盒 */
  private hitRectOf(view: UnitView): HitRect {
    const db = view.rig?.usesDbCast ? getDbCastLayer().hitRect() : null;
    if (db) return db;
    return standeeHitRect(view.root.x, view.root.y, FEET_Y, view.standee, view.runtime.defId);
  }

  /** 按单位形象区域判定指针命中的单位；重叠时取归一化距离最近者 */
  private viewAtPointer(pointer: Phaser.Input.Pointer, filter?: (view: UnitView) => boolean): UnitView | null {
    let nearest: UnitView | null = null;
    let nearestScore = Number.POSITIVE_INFINITY;
    for (const view of this.views.values()) {
      if (!view.runtime.alive || (filter && !filter(view))) continue;
      const rect = this.hitRectOf(view);
      const dx = (pointer.worldX - rect.centerX) / rect.halfWidth;
      const dy = (pointer.worldY - rect.centerY) / rect.halfHeight;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
      const score = dx * dx + dy * dy;
      if (score < nearestScore) {
        nearest = view;
        nearestScore = score;
      }
    }
    return nearest;
  }

  private openCharacterPanel(unitId: string): void {
    if (this.phase === "play" || this.phase === "end" || this.quitting) return;
    const existing = this.characterPanels.get(unitId);
    if (existing) {
      existing.bringToFront();
      return;
    }
    if (!PLAYER_UNITS[unitId]) return;
    this.clearTargeting();
    this.awaitingTarget = null;
    this.commandBar?.setVisible(true);
    if (this.characterPanels.size === 0 && this.countdownTimer !== null) {
      this.pausedCountdownRemainingMs = Math.max(0, this.countdownDeadline - Date.now());
      this.stopCountdown();
    }
    const panel = openCharacterPanelInk(this, this.session, unitId, () => {
      this.characterPanels.delete(unitId);
      if (this.characterPanels.size === 0) {
        this.game.canvas.style.cursor = "default";
        const remainingMs = this.pausedCountdownRemainingMs;
        this.pausedCountdownRemainingMs = null;
        if (remainingMs !== null && this.phase === "select" && !this.quitting) this.startCountdown(remainingMs);
      }
    }, true);
    this.characterPanels.set(unitId, panel);
  }

  private hasOpenCharacterPanel(): boolean {
    return this.characterPanels.size > 0;
  }

  private closeCharacterPanels(): void {
    const panels = [...this.characterPanels.values()];
    this.characterPanels.clear();
    this.pausedCountdownRemainingMs = null;
    panels.forEach((panel) => panel.destroy());
  }

  private selectUnit(uid: string): void {
    if (this.phase !== "select" || this.quitting || this.awaitingTarget) return;
    const actor = this.battleState.units.find((u) => u.uid === uid && u.alive && u.side === "player");
    if (!actor) return;
    this.selectedUnitUid = uid;
    this.rebuildCommandBar();
  }

  private commitUnitAction(action: PlayerAction): void {
    if (this.phase !== "select" || this.quitting || this.hasOpenCharacterPanel()) return;
    const actor = this.selectedUnit();
    if (!actor) return;
    this.commands[actor.uid] = action;
    this.clearTargeting();
    this.awaitingTarget = null;
    const next = this.livingPlayers().find((unit) => !this.commands[unit.uid]);
    if (next) this.selectUnit(next.uid);
    else this.submitCommands();
  }

  private submitCommands(): void {
    if (this.phase !== "select" || this.quitting || this.hasOpenCharacterPanel()) return;
    for (const unit of this.livingPlayers()) {
      if (!this.commands[unit.uid]) this.commands[unit.uid] = { kind: "attack" };
    }
    this.stopCountdown();
    this.phase = "play";
    this.selectedUnitUid = null;
    this.commandBar?.destroy();
    this.commandBar = null;
    this.clearTargeting();
    this.awaitingTarget = null;

    const bagBeforeRound = cloneBag(this.battleState.bag);
    const roundBefore = this.battleState.round;
    const potionsBefore = this.battleState.potions;
    const rngStateBefore = this.battleState.rng.getState?.();
    this.capturePlaybackState();
    const events = stepRound(this.battleState, this.commands);
    const hero = this.battleState.units.find((unit) => unit.side === "player" && unit.classId !== "chongwu");
    const vitals = battleVitalSnapshots(this.battleState.units);
    if (!hero || !sessionService.syncBattleProgress(this.battleState.bag, hero.spellMastery, vitals, hero.defId)) {
      this.battleState.bag = bagBeforeRound;
      this.battleState.round = roundBefore;
      this.battleState.potions = potionsBefore;
      this.battleState.winner = null;
      if (rngStateBefore !== undefined) this.battleState.rng.setState?.(rngStateBefore);
      this.battleState.units = [...this.playbackUnits.values()].map((unit) => ({
        ...unit,
        buffs: unit.buffs.map((buff) => ({ ...buff })),
        statuses: unit.statuses.map((status) => ({ ...status })),
        spellMastery: { ...unit.spellMastery },
        spellCounter: { ...unit.spellCounter },
      }));
      this.roundText.setText(`第 ${chineseNumber(Math.max(1, roundBefore))} 回合`);
      this.syncBattleState();
      showToast(this, "战斗进度同步失败，本回合已回滚", { color: "#e06a5a" });
      this.beginSelection();
      return;
    }
    this.allEvents.push(...events);
    this.battleEvents = events;
    this.eventIndex = 0;
    this.applyPlaybackState();
    this.running = true;
    this.playNext();
  }

  private capturePlaybackState(): void {
    this.playbackUnits = new Map(this.battleState.units.map((unit) => [unit.uid, {
      ...unit,
      buffs: unit.buffs.map((buff) => ({ ...buff })),
      statuses: unit.statuses.map((status) => ({ ...status })),
      spellMastery: { ...unit.spellMastery },
      spellCounter: { ...unit.spellCounter },
    }]));
  }

  private applyPlaybackState(): void {
    for (const unit of this.battleState.units) {
      const view = this.views.get(unit.uid);
      if (view) view.runtime = this.playbackUnits.get(unit.uid) ?? unit;
    }
  }

  private syncBattleState(): void {
    for (const unit of this.battleState.units) {
      const view = this.views.get(unit.uid);
      if (!view) continue;
      // 回合结束的统一对齐点：重绑到引擎真值后必须重绘。
      // 状态回合数（混乱/昏睡/封印/buff）由回合驱动，不依赖零碎的 status 事件是否被回放消费——
      // 防御/保护等无 skill 事件的分组可能吞掉回合末 status 事件，这里无条件兜底重绘。
      view.runtime = unit;
      this.drawBars(view);
    }
  }

  /** 启动回合倒计时：真实 30 秒，超时为所有未下令单位补普攻。 */
  private startCountdown(remainingMs = TURN_TIMEOUT_SEC * 1000): void {
    if (this.hasOpenCharacterPanel() || !this.scene.isActive()) return;
    this.stopCountdown();
    this.countdownText = this.add
      .text(480, 48, "", {
        fontFamily: SERIF,
        fontSize: "15px",
        color: "#e8d9a0",
        backgroundColor: "#0a111bcc",
        padding: { x: 12, y: 0 },
      })
      .setOrigin(0.5)
      .setDepth(70);
    this.countdownDeadline = Date.now() + remainingMs;
    this.countdownText.setText(`⏱ ${this.selectedUnit()?.name ?? "我方"} · 倒计时 ${TURN_TIMEOUT_SEC}s`);
    this.countdownTimer = window.setInterval(() => {
      if (this.phase !== "select" || this.quitting) { this.stopCountdown(); return; }
      const left = Math.max(0, Math.ceil((this.countdownDeadline - Date.now()) / 1000));
      if (left <= 0) {
        this.stopCountdown();
        this.submitCommands();
      } else {
        this.countdownText?.setText(`⏱ ${this.selectedUnit()?.name ?? "我方"} · 倒计时 ${left}s`);
        if (left <= 5) this.countdownText?.setColor("#ff9a7a");
      }
    }, 200);
  }

  private stopCountdown(): void {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.countdownText?.destroy();
    this.countdownText = null;
  }

  private beginSelection(): void {
    if (this.phase === "end" || this.quitting) return;
    this.closeCharacterPanels();
    this.phase = "select";
    this.running = false;
    this.awaitingTarget = null;
    this.commands = {};
    this.selectedUnitUid = null;
    this.stopCountdown();
    this.clearTargeting();
    for (const unit of this.livingPlayers()) {
      if (unit.statuses.some((status) => status.kind === "seal" || status.kind === "chaos")) {
        this.commands[unit.uid] = { kind: "defend" };
      }
    }
    const first = this.livingPlayers().find((unit) => !this.commands[unit.uid]);
    if (!first) {
      this.time.delayedCall(200 / this.speed(), () => this.submitCommands());
      return;
    }
    this.selectUnit(first.uid);
    this.startCountdown();
  }

  private onCommandPick(id: string): void {
    if (this.phase !== "select" || this.quitting) return;
    const actor = this.selectedUnit();
    if (!actor) return;
    const sleeping = actor.statuses.some((status) => status.kind === "sleep");
    if (sleeping && !(itemById(id)?.use?.hp ?? 0)) {
      showToast(this, "昏睡中只能使用补血道具", { duration: 1200 });
      return;
    }
    if (id === "defend") {
      this.commitUnitAction({ kind: "defend" });
      return;
    }
    if (id === "protect") {
      if (!this.livingPlayers().some((unit) => unit.uid !== actor.uid)) {
        showToast(this, "没有可保护的友方单位", { duration: 1000 });
        return;
      }
      this.beginTargeting("protect", "player");
      return;
    }
    if (id === "potion") {
      if (this.battleState.potions > 0 && actor.mp < actor.maxMp) {
        this.commitUnitAction({ kind: "potion" });
      }
      return;
    }
    const item = itemById(id);
    if (item?.use) {
      this.beginTargeting(id, "player");
      return;
    }
    if (id === "attack") {
      this.beginTargeting("attack", "enemy");
      return;
    }
    if (id === "flee") {
      this.commitUnitAction({ kind: "flee" });
      return;
    }
    const spell = SKILLS[id];
    const learned = this.spellsForActor(actor).map((entry) => entry.id);
    if (!spell || !learned.includes(id)) {
      showToast(this, actor.classId === "chongwu" && actor.level < 10 ? "召唤兽10级掌握一阶法术" : "尚未掌握该法术", { duration: 1200 });
      return;
    }
    const cost = spellMpCost(spell, this.masteryFor(actor, id));
    if (actor.mp < cost) {
      showToast(this, "法力不足，无法释放", { duration: 1000 });
      return;
    }
    this.lastSpellByUnit[actor.uid] = id;
    this.beginTargeting(id, spell.targetRule === "allAllies" ? "player" : "enemy");
  }

  private beginTargeting(id: string, side: "enemy" | "player"): void {
    const actor = this.selectedUnit();
    if (!actor) return;
    this.clearTargeting();
    this.awaitingTarget = { id, side };
    this.commandBar?.setVisible(false);
    const item = itemById(id);
    this.targetFilter = (view) => {
      if (view.runtime.side !== side || !view.runtime.alive) return false;
      if (id === "protect" && view.runtime.uid === actor.uid) return false;
      if (item?.id === "pet_food" && view.runtime.race !== "beast") return false;
      if (item?.use && !((item.use.hp ?? 0) > 0 && view.runtime.hp < view.runtime.maxHp
        || (item.use.mp ?? 0) > 0 && view.runtime.mp < view.runtime.maxMp)) return false;
      return true;
    };
    const targetSpell = SKILLS[id];
    const targetCount = targetSpell ? spellTargetCount(targetSpell, this.masteryFor(actor, id)) : 1;
    const prompt = side === "player"
      ? id === "protect" ? "点击友方单位进行保护 · Esc 取消"
        : item?.use ? "点击友方单位使用道具 · Esc 取消"
          : targetCount > 1
            ? `点击主目标施放友方群法（最多${targetCount}个）· Esc 取消`
            : "点击友方目标施法 · Esc 取消"
      : id === "attack" ? "点击攻击目标 · Esc 取消"
        : targetCount > 1
          ? `点击主目标施放群法（其余按速度优先，最多${targetCount}个）· Esc 取消`
          : "点击目标施法 · Esc 取消";
    showToast(this, prompt, { duration: 1400 });
    this.targetEscHandler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && this.awaitingTarget) this.cancelTargeting();
    };
    this.input.keyboard?.on("keydown-ESC", this.targetEscHandler);
  }

  /** 提交选中的目标；延迟一帧下发指令，避免与当前点击链重入 */
  private commitTarget(picked: string): void {
    const id = this.awaitingTarget?.id;
    if (!id) return;
    const item = itemById(id);
    this.clearTargeting();
    this.awaitingTarget = null;
    const generation = this.targetGeneration;
    this.time.delayedCall(0, () => {
      if (generation !== this.targetGeneration) return;
      if (id === "attack") this.commitUnitAction({ kind: "attack", targetUid: picked });
      else if (id === "protect") this.commitUnitAction({ kind: "protect", targetUid: picked });
      else if (item?.use) this.commitUnitAction({ kind: "item", itemId: id, targetUid: picked });
      else this.commitUnitAction({ kind: "skill", skillId: id, targetUid: picked });
    });
  }

  private cancelTargeting(): void {
    this.awaitingTarget = null;
    this.clearTargeting();
    this.commandBar?.setVisible(true);
  }

  private clearTargeting(): void {
    this.targetGeneration += 1;
    this.targetFilter = null;
    if (this.targetEscHandler) this.input.keyboard?.off("keydown-ESC", this.targetEscHandler);
    this.targetEscHandler = null;
  }

  private fxLayer?: FxLayer;

  private get fx(): FxLayer {
    this.fxLayer ??= new FxLayer(this, () => this.speed(), 60);
    return this.fxLayer;
  }

  private profileFor(skillId: string, classId?: ClassId): FxProfile {
    return SKILL_PROFILE[skillId] ?? (classId ? CLASS_PROFILE[classId] : YAO_PROFILE);
  }

  /**
   * 同步单个控制状态事件到 UI。
   * - duration>0：回合末递减，仅更新剩余回合数，不飘"解除"
   * - duration=0/省略：状态解除
   * - hasControlApply：本回合该单位该状态有新施加事件，跳过新施加的 status 以免重复
   */
  private syncStatusEvent(event: Extract<BattleEvent, { t: "status" }>, hasControlApply = false): void {
    const view = this.views.get(event.uid);
    if (!view) return;
    if (hasControlApply && (event.duration ?? 0) > 0) return;
    const index = view.runtime.statuses.findIndex((status) => status.kind === event.kind);
    if (event.duration !== undefined && event.duration > 0) {
      if (index >= 0) view.runtime.statuses[index].duration = event.duration;
      else view.runtime.statuses.push({ kind: event.kind, duration: event.duration });
      this.drawBars(view);
      return;
    }
    if (index < 0) return;
    view.runtime.statuses.splice(index, 1);
    this.floatStatus(view, event.kind === "sleep" ? "苏醒" : "状态解除", "#c8ffe8");
    this.drawBars(view);
  }

  private async playGroup(group: BattleEvent[]): Promise<void> {
    const skillEv = group.find((e) => e.t === "skill") as
      | Extract<BattleEvent, { t: "skill" }>
      | undefined;
    if (!skillEv) {
      const defend = group.find((e): e is Extract<BattleEvent, { t: "defend" }> => e.t === "defend");
      if (defend) {
        const view = this.views.get(defend.uid);
        if (view) {
          this.fx.castAura(view.root.x, view.root.y - 44, 0x8fc79a, 32);
          this.floatStatus(view, "防御", "#9fd6af");
        }
      }
      const guard = group.find((e): e is Extract<BattleEvent, { t: "guard" }> => e.t === "guard");
      if (guard) {
        const protector = this.views.get(guard.uid);
        const target = this.views.get(guard.targetUid);
        if (protector && target) {
          this.fx.castAura(target.root.x, target.root.y - 44, 0xe8d9a0, 36);
          this.floatStatus(target, "保护", "#ffe9a0");
        }
      }
      for (const heal of group.filter((e): e is Extract<BattleEvent, { t: "heal" }> => e.t === "heal")) {
        const view = this.views.get(heal.uid);
        if (!view) continue;
        view.runtime.hp = heal.hpAfter;
        this.drawBars(view);
        this.floatHeal(view, heal.amount);
      }
      const flee = group.find((e): e is Extract<BattleEvent, { t: "flee" }> => e.t === "flee");
      if (flee) {
        if (flee.success) this.fled = true;
        await showToast(this, flee.success ? "逃跑成功" : "逃跑失败", {
          color: flee.success ? "#cfe8d0" : "#e0b0a0",
          speed: this.speed(),
          duration: 900,
        });
      }
      const fizzle = group.find((e): e is Extract<BattleEvent, { t: "fizzle" }> => e.t === "fizzle");
      if (fizzle) {
        const message = fizzle.reason === "unlearned"
          ? "尚未掌握该法术！"
          : fizzle.reason === "invalid" ? "法术指令无效！" : "法力不足，无法释放！";
        await showToast(this, message, {
          color: "#e0b0a0", edgeColor: 0xa8382c, speed: this.speed(), duration: 1200,
        });
      }
      return;
    }
    const attacker = this.views.get(skillEv.uid);
    if (!attacker || !attacker.runtime.alive) return;
    this.refreshTeamPlates(skillEv.uid);

    const classId = attacker.runtime.classId;
    const isBasic = skillEv.skillId === "attack";
    const isSpell = SKILLS[skillEv.skillId]?.damageType === "magic";
    const isUlt = skillEv.ultimate;
    const prof = this.profileFor(skillEv.skillId, classId);
    // 仙族法修的普攻走施法演出，不用近战动作（避免立绘持法珠却挥刀）
    const isXianCaster = classId === "xian";
    const meleeAnim = (skillEv.animKey === "melee" || skillEv.animKey === "slash") && !isXianCaster;
    const isArrow = skillEv.animKey === "arrow";
    const bowShot = !isXianCaster && isArrow;
    const primaryTarget = skillEv.targetUids
      .map((id) => this.views.get(id))
      .find((v) => v && v.runtime.alive);
    const dir = primaryTarget
      ? primaryTarget.root.x < attacker.root.x
        ? -1
        : 1
      : attacker.runtime.side === "player"
        ? 1
        : -1;
    const ax = attacker.root.x;
    const ay = attacker.root.y;
    const atkPan = Phaser.Math.Clamp((ax / 960) * 2 - 1, -0.85, 0.85);

    // ---- 绝技演出：全屏压暗 + 墨迹横幅（夸张化） ----
    if (isUlt) {
      audio.ult({ pan: atkPan });
      this.dim.setVisible(true).setAlpha(0);
      this.tweens.add({ targets: this.dim, alpha: 0.9, duration: 180 / this.speed() });
      this.fx.screenFlash(prof.color, 0.16);
      this.fx.castAura(ax + dir * 18, ay - 46, prof.color, 66);
      await showUltBanner(this, skillEv.skillName, this.speed());
      this.tweens.add({ targets: this.dim, alpha: 0, duration: 220 / this.speed() });
      this.time.delayedCall(220 / this.speed(), () => this.dim.setVisible(false));
    } else if (!isBasic) {
      this.fx.skillPop(ax, ay - 98, skillEv.skillName, prof.css);
      this.fx.castAura(ax + dir * 16, ay - 46, prof.color, 38);
    }

    this.pushLog(`${attacker.runtime.name} 使用 ${skillEv.skillName}`);

    // ---- 技能起手蓄力光效（普攻、九龙冰封省略：九龙有自己的结印特效） ----
    if (!isBasic && skillEv.skillId !== "jiulongbingfeng") {
      this.fx.chargeAura(ax, ay, prof.color, isUlt ? 2 : 1);
      await this.delay(isUlt ? 220 : 120);
    }

    // ---- 前摇：后撤蓄力（重击更明显） ----
    await this.windup(attacker, dir, isBasic ? 0.6 : 1);

    // 本回合所有伤害目标（供九龙冰封群攻演出使用）
    const damageEvents = group.filter((e): e is Extract<BattleEvent, { t: "damage" }> => e.t === "damage");
    const useBow = bowShot;
    const reach = 58;
    // 弓手弹道坐标提前算好，供动作序列放弦帧发射箭矢使用
    const bowSx = ax + dir * 28;
    const bowSy = ay - 46;
    const bowTx = primaryTarget ? primaryTarget.root.x : ax + dir * 120;
    const bowTy = primaryTarget ? primaryTarget.root.y - 44 : ay - 44;
    let bowFlight: Promise<void> | null = null;
    if (bowShot && primaryTarget) {
      audio.bow({ pan: atkPan, draw: true });
      // 逐帧连贯动画：搭箭→拉弓→满弓→放弦→收势，放弦帧发射箭矢
      await attacker.rig?.playArrowSequence(dir, () => {
        audio.bow({ pan: atkPan, draw: false });
        bowFlight = this.fx.arrow(bowSx, bowSy, bowTx, bowTy, prof.color);
      });
    } else if (meleeAnim && primaryTarget) {
      const tx = primaryTarget.homeX + (dir > 0 ? -reach : reach);
      attacker.root.setDepth(10 + primaryTarget.runtime.row + 3);
      audio.swing({ heavy: prof.heavy, pan: atkPan, row: attacker.runtime.row });
      void attacker.rig?.strike(dir, prof.heavy ? "heavy" : prof.kind === "claw" ? "pounce" : "slash", 0);
      this.time.delayedCall(36 / this.speed(), () => {
        attacker.rig?.weaponArc(
          dir,
          prof.heavy ? "heavy" : prof.kind === "claw" ? "pounce" : "slash",
          prof.color,
          prof.heavy ? 72 : 56,
        );
        // 流畅弧光拖尾：技能/绝技层次更明显
        this.fx.slashSweep(ax + dir * reach * 0.5, ay - 44, dir, prof.color, isUlt ? 2 : isBasic ? 0 : 1);
      });
      if (prof.kind === "slash" && attacker.standee && !attacker.rig?.usesDbCast) {
        const img = attacker.standee.image;
        this.time.delayedCall(30 / this.speed(), () => this.fx.afterimage(img, prof.color));
        this.time.delayedCall(80 / this.speed(), () => this.fx.afterimage(img, prof.color));
      }
      if (prof.heavy) this.fx.dust(attacker.root.x - dir * 10, attacker.root.y, 0x8a8577, 5, 34);
      this.fx.speedLines(attacker.root.x, attacker.root.y - 40, tx, primaryTarget.root.y - 40, prof.color);
      audio.footstep({ pan: atkPan, heavy: prof.heavy });
      await this.tweenPos(attacker, tx, primaryTarget.root.y, isBasic ? 130 : 160);
    } else if (primaryTarget) {
      if (useBow) {
        // 已在上面拉弓/放箭
      } else {
        audio.cast({ pan: atkPan, ultimate: isUlt, spirit: prof.kind === "wave" });
        await attacker.rig?.cast(dir, isUlt);
        attacker.rig?.castGlyph(dir, isUlt, prof.color);
        await attacker.rig?.releaseCast(dir);
      }
      const sx = ax + dir * 28;
      const sy = ay - 46;
      const tx = primaryTarget.root.x;
      const ty = primaryTarget.root.y - 44;
      if (skillEv.skillId === "jiulongbingfeng") {
        // 沧浪诀：Three.js 特效——施法者原地结印，目标脚下自下而上结冰
        const targets = damageEvents.map((e) => {
          const v = this.views.get(e.uid);
          return v ? { x: v.root.x, y: v.root.y } : { x: tx, y: ty + 44 };
        });
        audio.cast({ pan: atkPan, ultimate: false, spirit: true });
        this.getThreeFx().play({ x: ax, y: ay }, targets);
        // 等待冰冻长出（蓄力+生长），命中白闪后进入逐目标伤害
        await this.delay(THREE_FX_IMPACT_MS);
      } else if (skillEv.skillId === "tianzhudimie") {
        // 天诛地灭：大话2 原版 06050 新版 54 帧序列帧特效，全屏播放（骨骼施法动作不变）
        const targets = damageEvents.map((e) => {
          const v = this.views.get(e.uid);
          return v ? { x: v.root.x, y: v.root.y } : { x: tx, y: ty + 44 };
        });
        audio.cast({ pan: atkPan, ultimate: false, spirit: true });
        const played = getSpellSeqFx().play(skillEv.skillId, targets);
        // 等雷击落地（命中帧）再进入伤害结算；贴图未就绪时退回短延迟，不卡战斗流程
        await this.delay(played ? (SPELL_FX_IMPACT_MS[skillEv.skillId] ?? 110) : 110);
      } else if (prof.kind === "pierce") {
        if (useBow) {
          if (bowFlight) await bowFlight;
          else await this.fx.arrow(sx, sy, tx, ty, prof.color);
        } else this.fx.beam(sx, sy, tx + dir * 26, ty, prof.color, isBasic ? 7 : 13);
        await this.delay(useBow ? 40 : 110);
      } else if (useBow) {
        // 箭已在动作序列的放弦帧发射，等待其飞行结束
        if (bowFlight) await bowFlight;
        else await this.fx.arrow(sx, sy, tx, ty, prof.color);
      } else {
        await this.fx.orb(sx, sy, tx, ty, prof.color, isBasic ? 7 : isUlt ? 16 : 11);
      }
    }

    if (skillEv.skillId === "jiaolongchuhai" || skillEv.skillId === "longtengshuijian") {
      const dragonTargets = damageEvents.map((event) => this.views.get(event.uid))
        .filter((view): view is UnitView => view !== undefined);
      await Promise.all(dragonTargets.map((view) =>
        this.fx.jiaolongImpact(view.root.x, view.root.y - 44),
      ));
    }

    // ---- 逐段伤害结算（多段技能依次演出） ----
    const debuffEvents = group.filter((e): e is Extract<BattleEvent, { t: "debuff" }> => e.t === "debuff");
    const rageEvents = group.filter((e): e is Extract<BattleEvent, { t: "rage" }> => e.t === "rage");
    const mpEvents = group.filter((e): e is Extract<BattleEvent, { t: "mp" }> => e.t === "mp");
    const fleeEvents = group.filter((e): e is Extract<BattleEvent, { t: "flee" }> => e.t === "flee");

    // 群法多目标：所有目标同一帧受击/掉血/死亡，不再逐个串行演出。
    // 单目标 / 多段 / 普攻仍走原来的逐个循环。
    const isAoe = damageEvents.length > 1;

    if (isAoe) {
      const hits: Array<{ d: Extract<BattleEvent, { t: "damage" }>; victim: UnitView; vdir: number; vPan: number; power: number; beforePct: number }> = [];
      const misses: UnitView[] = [];

      // 第一批：所有受击目标同步结算（不 await）
      for (const [di, d] of damageEvents.entries()) {
        const victim = this.views.get(d.uid);
        if (!victim) continue;

        if (d.missed) {
          misses.push(victim);
          continue;
        }

        const vdir = victim.root.x < attacker.root.x ? -1 : 1;
        const material: HitMaterial = materialForUnit(victim.runtime.defId);
        const vPan = Phaser.Math.Clamp((victim.root.x / 960) * 2 - 1, -0.85, 0.85);
        const power = (isBasic ? 0.62 : 1.15) * (isUlt ? 1.7 : 1);
        const beforePct = Phaser.Math.Clamp(victim.runtime.hp / victim.runtime.maxHp, 0, 1);

        const weapon = weaponFor(material, skillEv.skillId, attacker.runtime.classId, useBow);
        const voice = voiceFor(victim.runtime.defId, victim.runtime.side);
        audio.hit({
          material, weapon, power, crit: d.crit, kill: d.dead, pan: vPan,
          row: victim.runtime.row, ranged: useBow, variant: di, voice: voice.voice, voicePitch: voice.pitch,
        });
        this.flash(victim, !isSpell);
        if (!isSpell) void victim.rig?.hurt(vdir, power);
        this.floatDamage(victim, d.amount, d.crit);
        this.impactFx(victim, prof, {
          dir: vdir, power, ult: isUlt, crit: d.crit, basic: isBasic, ranged: useBow,
          tier: isUlt ? 2 : isBasic ? 0 : 1, skillId: skillEv.skillId,
        });
        victim.runtime.hp = d.hpAfter;
        this.trailHp(victim, beforePct);
        hits.push({ d, victim, vdir, vPan, power, beforePct });
      }

      // 躲闪：与受击同批显示，不额外等待
      for (const v of misses) {
        audio.play("whoosh");
        const sealed = v.runtime.statuses.some((status) => status.kind === "seal");
        this.floatStatus(v, sealed ? "封印" : "闪避", sealed ? "#e8d9a0" : "#7fe8d0");
        this.pushLog(sealed ? `${v.runtime.name} 被封印，攻击未命中` : `${v.runtime.name} 闪避了攻击`);
      }

      // 群法只顿一次帧（有暴击时）
      const anyCrit = hits.some((h) => h.d.crit);
      if (anyCrit) await this.hitStop(60);
      this.refreshTeamPlates(skillEv.uid);

      // 让受击/飘字/掉血动画有一拍可见时间
      await this.delay(120);

      // 所有死亡目标并行播死亡动画与音效，死亡同步
      const dying = hits.filter((h) => h.d.dead);
      if (dying.length) {
        for (const h of dying) audio.death({ pan: h.vPan, heavy: prof.heavy });
        await Promise.all(dying.map((h) => this.death(h.victim)));
      }
      // 存活目标统一收招
      for (const h of hits) if (!h.d.dead) void h.victim.rig?.recover(180);
    } else {
      for (let di = 0; di < damageEvents.length; di++) {
        const d = damageEvents[di];
        const victim = this.views.get(d.uid);
        if (!victim) continue;

        if (meleeAnim && !useBow && damageEvents.length > 1 && di > 0 && primaryTarget) {
          const vdir = victim.root.x < attacker.root.x ? -1 : 1;
          await this.tweenPos(attacker, victim.root.x + vdir * reach, victim.root.y, 90);
          void attacker.rig?.strike(vdir, prof.heavy ? "heavy" : "slash", di);
          this.time.delayedCall(36 / this.speed(), () =>
            attacker.rig?.weaponArc(vdir, prof.heavy ? "heavy" : "slash", prof.color, prof.heavy ? 72 : 56),
          );
        }

        // 躲闪：攻击落空。不播受击/飘血/震屏/血条，只显示"闪避"并短暂等待。
        if (d.missed) {
          audio.play("whoosh");
          const sealed = victim.runtime.statuses.some((status) => status.kind === "seal");
          this.floatStatus(victim, sealed ? "封印" : "闪避", sealed ? "#e8d9a0" : "#7fe8d0");
          this.pushLog(sealed ? `${victim.runtime.name} 被封印，攻击未命中` : `${victim.runtime.name} 闪避了攻击`);
          await this.delay(60);
          continue;
        }

        const vdir = victim.root.x < attacker.root.x ? -1 : 1;
        const material: HitMaterial = materialForUnit(victim.runtime.defId);
        const vPan = Phaser.Math.Clamp((victim.root.x / 960) * 2 - 1, -0.85, 0.85);
        const power = (isBasic ? 0.62 : 1.15) * (isUlt ? 1.7 : 1);
        const beforePct = Phaser.Math.Clamp(victim.runtime.hp / victim.runtime.maxHp, 0, 1);

        const weapon = weaponFor(material, skillEv.skillId, attacker.runtime.classId, useBow);
        const voice = voiceFor(victim.runtime.defId, victim.runtime.side);
        audio.hit({
          material, weapon, power, crit: d.crit, kill: d.dead, pan: vPan,
          row: victim.runtime.row, ranged: useBow, variant: di, voice: voice.voice, voicePitch: voice.pitch,
        });
        this.flash(victim, !isSpell);
        if (!isSpell) void victim.rig?.hurt(vdir, power);
        this.floatDamage(victim, d.amount, d.crit);
        this.impactFx(victim, prof, {
          dir: vdir, power, ult: isUlt, crit: d.crit, basic: isBasic, ranged: useBow,
          tier: isUlt ? 2 : isBasic ? 0 : 1, skillId: skillEv.skillId,
        });
        if (d.crit) await this.hitStop(60);

        victim.runtime.hp = d.hpAfter;
        this.trailHp(victim, beforePct);
        this.refreshTeamPlates(skillEv.uid);

        await this.delay(d.crit ? 120 : 90);

        if (d.dead) {
          audio.death({ pan: vPan, heavy: prof.heavy });
          await this.death(victim);
        } else {
          void victim.rig?.recover(180);
        }
      }
    }

    const statusEvents = group.filter((e): e is Extract<BattleEvent, { t: "status" }> => e.t === "status");
    const controlEvents = group.filter((e): e is Extract<BattleEvent, { t: "control" }> => e.t === "control");
    for (const event of statusEvents) {
      // 本回合同 uid+kind 有控制施加事件时，以 control 事件为准，跳过新施加的 status
      const reapplied = controlEvents.some((control) =>
        control.uid === event.uid && control.kind === event.kind && control.applied,
      );
      this.syncStatusEvent(event, reapplied);
    }
    for (const event of controlEvents) {
      const view = this.views.get(event.uid);
      if (!view) continue;
      if (!event.applied) {
        this.floatStatus(view, "抵抗", "#e0b0a0");
        this.pushLog(`${view.runtime.name} 抵抗了${CONTROL_LABELS[event.kind]}`);
        continue;
      }
      const existing = view.runtime.statuses.find((status) => status.kind === event.kind);
      if (existing) existing.duration = event.duration ?? existing.duration;
      else view.runtime.statuses.push({ kind: event.kind, duration: event.duration ?? 1 });
      this.fx.castAura(view.root.x, view.root.y - 44, prof.color, 28);
      this.floatStatus(view, CONTROL_LABELS[event.kind], prof.css);
      this.pushLog(`${view.runtime.name} 陷入${CONTROL_LABELS[event.kind]} ${event.duration ?? 1} 回合`);
      this.drawBars(view);
    }
    for (const event of group.filter((e): e is Extract<BattleEvent, { t: "buff" }> => e.t === "buff")) {
      const view = this.views.get(event.uid);
      if (!view) continue;
      view.runtime.buffs.push({ stat: event.stat, value: event.value, duration: event.duration });
      this.fx.castAura(view.root.x, view.root.y - 44, prof.color, 30);
      this.floatStatus(view, `${BUFF_LABELS[event.stat]}+${event.value}%`, prof.css);
      this.drawBars(view);
    }
    for (const event of group.filter((e): e is Extract<BattleEvent, { t: "drain" }> => e.t === "drain")) {
      const view = this.views.get(event.uid);
      if (!view) continue;
      const beforePct = Phaser.Math.Clamp(view.runtime.hp / view.runtime.maxHp, 0, 1);
      const vdir = view.root.x < attacker.root.x ? -1 : 1;
      const vPan = Phaser.Math.Clamp((view.root.x / 960) * 2 - 1, -0.85, 0.85);
      const voice = voiceFor(view.runtime.defId, view.runtime.side);
      audio.hit({
        material: materialForUnit(view.runtime.defId),
        weapon: "spirit", power: 1, crit: false, kill: event.dead, pan: vPan,
        row: view.runtime.row, ranged: false, variant: 0,
        voice: voice.voice, voicePitch: voice.pitch,
      });
      this.impactFx(view, prof, { dir: vdir, power: 1, ult: false, crit: false, basic: false, ranged: false, tier: 1 });
      if (event.hpLoss > 0) this.floatDamage(view, event.hpLoss, false);
      if (event.mpLoss > 0) this.floatStatus(view, `法力 -${event.mpLoss}`, "#c9b6ff");
      view.runtime.hp = event.hpAfter;
      view.runtime.mp = event.mpAfter;
      this.trailHp(view, beforePct);
      this.drawBars(view);
      this.pushLog(`${view.runtime.name} 被震慑：气血 -${event.hpLoss}，法力 -${event.mpLoss}`);
      await this.delay(100);
      if (event.dead) {
        audio.death({ pan: vPan, heavy: true });
        await this.death(view);
      }
    }

    for (const heal of group.filter((e): e is Extract<BattleEvent, { t: "heal" }> => e.t === "heal")) {
      const view = this.views.get(heal.uid);
      if (!view) continue;
      view.runtime.hp = heal.hpAfter;
      this.drawBars(view);
      this.floatHeal(view, heal.amount);
    }

    for (const db of debuffEvents) {
      const v = this.views.get(db.uid);
      if (!v) continue;
      this.floatStatus(v, db.value >= 0 ? `+${db.stat.toUpperCase()}` : `↓${db.stat.toUpperCase()}`);
    }

    for (const r of rageEvents) {
      const v = this.views.get(r.uid);
      if (!v) continue;
      if (r.ready) audio.play("rageReady");
      v.runtime.rage = r.value;
      this.drawBars(v);
    }
    for (const m of mpEvents) {
      const v = this.views.get(m.uid);
      if (!v) continue;
      v.runtime.mp = m.value;
      v.runtime.maxMp = m.max;
      this.drawBars(v);
    }
    for (const f of fleeEvents) {
      // 公共 toast 纯提示（无确认按钮），成功后由 finishBattle 直接回地图
      if (f.success) this.fled = true;
      await showToast(this, f.success ? "逃跑成功" : "逃跑失败", {
        color: f.success ? "#cfe8d0" : "#e0b0a0",
        speed: this.speed(),
        duration: 900,
      });
    }

    // ---- 后摇：回位 ----
    if (meleeAnim && !useBow && attacker.runtime.alive) {
      attacker.root.setDepth(10 + attacker.runtime.row);
      await this.tweenPos(attacker, attacker.homeX, attacker.homeY, 200);
      void attacker.rig?.recover(180);
    } else if (attacker.runtime.alive) {
      void attacker.rig?.recover(200);
    }
    await this.delay(80);
  }

  /** 前摇：重心后撤 + 立绘压缩，蓄力感 */
  private async windup(v: UnitView, dir: number, amount: number): Promise<void> {
    if (v.rig) {
      await v.rig.windup(dir, amount);
      return;
    }
    this.tweens.add({
      targets: v.root,
      x: v.homeX - dir * (6 + 8 * amount),
      duration: 110 / this.speed(),
      ease: "Sine.easeOut",
    });
    if (v.standee) {
      const b = v.standee.baseScale;
      this.tweens.add({
        targets: v.standee.image,
        scaleX: b * (1 + 0.025 * amount),
        scaleY: b * (1 - 0.035 * amount),
        duration: 110 / this.speed(),
        ease: "Sine.easeOut",
      });
    }
    await this.delay(110);
  }

  /** 按职业/技能类型选择命中特效：普攻轻、技能重、绝技最大 */
  private impactFx(
    victim: UnitView,
    prof: FxProfile,
    o: { dir: number; power: number; ult: boolean; crit: boolean; basic: boolean; ranged: boolean; tier: 0 | 1 | 2; skillId?: string },
  ): void {
    const x = victim.root.x;
    const y = victim.root.y - 44;
    const fx = this.fx;

    if (o.skillId && SKILLS[o.skillId]?.classId === "xian") {
      // tianzhudimie 的命中视觉已由 06050 序列帧特效层承担，跳过原 thunderImpact 避免重复
      if (!["jiulongbingfeng", "jiaolongchuhai", "longtengshuijian", "tianzhudimie"].includes(o.skillId)) {
        fx.spellImpact(x, y, o.skillId);
      }
      if (o.crit) fx.impactBurst(x, y, prof.color, 1, true);
      return;
    }
    // 统一的冲击环增强命中层次（普攻也来一个轻量环）
    fx.impactBurst(x, y, prof.color, o.tier, o.crit || o.ult);

    if (o.basic) {
      fx.impact(x, y, prof.color, 0.7);
      if (!o.ranged) {
        fx.slashArc(x - o.dir * 6, y + 4, o.dir > 0 ? 0 : Math.PI, prof.color, {
          radius: 60,
          width: 15,
          arc: 1.05,
          dir: o.dir,
        });
      }
      if (prof.heavy) fx.dust(victim.root.x, victim.root.y, 0x8a8577, 5);
      if (o.crit) fx.critBurst(x, y);
      return;
    }

    switch (prof.kind) {
      case "claw":
        fx.claw(x, y, prof.color);
        fx.impact(x, y, prof.color, o.power * 0.9);
        break;
      case "crack":
        fx.impact(x, y, prof.color, o.power);
        fx.crack(victim.root.x, victim.root.y - 2, 0xcfc3ae, 120 * o.power);
        fx.dust(victim.root.x, victim.root.y, 0x9a8f7d, 12);
        break;
      case "wave":
        fx.impact(x, y, prof.color, o.power);
        fx.wave(x - o.dir * 10, y, o.dir, prof.color, 62 + 38 * o.power);
        break;
      case "pierce":
        fx.impact(x, y, prof.color, o.power * 1.1);
        break;
      default:
        fx.impact(x, y, prof.color, o.power);
        break;
    }

    if (prof.kind !== "claw") {
      fx.slashArc(x - o.dir * 8, y, o.dir > 0 ? 0 : Math.PI, prof.color, {
        radius: 58 + 26 * o.power,
        width: 16 + 9 * o.power,
        dir: o.dir,
        ult: o.ult,
      });
    }
    if (prof.heavy) {
      fx.shockwave(victim.root.x, victim.root.y + 2, prof.color, o.power);
      fx.dust(victim.root.x, victim.root.y, 0x8a8577, 9);
    }
    if (o.crit) fx.critBurst(x, y);
  }

  private tweenPos(v: UnitView, x: number, y: number, ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.add({
        targets: v.root,
        x,
        y,
        duration: ms / this.speed(),
        ease: "Power2.out",
        onComplete: () => resolve(),
      });
    });
  }

  private flash(v: UnitView, recoil = true): void {
    // 骨骼角色已隐藏原立绘，不能再生成原图片闪白残影
    if (v.standee && !v.rig?.usesDbCast) {
      this.fx.hitFlash(v.standee.image);
    } else if (v.flashRect && !v.rig?.usesDbCast) {
      v.flashRect.setAlpha(0.85);
      this.tweens.add({ targets: v.flashRect, alpha: 0, duration: 140 / this.speed() });
    }
    if (v.rig || !recoil) return;
    const dir = v.runtime.side === "player" ? -10 : 10;
    const ox = v.root.x;
    this.tweens.add({
      targets: v.root,
      x: ox + dir,
      duration: 60 / this.speed(),
      yoyo: true,
      ease: "Power1.out",
    });
  }

  /** 统一掉血飘字：所有单位/技能都走 DOM 顶层层，由 update 按倍速驱动 */
  private floatDamage(v: UnitView, amount: number, crit: boolean): void {
    this.getDamageFloats().spawn(v.root.x, v.root.y - 40, amount, crit);
  }

  private floatHeal(v: UnitView, amount: number): void {
    this.getDamageFloats().spawnHeal(v.root.x, v.root.y - 40, amount);
  }

  private floatStatus(v: UnitView, label: string, color = "#c090e0"): void {
    const t = this.add
      .text(v.root.x, v.root.y - 60, label, {
        fontSize: "15px",
        color,
        stroke: "#000",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({
      targets: t,
      y: t.y - 30,
      alpha: 0,
      duration: 700 / this.speed(),
      onComplete: () => t.destroy(),
    });
  }

  private async death(v: UnitView): Promise<void> {
    v.runtime.alive = false;
    // 法阵外壳与旋转体一并销毁、停止补间，避免尸体脚下仍流转
    v.neidanTw?.stop();
    v.neidanTw = undefined;
    v.neidanArrayRoot?.destroy();
    v.neidanArrayRoot = null;
    v.neidanArray = null;
    this.refreshBattleHud();
    this.refreshTeamPlates();
    const blink = v.root as unknown as { _ultTw?: Phaser.Tweens.Tween };
    if (blink._ultTw) {
      blink._ultTw.stop();
      blink._ultTw.remove();
      blink._ultTw = undefined;
    }
    v.hpBar.setAlpha(0);
    this.tweens.add({
      targets: [v.hpBar, v.nameText],
      alpha: 0,
      duration: 300 / this.speed(),
    });
    if (v.rig) {
      await v.rig.die(v.runtime.side === "player" ? -1 : 1);
    } else {
      this.tweens.add({
        targets: v.root,
        alpha: 0,
        angle: v.runtime.side === "player" ? -70 : 70,
        scale: 0.7,
        duration: 320 / this.speed(),
      });
    }
    await this.delay(240);
    if (v.runtime.side === "player" && v.runtime.classId === "chongwu") {
      v.root.setVisible(false);
      if (sessionService.restorePetHp(v.runtime.defId)) this.restoredPetIds.add(v.runtime.defId);
      this.refreshBattleHud();
    }
  }

  /** 战报已移除：保留空实现，避免各处调用点改动 */
  private pushLog(_msg: string): void {}

  /** 构造结算数据并跳转结算场景 */
  private toResult(winner: "player" | "enemy", rounds: number, playersAlive?: number): void {
    this.running = false;
    this.tweens.timeScale = 1;
    const playersTotal = this.activePlayerCount;
    const alive =
      playersAlive ??
      [...this.views.values()].filter((v) => v.runtime.side === "player" && v.runtime.alive).length;

    if (winner === "player") {
      // 胜利：不进结算页，通过会话服务结算后回地图提示
      const found = findLevel(this.levelId);
      const type = found?.level.type ?? "normal";
      const stars = calcStars(winner, playersTotal, alive, rounds);
      const { gold, exp } = rewardFor(type);
      const goldAward = found?.level.gold ?? gold;
      sessionService.applyVictory(this.levelId, type, stars, goldAward);
      // 召唤兽同样获得该关经验，toast 分别显示
      const petExp = exp;
      const resultData = { victoryToast: { gold: goldAward, exp, petExp } };
      // 战斗结束不再播战后对话，直接回地图显示奖励提示
      this.scene.start("StageMap", resultData);
    } else {
      // 失败：发放安慰银两后回地图提示
      const found = findLevel(this.levelId);
      const type = found?.level.type ?? "normal";
      const consolation = consolationGold(type, rounds);
      sessionService.applyDefeat(type, rounds);
      this.scene.start("StageMap", {
        defeatToast: { gold: consolation },
      });
    }
  }

  private async finishBattle(winner: "player" | "enemy", rounds: number): Promise<void> {
    this.phase = "end";
    this.running = false;
    this.closeCharacterPanels();
    this.commandBar?.destroy();
    this.commandBar = null;
    this.clearTargeting();
    // 全屏法术特效未播完时留驻战场，等其自然结束后再切场景，避免被 shutdown 截断
    const remain = getSpellSeqFx().remainingMs;
    if (remain > 0) await this.delay(remain + 60);
    // 战斗背包已在提交指令时回写，逃跑不额外发放奖励
    if (this.fled) {
      // 逃跑成功：提示已在 flee 事件里播完，直接回世界地图（不进结算页、不给奖励）
      this.scene.start("StageMap", {});
      return;
    }
    this.toResult(winner, rounds);
  }

}
