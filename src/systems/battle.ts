/**
 * 战斗纯逻辑引擎 —— 策划案第六章
 * 纯函数 + 种子随机，返回完整事件日志；表现层按序播放（逻辑/表现解耦）
 */

import {
  CLASSES, PLAYER_UNITS, playerStatsAt, ELEMENT_COUNTER, classicReferenceSpellBaseDamage,
  type ClassId, type Element, type Race, type AttributePoints, type Resistances,
  type ElementDistribution,
} from "../data/units";
import { loadoutBonuses, type EquippedMap } from "../data/equipment";
import {
  SKILLS, initialSpellMasteryForUnit, isSpellForUnit,
  learnedSpellsForUnit, masteryCapForClass, petSpellsForLevel,
  spellMpCost, spellTargetCount, type ControlKind, type SkillDef, type SpellMastery,
} from "../data/skills";
import { emptyBag, itemById, removeFromBag, type Bag } from "../data/items";
import type { SpellPowerBySchool, SpellSchool } from "../data/equip/types";
import {
  aggregateNeidans, applyNeidanToStats,
  type NeidanSkillType, type Realm, type PetNeidan,
} from "../data/neidans";

export type Side = "player" | "enemy";

export interface UnitRuntime {
  uid: string;
  defId: string;
  name: string;
  side: Side;
  classId?: ClassId;
  level: number;
  row: number;
  col: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  /** 被动属性，0..1 概率 */
  crit: number;
  dodge: number;
  hit: number;
  /** 法力（施法消耗） */
  mp: number;
  maxMp: number;
  /** 五行与种族 */
  element: Element;
  race: Race;
  /** 五行分布（官方五行修正按双方分布乘积计算） */
  elements: ElementDistribution;
  /** 逐法术熟练度；按职业初始化，战斗内不写入会话 */
  spellMastery: SpellMastery;
  /** 人法控制状态；不同控制可共存，同类重施取较长持续回合 */
  statuses: Array<{
    kind: ControlKind;
    duration: number;
  }>;
  /** 魔神附身命中增益的本地表现标记；尚未套用官网命中公式 */
  empowerHitTurns: number;
  /** 忽视仙法（百分比点数） */
  spellIgnore: number;
  /** 旧统一强法（百分比点数，兼容字段） */
  spellPower: number;
  /** 分系强法（百分比点数），仅对应系法术享受 */
  spellPowerBySchool: SpellPowerBySchool;
  /** 分系忽视：仙法四系 + 人法混/冰/睡/毒 */
  spellIgnoreBySchool: SpellPowerBySchool & { chaos: number; ice: number; sleep: number; poison: number };
  /** 固定法术伤害，在基础伤害×忽视抗性×强法之后相加 */
  spellDamage: number;
  /** 法术防御，在固定法术伤害同一阶段相减 */
  spellDefense: number;
  /** 强力克百分比点数，按目标五行分布逐项相乘 */
  spellCounter: Partial<Record<Element, number>>;
  /** 仙法狂暴概率与程度；基础程度固定 1.5 */
  spellFrenzy: number;
  spellFrenzyDegree: number;
  /** 官方 11 项抗性，数值单位为百分比点数 */
  resistances: Resistances;
  /** 怒气已取消，字段保留恒为 0 以兼容旧 HUD/统计，不再增长也不触发绝技 */
  rage: number;
  isYaoguai?: boolean;
  attackSkillId: string;
  ultimateSkillId?: string;
  buffs: Buff[];
  alive: boolean;
  /** 内丹技能（仅召唤兽）：按类型存触发率与效果系数；无内丹为空对象 */
  neidanSkills: Partial<Record<NeidanSkillType, { rate: number; power: number }>>;
  /** 内丹界别列表（按槽位），用于战斗法阵轮换 */
  neidanRealms: Realm[];
}

export interface Buff {
  stat: "atk" | "def" | "spd";
  /** 百分比降低/提升，负值=减益 */
  value: number;
  duration: number;
}

export type BattleEvent =
  | { t: "round"; round: number }
  | { t: "turn"; uid: string }
  /** 施法落空：本回合放弃行动，角色原地不动 */
  | { t: "fizzle"; uid: string; reason?: "mp" | "unlearned" | "invalid" }
  | {
      t: "skill";
      uid: string;
      skillId: string;
      skillName: string;
      animKey: string;
      ultimate: boolean;
      targetUids: string[];
      element?: Element;
    }
  | {
      t: "damage";
      /** 受击者 uid */
      uid: string;
      /** 攻击者 uid（用于战报统计，可选以兼容旧调用） */
      attacker?: string;
      amount: number;
      crit: boolean;
      /** 躲闪成功：amount=0、crit=false、hpAfter 不变、dead=false */
      missed: boolean;
      hpAfter: number;
      dead: boolean;
      /** 五行克制生效（用于飘"克"字） */
      advantage?: boolean;
      /** 仙法狂暴；与物理暴击分开 */
      frenzy?: boolean;
      element?: Element;
    }
  | { t: "mp"; uid: string; value: number; max: number }
  | { t: "mastery"; uid: string; skillId: string; value: number }
  | { t: "heal"; uid: string; amount: number; hpAfter: number }
  | { t: "defend"; uid: string }
  | { t: "guard"; uid: string; targetUid: string }
  | { t: "debuff"; uid: string; stat: "atk" | "def" | "spd"; value: number; duration: number }
  | {
      t: "buff";
      uid: string;
      stat: "atk" | "def" | "spd";
      /** 百分比点数：20 表示基础属性提升 20% */
      value: number;
      duration: number;
      sourceSkillId: string;
      /** 仅魔神附身写入；表示命中增益表现标记，而非官网公式结算结果 */
      empowerHitTurns?: number;
    }
  | {
      t: "control";
      uid: string;
      skillId: string;
      kind: ControlKind;
      applied: boolean;
      duration?: number;
      resisted?: boolean;
    }
  /**
   * 控制状态变化：
   * - 施加时由 control 事件携带结果，这里的 status 表示"新施加"。
   * - 回合末递减时携带 duration=递减后的剩余值（>0）。
   * - 到期解除时 duration=0 或省略。
   */
  | { t: "status"; uid: string; kind: ControlKind; duration?: number }
  | {
      t: "drain";
      uid: string;
      attacker: string;
      hpLoss: number;
      mpLoss: number;
      hpAfter: number;
      mpAfter: number;
      dead: boolean;
    }
  /** 怒气事件保留类型兼容旧消费方，引擎已不再产生 */
  | { t: "rage"; uid: string; value: number; ready: boolean }
  | { t: "death"; uid: string }
  /** 逃跑判定结果：成功则随 end(winner=enemy) 退出战斗 */
  | { t: "flee"; uid: string; success: boolean; chance: number }
  | { t: "end"; winner: Side; rounds: number };

export interface BattleSetup {
  seed: number;
  players: PlayerSlot[];
  enemies: EnemySlot[];
  bag?: Bag;
  potions?: number;
}

export interface PlayerSlot {
  unitId: string;
  name?: string;
  level: number;
  row: number;
  col: number;
  /** 四属性点（根骨/灵性/力量/敏捷），缺省按等级自动成长 */
  attributes?: AttributePoints;
  /** 逐法术熟练度（玄剑娥），缺省为一阶法术熟练1 */
  spellMastery?: SpellMastery;
  /** 会话中的当前气血/法力；缺省为满值。 */
  hp?: number;
  mp?: number;
  /** 已穿戴装备（官方无强化等级） */
  equip: { equipped?: EquippedMap };
  /** 召唤兽内丹实例 */
  neidans?: PetNeidan[];
}

export interface EnemySlot {
  unitId: string;
  row: number;
  col: number;
}

export interface EnemyTemplate {
  unitId: string;
  name: string;
  stats: { hp: number; atk: number; def: number; spd: number };
  attackSkillId?: string;
  ultimateSkillId?: string;
  isYaoguai?: boolean;
  crit?: number;
  dodge?: number;
  hit?: number;
  element?: Element;
  /** 显式五行分布；缺省时项目怪物的单一元素按100点映射 */
  elements?: ElementDistribution;
  mp?: number;
  resistances: Resistances;
}

export interface BattleResult {
  events: BattleEvent[];
  winner: Side;
  rounds: number;
  /** 战斗结束时双方存活 uid */
  survivors: string[];
}

/** 由外部注入敌方模板表，避免引擎依赖数据文件（保持可测） */
export interface EnemyCatalog {
  get(unitId: string): EnemyTemplate | undefined;
}

// ---------- 种子随机（mulberry32） ----------

export type BattleRng = (() => number) & {
  getState?: () => number;
  setState?: (state: number) => void;
};

export function makeRng(seed: number): BattleRng {
  let a = seed >>> 0;
  const rng = (() => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as BattleRng;
  rng.getState = () => a >>> 0;
  rng.setState = (state: number) => { a = state >>> 0; };
  return rng;
}

// ---------- 构建单位 ----------

const EMPTY_ELEMENTS: ElementDistribution = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };

function elementsFromElement(element: Element): ElementDistribution {
  return { ...EMPTY_ELEMENTS, [element]: 100 };
}

export function buildUnits(setup: BattleSetup, catalog: EnemyCatalog): UnitRuntime[] {
  const units: UnitRuntime[] = [];

  for (const slot of setup.players) {
    const def = PLAYER_UNITS[slot.unitId];
    if (!def || !def.classId) throw new Error(`unknown player unit: ${slot.unitId}`);
    const cls = CLASSES[def.classId];
    // 召唤兽不穿人物装备：BattleScene 传入的人物装备池只对主角生效，
    // 否则召唤兽会错误继承高防御装备导致被打只掉 1 点。
    const bonus = def.classId === "chongwu" ? loadoutBonuses({}) : loadoutBonuses(slot.equip);
    const rawBase = playerStatsAt(def.classId, slot.level, slot.attributes, bonus);
    const neidanAgg = def.classId === "chongwu" ? aggregateNeidans(slot.neidans) : aggregateNeidans(undefined);
    const base = def.classId === "chongwu" ? applyNeidanToStats(rawBase, neidanAgg) : rawBase;
    const hp = Math.max(0, Math.min(base.hp, slot.hp ?? base.hp));
    const mp = Math.max(0, Math.min(base.mp, slot.mp ?? base.mp));
    units.push({
      uid: `p_${slot.unitId}`,
      defId: slot.unitId,
      name: slot.name?.trim() || def.name,
      side: "player",
      classId: def.classId,
      level: slot.level,
      row: slot.row,
      col: slot.col,
      hp,
      maxHp: base.hp,
      atk: base.atk,
      def: base.def,
      spd: base.spd,
      crit: base.crit,
      dodge: base.dodge,
      hit: base.hit,
      mp,
      maxMp: base.mp,
      element: cls.element,
      race: cls.race,
      elements: { ...base.elements },
      spellMastery: {
        ...initialSpellMasteryForUnit(def.id, slot.level),
        ...slot.spellMastery,
      },
      statuses: [],
      empowerHitTurns: 0,
      spellIgnore: 0,
      spellPower: base.spellPower,
      spellPowerBySchool: { ...base.spellPowerBySchool },
      spellIgnoreBySchool: { ...base.spellIgnoreBySchool },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...base.resistances },
      rage: 0,
      attackSkillId: "attack",
      ultimateSkillId: cls.skillId,
      buffs: [],
      alive: hp > 0,
      neidanSkills: neidanAgg.skills,
      neidanRealms: neidanAgg.realms,
    });
  }

  for (const slot of setup.enemies) {
    const tpl = catalog.get(slot.unitId);
    if (!tpl) throw new Error(`unknown enemy: ${slot.unitId}`);
    units.push({
      uid: `e_${slot.unitId}_${slot.row}${slot.col}`,
      defId: slot.unitId,
      name: tpl.name,
      side: "enemy",
      level: 0,
      row: slot.row,
      col: slot.col,
      hp: tpl.stats.hp,
      maxHp: tpl.stats.hp,
      atk: tpl.stats.atk,
      def: tpl.stats.def,
      spd: tpl.stats.spd,
      crit: tpl.crit ?? 0.05,
      dodge: tpl.dodge ?? 0.03,
      hit: tpl.hit ?? 0.9,
      mp: tpl.mp ?? 60,
      maxMp: tpl.mp ?? 60,
      element: tpl.element ?? "wood",
      race: "yao",
      elements: tpl.elements ? { ...tpl.elements } : elementsFromElement(tpl.element ?? "wood"),
      spellMastery: {},
      statuses: [],
      empowerHitTurns: 0,
      spellIgnore: 0,
      spellPower: 0,
      spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
      spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...tpl.resistances },
      rage: 0,
      isYaoguai: tpl.isYaoguai,
      attackSkillId: tpl.attackSkillId ?? "attack",
      ultimateSkillId: tpl.ultimateSkillId,
      buffs: [],
      alive: true,
      neidanSkills: {},
      neidanRealms: [],
    });
  }

  return units;
}

// ---------- 属性读取（含 buff） ----------

function effectiveStat(u: UnitRuntime, stat: "atk" | "def" | "spd"): number {
  let base = stat === "atk" ? u.atk : stat === "def" ? u.def : u.spd;
  let pct = 0;
  for (const b of u.buffs) {
    if (b.stat === stat) pct += b.value;
  }
  return Math.max(1, Math.round((base * (100 + pct)) / 100));
}

/** 所有伤害、目标数与 AI 决策统一使用同一熟练度入口。 */
export function spellMasteryValue(actor: UnitRuntime, skill: SkillDef): number {
  if (!actor.classId || actor.classId === "chongwu") return 1;
  const cap = Math.max(1, masteryCapForClass(actor.classId, actor.level));
  const raw = actor.spellMastery[skill.id] ?? cap;
  return clamp(Number.isFinite(raw) ? Math.floor(raw) : cap, 1, cap);
}

/**
 * 人法命中与抗性修正在此集中维护。免费版官网没有公开完整公式，
 * 以下全部是本地暂行参数，不能作为官方机制证据。
 */
export const CLASS_SPELL_VERIFICATION = {
  official: false,
  control: {
    baseHitChance: 0.92,
    levelPenaltyPerLevel: 0.002,
    resistancePenaltyPerPoint: 0.005,
    minHitChance: 0.35,
    maxHitChance: 0.95,
    maxDurationTurns: 8,
    durationPolicy: "使用 SkillDef.controlMaxTurns，同类重施取较长值",
  },
  buff: {
    maxDurationTurns: 8,
    percentageScale: 100,
  },
  empower: {
    hitFormulaImplemented: false,
    note: "empowerHitTurns 仅记录持续回合，不伪称官网命中增益公式",
  },
  drain: {
    ratesSource: "SkillDef.drainRates",
    note: "HP/MP 比例由技能数据提供，属于待核实本地参数",
  },
} as const;

function hasStatus(unit: UnitRuntime, kind: ControlKind): boolean {
  return unit.statuses.some((status) => status.kind === kind && status.duration > 0);
}

function hasPositiveBuff(unit: UnitRuntime, stat: "atk" | "def" | "spd"): boolean {
  return unit.buffs.some((buff) => buff.stat === stat && buff.value > 0 && buff.duration > 0);
}

function wakeFromSleep(unit: UnitRuntime, events: BattleEvent[]): void {
  const index = unit.statuses.findIndex((status) => status.kind === "sleep");
  if (index < 0) return;
  unit.statuses.splice(index, 1);
  events.push({ t: "status", uid: unit.uid, kind: "sleep" });
}

// ---------- 目标选择 ----------

function aliveOf(units: UnitRuntime[], side: Side): UnitRuntime[] {
  return units.filter((u) => u.alive && u.side === side);
}

function randomIndex(rng: () => number, length: number): number {
  return Math.min(length - 1, Math.max(0, Math.floor(rng() * length)));
}

function enemiesOf(u: UnitRuntime, units: UnitRuntime[]): UnitRuntime[] {
  return aliveOf(units, u.side === "player" ? "enemy" : "player");
}

function alliesOf(u: UnitRuntime, units: UnitRuntime[]): UnitRuntime[] {
  return aliveOf(units, u.side);
}

function pickTargets(
  caster: UnitRuntime,
  targetRule: string,
  units: UnitRuntime[],
  rng: () => number,
  limit = 5,
): UnitRuntime[] {
  if (targetRule === "self") return caster.alive ? [caster] : [];
  if (targetRule === "allAllies") return alliesOf(caster, units).slice(0, Math.max(0, limit));

  const foes = enemiesOf(caster, units);
  if (foes.length === 0) return [];

  switch (targetRule) {
    case "randomEnemy":
      return [foes[randomIndex(rng, foes.length)]];
    case "allEnemies":
      return [...foes].sort((a, b) => effectiveStat(b, "spd") - effectiveStat(a, "spd")).slice(0, limit);
    case "frontRow": {
      // 目标方前排一列（col 0）
      const front = foes.filter((f) => f.col === 0);
      return front.length > 0 ? front : foes;
    }
    case "sameColumn": {
      // 主目标所在列（主目标随机）
      const primary = foes[randomIndex(rng, foes.length)];
      return foes.filter((f) => f.col === primary.col);
    }
    case "worstRow": {
      // 人数最多的行（横贯教学用；平局随机）
      return pickWorstLine(foes, "row", rng);
    }
    case "worstColumn": {
      return pickWorstLine(foes, "col", rng);
    }
    default:
      return [foes[randomIndex(rng, foes.length)]];
  }
}

function pickWorstLine(
  foes: UnitRuntime[],
  axis: "row" | "col",
  rng: () => number,
): UnitRuntime[] {
  const counts = new Map<number, UnitRuntime[]>();
  for (const f of foes) {
    const key = axis === "row" ? f.row : f.col;
    const list = counts.get(key) ?? [];
    list.push(f);
    counts.set(key, list);
  }
  let best: UnitRuntime[] = foes;
  let bestCount = 0;
  const tied: UnitRuntime[][] = [];
  for (const list of counts.values()) {
    if (list.length > bestCount) {
      bestCount = list.length;
      best = list;
      tied.length = 0;
      tied.push(list);
    } else if (list.length === bestCount) {
      tied.push(list);
    }
  }
  return tied.length > 1 ? tied[randomIndex(rng, tied.length)] : best;
}

// ---------- 伤害 ----------

interface DamageResult {
  missed: boolean;
  amount: number;
  crit: boolean;
  frenzy: boolean;
  advantage: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function spellResistance(
  target: UnitRuntime,
  element: Element,
  resistance?: keyof UnitRuntime["resistances"],
): number {
  if (resistance) return target.resistances[resistance];
  switch (element) {
    case "fire": return target.resistances.fire;
    case "metal": return target.resistances.thunder;
    case "water": return target.resistances.water;
    default: return 0;
  }
}

/** 官网五行修正：1 + 40% × (施法方克目标值 - 目标克施法方值)，最低为1。 */
export function fiveElementMultiplier(
  attacker: ElementDistribution,
  defender: ElementDistribution,
): number {
  const elements: Element[] = ["metal", "wood", "water", "fire", "earth"];
  const attack = elements.reduce((sum, element) =>
    sum + attacker[element] * defender[ELEMENT_COUNTER[element]], 0);
  const defense = elements.reduce((sum, element) =>
    sum + defender[element] * attacker[ELEMENT_COUNTER[element]], 0);
  return 1 + 0.4 * Math.max(0, (attack - defense) / 10000);
}

/** 官网强力克：逐五行项 (1 + 强克点数 × 目标五行点数 / 10000) 相乘。 */
export function strongCounterMultiplier(
  counter: Partial<Record<Element, number>>,
  defender: ElementDistribution,
): number {
  const elements: Element[] = ["metal", "wood", "water", "fire", "earth"];
  return elements.reduce((multiplier, element) =>
    multiplier * (1 + (counter[element] ?? 0) * defender[element] / 10000), 1);
}

export interface MagicDamageInput {
  baseDamage: number;
  resistance: number;
  ignore: number;
  power: number;
  flatDamage: number;
  spellDefense: number;
  fiveElement: number;
  strongCounter: number;
  frenzy: number;
}

/** 官网结算顺序；官网四个实测样例复算一致采用最终截断取整。 */
export function resolveMagicDamage(input: MagicDamageInput): number {
  let damage = input.baseDamage
    * (1 + input.ignore / 100 - input.resistance / 100)
    * (1 + input.power / 100);

  damage += input.flatDamage - input.spellDefense;
  damage *= input.fiveElement * input.strongCounter * input.frenzy;
  return Math.max(1, Math.floor(damage));
}

/** 命中与伤害的 RNG 消费收口；仙法无官网证实的随机伤害浮动。 */
function resolveAttack(
  attacker: UnitRuntime,
  defender: UnitRuntime,
  multiplier: number,
  rng: () => number,
  element: Element,
  noDodge: boolean,
  magic: boolean,
  spellBase: number,
  resistance?: keyof UnitRuntime["resistances"],
  usesFiveElements = true,
  school?: SpellSchool,
): DamageResult {
  if (!noDodge) {
    // 暗度陈仓：攻击方忽视目标部分躲闪（内丹已加成到 attacker.hit / defender.dodge）
    const ignoreDodge = attacker.neidanSkills.ignoreDodgeCounter?.rate ?? 0;
    const effectiveDodge = Math.max(0, defender.dodge - ignoreDodge);
    const hitChance = clamp(attacker.hit - effectiveDodge, 0.05, 0.95);
    if (rng() >= hitChance) return { missed: true, amount: 0, crit: false, frenzy: false, advantage: false };
  } else {
    rng();
  }

  const fiveElement = usesFiveElements ? fiveElementMultiplier(attacker.elements, defender.elements) : 1;
  const advantage = fiveElement > 1;
  if (magic) {
    const frenzy = rng() < clamp(attacker.spellFrenzy, 0, 1);
    const amount = resolveMagicDamage({
      baseDamage: spellBase,
      resistance: spellResistance(defender, element, resistance),
      // 分系忽视：仅对应系法术享受该系忽视
      ignore: school ? (attacker.spellIgnoreBySchool[school as keyof typeof attacker.spellIgnoreBySchool] ?? 0) : attacker.spellIgnore,
      // 官方口径：仅对应系的加强生效；未指定系（人魔法术等）沿用旧统一强法
      power: school ? (attacker.spellPowerBySchool[school] ?? 0) : attacker.spellPower,
      flatDamage: attacker.spellDamage,
      spellDefense: defender.spellDefense,
      fiveElement,
      strongCounter: usesFiveElements ? strongCounterMultiplier(attacker.spellCounter, defender.elements) : 1,
      frenzy: frenzy ? 1 + attacker.spellFrenzyDegree : 1,
    });
    return { missed: false, amount, crit: false, frenzy, advantage };
  }

  const atk = effectiveStat(attacker, "atk");
  const def = effectiveStat(defender, "def");
  let damage = Math.max(1, atk * multiplier - def * 0.6);
  damage *= Math.max(0, 1 - defender.resistances.physical / 100);
  damage *= fiveElement;
  const crit = rng() < clamp(attacker.crit, 0, 0.6);
  if (crit) damage *= 1.5;
  damage *= 0.95 + rng() * 0.1;
  return { missed: false, amount: Math.max(1, Math.round(damage)), crit, frenzy: false, advantage };
}

function applyDamage(
  attacker: UnitRuntime,
  target: UnitRuntime,
  res: DamageResult,
  physical: boolean,
  element: Element,
  st: BattleState,
  events: BattleEvent[],
  deadTargets: Set<string>,
  fixedFriendlyDamage = false,
): void {
  if (res.missed || res.amount <= 0) return;
  let amount = res.amount;
  if (physical && !fixedFriendlyDamage && st.defending.has(target.uid)) amount = Math.max(1, Math.floor(amount * 0.5));

  const guardUid = physical && !fixedFriendlyDamage ? st.guards[target.uid] : undefined;
  const guard = guardUid
    ? st.units.find((u) => u.uid === guardUid && u.alive && !hasStatus(u, "seal"))
    : undefined;
  const portions: Array<{ unit: UnitRuntime; amount: number }> = [];
  if (guard && guard.uid !== target.uid) {
    const guarded = Math.max(1, Math.round(amount * 0.7));
    portions.push({ unit: guard, amount: guarded });
    if (amount - guarded > 0) portions.push({ unit: target, amount: amount - guarded });
  } else {
    portions.push({ unit: target, amount });
  }

  for (const portion of portions) {
    const victim = portion.unit;
    if (hasStatus(victim, "seal")) {
      events.push({
        t: "damage", uid: victim.uid, attacker: attacker.uid,
        amount: 0, crit: false, frenzy: false, missed: true,
        hpAfter: victim.hp, dead: false, advantage: false, element,
      });
      continue;
    }
    victim.hp = Math.max(0, victim.hp - portion.amount);
    const dead = victim.hp <= 0;
    events.push({
      t: "damage", uid: victim.uid, attacker: attacker.uid,
      amount: portion.amount, crit: res.crit, frenzy: res.frenzy, missed: false,
      hpAfter: victim.hp, dead, advantage: res.advantage, element,
    });
    wakeFromSleep(victim, events);
    if (dead && !deadTargets.has(victim.uid)) {
      victim.alive = false;
      deadTargets.add(victim.uid);
      events.push({ t: "death", uid: victim.uid });
    }
  }
}

/**
 * 内丹技能命中后结算：浩然正气（法力反噬伤敌）/ 隔山打牛（溅射）/ 借力打力（受击反击）。
 * 只在物理命中后调用；无对应技能或 rate<=0 时完全不消费 rng（保证既有战斗断言不漂移）。
 */
function applyNeidanProcs(
  actor: UnitRuntime,
  target: UnitRuntime,
  res: DamageResult,
  physical: boolean,
  units: UnitRuntime[],
  st: BattleState,
  events: BattleEvent[],
  rng: () => number,
): void {
  if (!physical || res.missed || res.amount <= 0) return;

  // 浩然正气：rng<rate → 按自身法力上限的 power% 给目标造成气血伤害（目标 MP 不扣）
  const mf = actor.neidanSkills.manaFeedback;
  if (mf && mf.rate > 0 && target.alive) {
    if (rng() < mf.rate) {
      const amount = Math.max(1, Math.round(actor.maxMp * mf.power));
      target.hp = Math.max(0, target.hp - amount);
      const dead = target.hp <= 0;
      events.push({
        t: "damage", uid: target.uid, attacker: actor.uid,
        amount, crit: false, frenzy: false, missed: false,
        hpAfter: target.hp, dead, advantage: false,
      });
      if (dead) { target.alive = false; events.push({ t: "death", uid: target.uid }); }
    }
  }

  // 隔山打牛：rng<rate → 对另一个存活敌方（非目标、非友军）追加本次物理伤害的 power%
  const splash = actor.neidanSkills.splash;
  if (splash && splash.rate > 0) {
    if (rng() < splash.rate) {
      const others = units.filter((u) => u.alive && u.side !== actor.side && u.uid !== target.uid);
      if (others.length) {
        const victim = others[Math.floor(rng() * others.length) % others.length];
        const amount = Math.max(1, Math.round(res.amount * splash.power));
        victim.hp = Math.max(0, victim.hp - amount);
        const dead = victim.hp <= 0;
        events.push({
          t: "damage", uid: victim.uid, attacker: actor.uid,
          amount, crit: false, frenzy: false, missed: false,
          hpAfter: victim.hp, dead, advantage: false,
        });
        if (dead) { victim.alive = false; events.push({ t: "death", uid: victim.uid }); }
      }
    }
  }

  // 借力打力：目标存活、本回合未反击过、rng<rate → 对攻击者追加半伤反击
  const counter = target.neidanSkills.counter;
  if (counter && counter.rate > 0 && target.alive && !st.neidanCountered.has(target.uid)) {
    if (rng() < counter.rate) {
      st.neidanCountered.add(target.uid);
      const amount = Math.max(1, Math.round(effectiveStat(target, "atk") * counter.power));
      actor.hp = Math.max(0, actor.hp - amount);
      const dead = actor.hp <= 0;
      events.push({
        t: "damage", uid: actor.uid, attacker: target.uid,
        amount, crit: false, frenzy: false, missed: false,
        hpAfter: actor.hp, dead, advantage: false,
      });
      if (dead) { actor.alive = false; events.push({ t: "death", uid: actor.uid }); }
    }
  }
}

// ---------- 逐回合战斗状态机 ----------

/** 玩家单位每回合的指令 */
export type PlayerAction =
  | { kind: "skill"; skillId: string; targetUid?: string }
  | { kind: "attack"; targetUid?: string }
  | { kind: "potion" }
  | { kind: "item"; itemId: string; targetUid?: string }
  | { kind: "protect"; targetUid: string }
  | { kind: "defend" }
  | { kind: "flee" };

export type BattleCommands = Record<string, PlayerAction>;

function isPlayerAction(input: PlayerAction | BattleCommands): input is PlayerAction {
  return "kind" in input;
}

export interface BattleState {
  units: UnitRuntime[];
  rng: BattleRng;
  round: number;
  winner: Side | null;
  maxRounds: number;
  potions: number;
  bag: Bag;
  defending: Set<string>;
  guards: Record<string, string>;
  /** 同速单位的出手先后权重：开局随机生成一次，之后全程固定 */
  speedTiebreak: Record<string, number>;
  /** 内丹借力打力：本回合已反击过的单位（每回合最多1次，兼防递归） */
  neidanCountered: Set<string>;
}

/** 动态定位玩家主角：优先非召唤兽，兼容仅上阵召唤兽的旧 fixture。 */
export function playerHeroUid(source: BattleState | BattleSetup | UnitRuntime[]): string | undefined {
  const units = Array.isArray(source)
    ? source
    : "units" in source ? source.units : undefined;
  if (units) {
    const players = units.filter((unit) => unit.side === "player");
    return (players.find((unit) => unit.alive && unit.classId !== "chongwu")
      ?? players.find((unit) => unit.classId !== "chongwu")
      ?? players.find((unit) => unit.alive)
      ?? players[0])?.uid;
  }

  if (Array.isArray(source) || "units" in source) return undefined;
  const players = source.players;
  const slot = players.find((entry) => PLAYER_UNITS[entry.unitId]?.classId !== "chongwu")
    ?? players[0];
  return slot ? `p_${slot.unitId}` : undefined;
}

const POTION_MP = 40; // 蓝药回蓝量（回合末自然回蓝已移除）

export function createBattleState(setup: BattleSetup, catalog: EnemyCatalog): BattleState {
  const units = buildUnits(setup, catalog);
  const rng = makeRng(setup.seed);
  // 同速权重：开局随机定一次，之后固定，避免每回合出手顺序乱跳
  const speedTiebreak: Record<string, number> = {};
  for (const u of units) speedTiebreak[u.uid] = rng();
  return {
    units,
    rng,
    round: 0,
    winner: null,
    maxRounds: 50,
    potions: setup.potions ?? 3,
    bag: setup.bag?.map((slot) => slot ? { ...slot } : null) ?? emptyBag(),
    defending: new Set<string>(),
    guards: {},
    neidanCountered: new Set<string>(),
    speedTiebreak,
  };
}

/** 未手动下令的召唤兽自动使用已掌握且蓝量足够的最强法术，否则普攻。 */
function chooseAllySkill(actor: UnitRuntime): SkillDef {
  if (actor.classId !== "chongwu") return SKILLS.attack;
  return petSpellsForLevel(actor.level)
    .reverse()
    .find((skill) => actor.mp >= spellMpCost(skill, spellMasteryValue(actor, skill))) ?? SKILLS.attack;
}

/** 敌人 AI：随机放蓝量足够的自带技能或普攻 */
function chooseEnemySkill(actor: UnitRuntime, rng: () => number): SkillDef {
  const canCast = (id: string): boolean => {
    const skill = SKILLS[id];
    return Boolean(skill && actor.mp >= spellMpCost(skill, spellMasteryValue(actor, skill)));
  };
  if (actor.ultimateSkillId && canCast(actor.ultimateSkillId) && rng() < 0.5) {
    return SKILLS[actor.ultimateSkillId];
  }
  if (actor.attackSkillId && actor.attackSkillId !== "attack" && canCast(actor.attackSkillId) && rng() < 0.5) {
    return SKILLS[actor.attackSkillId];
  }
  return SKILLS.attack;
}

function skillTargetLimit(actor: UnitRuntime, skill: SkillDef): number {
  if (skill.spellTier || skill.classId === "ren" || skill.classId === "mo") {
    return spellTargetCount(skill, spellMasteryValue(actor, skill));
  }
  return Math.max(1, skill.maxTargets ?? 5);
}

function pushMiss(
  events: BattleEvent[],
  attacker: UnitRuntime,
  target: UnitRuntime,
  element: Element,
): void {
  events.push({
    t: "damage", uid: target.uid, attacker: attacker.uid,
    amount: 0, crit: false, missed: true, hpAfter: target.hp, dead: false, element,
  });
}

/** 群体敌人技能以指定主目标开头，其余按速度降序，并受实际存活数与熟练度上限约束。 */
function orderedEnemyTargets(
  actor: UnitRuntime,
  units: UnitRuntime[],
  limit: number,
  forcedTargetUid?: string,
): UnitRuntime[] {
  const foes = enemiesOf(actor, units);
  if (!forcedTargetUid) {
    return [...foes]
      .sort((a, b) => effectiveStat(b, "spd") - effectiveStat(a, "spd"))
      .slice(0, limit);
  }
  const primary = foes.find((target) => target.uid === forcedTargetUid);
  if (!primary) return [];
  return [
    primary,
    ...foes
      .filter((target) => target.uid !== primary.uid)
      .sort((a, b) => effectiveStat(b, "spd") - effectiveStat(a, "spd"))
      .slice(0, Math.max(0, limit - 1)),
  ];
}

function performControl(
  actor: UnitRuntime,
  skill: SkillDef,
  kind: ControlKind,
  st: BattleState,
  events: BattleEvent[],
  forcedTargetUid: string | undefined,
  targetUids: Set<string>,
): void {
  const config = CLASS_SPELL_VERIFICATION.control;
  const duration = clamp(
    Math.floor(skill.controlMaxTurns ?? config.maxDurationTurns),
    1,
    config.maxDurationTurns,
  );
  const targetLimit = skillTargetLimit(actor, skill);
  const targets = orderedEnemyTargets(actor, st.units, targetLimit, forcedTargetUid);
  for (const target of targets) {
    targetUids.add(target.uid);
    const hitChance = clamp(
      config.baseHitChance
        - target.level * config.levelPenaltyPerLevel
        - target.resistances[kind] * config.resistancePenaltyPerPoint,
      config.minHitChance,
      config.maxHitChance,
    );
    const applied = st.rng() < hitChance;
    if (!applied) {
      events.push({
        t: "control", uid: target.uid, skillId: skill.id, kind,
        applied: false, resisted: true,
      });
      continue;
    }

    const existing = target.statuses.find((status) => status.kind === kind);
    if (existing) {
      existing.duration = Math.max(existing.duration, duration);
    } else {
      target.statuses.push({ kind, duration });
    }
    const activeDuration = target.statuses.find((status) => status.kind === kind)!.duration;
    // 回合数从玩家选择指令时开始算：施法当回合即消耗 1 回合，
    // 故对外展示的剩余回合数 = 施加值 - 1（与回合末递减后的 battleState 一致）。
    const remainingAfterThisRound = Math.max(0, activeDuration - 1);
    events.push({ t: "status", uid: target.uid, kind, duration: remainingAfterThisRound });
    events.push({
      t: "control", uid: target.uid, skillId: skill.id, kind,
      applied: true, resisted: false, duration: remainingAfterThisRound,
    });
  }
}

function orderedAllyTargets(
  actor: UnitRuntime,
  units: UnitRuntime[],
  limit: number,
  forcedTargetUid: string | undefined,
  buffStat?: "atk" | "def" | "spd",
): UnitRuntime[] {
  const allies = alliesOf(actor, units);
  const primary = forcedTargetUid
    ? allies.find((target) => target.uid === forcedTargetUid)
    : undefined;
  if (forcedTargetUid && !primary) return [];
  const others = allies
    .filter((target) => target.uid !== primary?.uid)
    .sort((a, b) => {
      if (buffStat) {
        const missing = Number(hasPositiveBuff(a, buffStat)) - Number(hasPositiveBuff(b, buffStat));
        if (missing !== 0) return missing;
      }
      return 0;
    });
  return [...(primary ? [primary] : []), ...others].slice(0, limit);
}

function performAllyBuffs(
  actor: UnitRuntime,
  skill: SkillDef,
  st: BattleState,
  events: BattleEvent[],
  forcedTargetUid: string | undefined,
  targetUids: Set<string>,
): void {
  for (const effect of skill.effects) {
    if (effect.type !== "buff") continue;
    const stat = effect.stat ?? "atk";
    const targets = effect.target === "self"
      ? actor.alive ? [actor] : []
      : orderedAllyTargets(
        actor, st.units, skillTargetLimit(actor, skill), forcedTargetUid, stat,
      );
    const duration = clamp(
      Math.floor(effect.duration ?? 2),
      1,
      CLASS_SPELL_VERIFICATION.buff.maxDurationTurns,
    );
    const scaled = Math.abs(effect.value) <= 1
      ? effect.value * CLASS_SPELL_VERIFICATION.buff.percentageScale
      : effect.value;
    const value = Math.round(scaled * 100) / 100;
    for (const target of targets) {
      targetUids.add(target.uid);
      target.buffs.push({ stat, value, duration });
      const empowerHitTurns = skill.id === "moshenfushen"
        ? Math.max(target.empowerHitTurns, duration)
        : undefined;
      if (empowerHitTurns !== undefined) target.empowerHitTurns = empowerHitTurns;
      events.push({
        t: "buff", uid: target.uid, stat, value, duration,
        sourceSkillId: skill.id, empowerHitTurns,
      });
    }
  }
}

function performDrain(
  actor: UnitRuntime,
  skill: SkillDef,
  st: BattleState,
  events: BattleEvent[],
  forcedTargetUid: string | undefined,
  targetUids: Set<string>,
  alreadyDead: Set<string>,
): void {
  const rates = skill.drainRates!;
  const hpRate = clamp(rates.hp, 0, 1);
  const mpRate = clamp(rates.mp, 0, 1);
  const targets = orderedEnemyTargets(
    actor, st.units, skillTargetLimit(actor, skill), forcedTargetUid,
  );
  for (const target of targets) {
    if (!target.alive || alreadyDead.has(target.uid)) continue;
    targetUids.add(target.uid);
    if (hasStatus(target, "seal")) {
      pushMiss(events, actor, target, skill.element ?? actor.element);
      continue;
    }

    // 阎罗追命绕开普通伤害、防御、抗性与命中浮动；比例与取整规则来自待核实本地参数。
    const hpLoss = Math.min(target.hp, Math.max(1, Math.floor(target.hp * hpRate)));
    const mpLoss = Math.min(target.mp, Math.max(1, Math.floor(target.mp * mpRate)));
    target.hp -= hpLoss;
    target.mp -= mpLoss;
    const dead = target.hp <= 0;
    events.push({
      t: "drain", uid: target.uid, attacker: actor.uid,
      hpLoss, mpLoss, hpAfter: target.hp, mpAfter: target.mp, dead,
    });
    if (hpLoss > 0) wakeFromSleep(target, events);
    if (dead && !alreadyDead.has(target.uid)) {
      target.alive = false;
      alreadyDead.add(target.uid);
      events.push({ t: "death", uid: target.uid });
    }
  }
}

/** 执行单个角色的出手（技能效果结算），返回本次实际选取的目标 uid。 */
function performSkill(
  actor: UnitRuntime,
  skill: SkillDef,
  st: BattleState,
  events: BattleEvent[],
  forcedTargetUid?: string,
): Set<string> {
  const { units, rng } = st;
  const targetUids = new Set<string>();
  const alreadyDead = new Set<string>();
  const element = skill.element ?? actor.element;
  const maxTargets = skillTargetLimit(actor, skill);

  // 职业法术使用独立结算分支，避免 skills.ts 的占位 effect 被当成普通伤害/减益。
  if (skill.control) {
    performControl(actor, skill, skill.control, st, events, forcedTargetUid, targetUids);
    return targetUids;
  }
  if (skill.targetRule === "allAllies") {
    performAllyBuffs(actor, skill, st, events, forcedTargetUid, targetUids);
    return targetUids;
  }
  if (skill.drainRates) {
    performDrain(actor, skill, st, events, forcedTargetUid, targetUids, alreadyDead);
    return targetUids;
  }

  for (const effect of skill.effects) {
    if (effect.type === "damage") {
      // 玩家指定目标：群法以主目标开头，其余按速度降序取；单体只取指定目标。
      let targets: UnitRuntime[];
      if (forcedTargetUid && effect.target === "allEnemies") {
        targets = orderedEnemyTargets(actor, units, maxTargets, forcedTargetUid);
      } else if (forcedTargetUid) {
        targets = units.filter(
          (target) => target.uid === forcedTargetUid && target.alive && !alreadyDead.has(target.uid),
        );
      } else {
        targets = pickTargets(actor, effect.target, units, rng, maxTargets).filter(
          (target) => target.alive && !alreadyDead.has(target.uid),
        );
      }
      for (const target of targets) {
        targetUids.add(target.uid);
        if (hasStatus(target, "seal")) {
          pushMiss(events, actor, target, element);
          continue;
        }
        const isSpell = skill.damageType === "magic";
        const spellBase = isSpell
          ? actor.classId === "xian" && skill.spellTier
            ? classicReferenceSpellBaseDamage(
              actor.level, skill.spellTier, spellMasteryValue(actor, skill),
            )
            : effectiveStat(actor, "atk") * effect.value
          : 0;
        const resistance = skill.category === "wind" ? "wind"
          : skill.category === "poison" ? "poison" : undefined;
        // 强法按系生效：只有施放对应系法术才享受该系加强
        const school = isSpell
          ? (["fire", "water", "thunder", "wind"] as const).find((s) => s === skill.category)
          : undefined;
        const res = resolveAttack(
          actor, target, effect.value, rng, element, isSpell, isSpell, spellBase,
          resistance, skill.usesFiveElements !== false, school,
        );
        const fixedFriendlyDamage = skill.id === "attack" && target.side === actor.side && !hasStatus(actor, "chaos");
        if (fixedFriendlyDamage) {
          res.missed = false;
          res.amount = 1;
          res.crit = false;
          res.frenzy = false;
          res.advantage = false;
        }
        if (res.missed) {
          pushMiss(events, actor, target, element);
          continue;
        }
        const guardUid = !isSpell ? st.guards[target.uid] : undefined;
        if (guardUid) targetUids.add(guardUid);
        applyDamage(actor, target, res, !isSpell, element, st, events, alreadyDead, fixedFriendlyDamage);
        if (!fixedFriendlyDamage) {
          applyNeidanProcs(actor, target, res, !isSpell, units, st, events, rng);
        }
      }
    } else if (effect.type === "debuff") {
      const targets = pickTargets(actor, effect.target, units, rng).filter(
        (target) => target.alive && !alreadyDead.has(target.uid),
      );
      for (const target of targets) {
        targetUids.add(target.uid);
        const stat = effect.stat ?? "def";
        const value = -Math.abs(effect.value);
        const duration = effect.duration ?? 2;
        target.buffs.push({ stat, value, duration });
        events.push({ t: "debuff", uid: target.uid, stat, value, duration });
      }
    } else if (effect.type === "buff") {
      const targets = pickTargets(actor, effect.target, units, rng, maxTargets).filter(
        (target) => target.alive && !alreadyDead.has(target.uid),
      );
      for (const target of targets) {
        targetUids.add(target.uid);
        const stat = effect.stat ?? "atk";
        const value = effect.value;
        const duration = effect.duration ?? 2;
        target.buffs.push({ stat, value, duration });
        events.push({
          t: "buff", uid: target.uid, stat, value, duration, sourceSkillId: skill.id,
        });
      }
    }
  }
  return targetUids;
}

function useBattleItem(
  st: BattleState,
  actor: UnitRuntime,
  action: Extract<PlayerAction, { kind: "item" }>,
  events: BattleEvent[],
): boolean {
  const item = itemById(action.itemId);
  if (!item?.use) return false;
  const target = st.units.find((u) => u.uid === (action.targetUid ?? actor.uid) && u.alive && u.side === "player");
  if (!target || (item.id === "pet_food" && target.race !== "beast")) return false;
  const hpAmount = item.use.hp ?? 0;
  const mpAmount = item.use.mp ?? 0;
  if (hpAmount <= 0 && mpAmount <= 0) return false;
  if (target.hp >= target.maxHp && target.mp >= target.maxMp) return false;
  const slot = st.bag.findIndex((entry) => entry?.itemId === item.id && entry.count > 0);
  if (slot < 0 || !removeFromBag(st.bag, slot, 1)) return false;

  if (hpAmount > 0 && target.hp < target.maxHp) {
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + hpAmount);
    events.push({ t: "heal", uid: target.uid, amount: target.hp - before, hpAfter: target.hp });
  }
  if (mpAmount > 0 && target.mp < target.maxMp) {
    target.mp = Math.min(target.maxMp, target.mp + mpAmount);
    events.push({ t: "mp", uid: target.uid, value: target.mp, max: target.maxMp });
  }
  return true;
}

function sleepBlocksAction(actor: UnitRuntime, action?: PlayerAction): boolean {
  if (!hasStatus(actor, "sleep")) return false;
  if (!action) return true;
  return action.kind !== "item" || (itemById(action.itemId)?.use?.hp ?? 0) <= 0;
}

function isValidManualTarget(
  actor: UnitRuntime,
  skill: SkillDef,
  st: BattleState,
  targetUid: string | undefined,
): boolean {
  if (targetUid === undefined) return true;
  const target = st.units.find((unit) => unit.uid === targetUid && unit.alive);
  if (!target) return false;
  if (skill.id === "attack") return target.uid !== actor.uid;
  return skill.targetRule === "allAllies"
    ? target.side === actor.side
    : target.side !== actor.side;
}

function chooseChaosTarget(actor: UnitRuntime, st: BattleState): string | undefined {
  const candidates = aliveOf(st.units, "player").concat(aliveOf(st.units, "enemy"))
    .filter((unit) => unit.uid !== actor.uid);
  return candidates.length > 0
    ? candidates[randomIndex(st.rng, candidates.length)].uid
    : undefined;
}

function emitSkillEvent(
  actor: UnitRuntime,
  skill: SkillDef,
  targetUids: Set<string>,
  events: BattleEvent[],
): void {
  events.push({
    t: "skill", uid: actor.uid, skillId: skill.id, skillName: skill.name,
    animKey: skill.animKey, ultimate: false, targetUids: [...targetUids],
    element: skill.element ?? actor.element,
  });
}

function grantSpellMastery(
  actor: UnitRuntime,
  skill: SkillDef,
  targetUids: Set<string>,
  events: BattleEvent[],
): void {
  if (actor.side !== "player" || !actor.classId || actor.classId === "chongwu"
    || !isSpellForUnit(skill.id, actor.defId) || targetUids.size === 0) return;
  const previous = spellMasteryValue(actor, skill);
  const next = Math.min(masteryCapForClass(actor.classId, actor.level), previous + 1);
  if (next <= previous) return;
  actor.spellMastery[skill.id] = next;
  events.push({ t: "mastery", uid: actor.uid, skillId: skill.id, value: next });
}

/**
 * 推进一个完整回合：所有我方单位分别下令，再按速度统一结算。
 * 单动作旧签名动态映射到当前主角，其余我方单位按职业自动行动。
 */
export function stepRound(st: BattleState, input: PlayerAction | BattleCommands): BattleEvent[] {
  const events: BattleEvent[] = [];
  if (st.winner) return events;
  const heroUid = playerHeroUid(st);
  const commands: BattleCommands = isPlayerAction(input)
    ? heroUid ? { [heroUid]: input } : {}
    : input;
  st.round += 1;
  st.defending.clear();
  st.guards = {};
  st.neidanCountered.clear();
  events.push({ t: "round", round: st.round });

  const { units, rng } = st;
  const playersAlive = () => aliveOf(units, "player");
  const enemiesAlive = () => aliveOf(units, "enemy");

  // 每回合按 SPD 降序；同 SPD 用开局固定的随机权重（第一回合随机、之后不变）
  const order = [...playersAlive(), ...enemiesAlive()].sort((a, b) => {
    const sa = effectiveStat(a, "spd");
    const sb = effectiveStat(b, "spd");
    if (sb !== sa) return sb - sa;
    return (st.speedTiebreak[b.uid] ?? 0) - (st.speedTiebreak[a.uid] ?? 0);
  });

  // 防御与保护从回合开始生效，避免高速敌人先手时绕过指令。
  for (const actor of order) {
    if (actor.side !== "player" || hasStatus(actor, "seal") || hasStatus(actor, "sleep") || hasStatus(actor, "chaos")) continue;
    const action = commands[actor.uid];
    if (action?.kind === "defend") st.defending.add(actor.uid);
    if (action?.kind === "protect") {
      const target = units.find((u) => u.uid === action.targetUid && u.alive && u.side === "player" && u.uid !== actor.uid);
      if (target) st.guards[target.uid] = actor.uid;
    }
  }

  for (const actor of order) {
    if (!actor.alive) continue;
    if (playersAlive().length === 0 || enemiesAlive().length === 0) break;
    events.push({ t: "turn", uid: actor.uid });
    const action = actor.side === "player" ? commands[actor.uid] : undefined;

    if (hasStatus(actor, "seal")) continue;
    if (hasStatus(actor, "chaos")) {
      const chaosTarget = chooseChaosTarget(actor, st);
      const targetUids = performSkill(actor, SKILLS.attack, st, events, chaosTarget);
      emitSkillEvent(actor, SKILLS.attack, targetUids, events);
      if (playersAlive().length === 0) st.winner = "enemy";
      else if (enemiesAlive().length === 0) st.winner = "player";
      continue;
    }
    if (sleepBlocksAction(actor, action)) continue;

    if (action?.kind === "defend") {
      st.defending.add(actor.uid);
      events.push({ t: "defend", uid: actor.uid });
      continue;
    }
    if (action?.kind === "protect") {
      const target = units.find((u) => u.uid === action.targetUid && u.alive && u.side === "player" && u.uid !== actor.uid);
      if (target) {
        st.guards[target.uid] = actor.uid;
        events.push({ t: "guard", uid: actor.uid, targetUid: target.uid });
      }
      continue;
    }
    if (action?.kind === "item") {
      if (useBattleItem(st, actor, action, events)) {
        const item = itemById(action.itemId)!;
        events.push({
          t: "skill", uid: actor.uid, skillId: "use_item", skillName: item.name,
          animKey: "wave", ultimate: false,
          targetUids: [action.targetUid ?? actor.uid], element: actor.element,
        });
      }
      continue;
    }

    // 蓝药：占用一回合，回蓝不攻击
    if (actor.side === "player" && action?.kind === "potion" && st.potions > 0 && actor.mp < actor.maxMp) {
      st.potions -= 1;
      actor.mp = Math.min(actor.maxMp, actor.mp + POTION_MP);
      events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
      events.push({
        t: "skill", uid: actor.uid, skillId: "potion", skillName: "服用蓝药",
        animKey: "wave", ultimate: false, targetUids: [actor.uid], element: actor.element,
      });
      continue;
    }

    // 逃跑：轮到主角才生效，成功率固定 86%（仍消费 1 次 rng 保持同 seed 可复现）
    if (actor.uid === heroUid && action?.kind === "flee") {
      const chance = 0.86;
      const success = rng() < chance;
      events.push({ t: "flee", uid: actor.uid, success, chance });
      if (success) {
        st.winner = "enemy";
        st.defending.clear();
        st.guards = {};
        events.push({ t: "end", winner: "enemy", rounds: st.round });
        return events;
      }
      continue;
    }

    let skill: SkillDef;
    let forcedTarget: string | undefined;
    const requestedAction = actor.side === "player"
      ? action ?? autoPlayerAction(actor, st)
      : undefined;
    if (actor.side === "player" && requestedAction) {
      const learned = actor.classId === "chongwu"
        ? petSpellsForLevel(actor.level).map((spell) => spell.id)
        : actor.classId ? learnedSpellsForUnit(actor.defId).map((spell) => spell.id) : [];
      const chosen = requestedAction.kind === "skill"
        ? SKILLS[requestedAction.skillId]
        : SKILLS.attack;
      if (!chosen) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "invalid" });
        continue;
      }
      if (requestedAction.kind === "skill" && !learned.includes(chosen.id)) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "unlearned" });
        continue;
      }
      if ((requestedAction.kind === "skill" || requestedAction.kind === "attack")
        && !isValidManualTarget(actor, chosen, st, requestedAction.targetUid)) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "invalid" });
        continue;
      }
      const cost = spellMpCost(chosen, spellMasteryValue(actor, chosen));
      if (actor.mp < cost) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "mp" });
        continue;
      }
      skill = chosen;
      if (requestedAction.kind === "skill" || requestedAction.kind === "attack") {
        forcedTarget = requestedAction.targetUid;
      }
      actor.mp = Math.max(0, actor.mp - cost);
      events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
    } else {
      skill = chooseEnemySkill(actor, rng);
      if (skill.id !== "attack") {
        const cost = spellMpCost(skill, spellMasteryValue(actor, skill));
        actor.mp = Math.max(0, actor.mp - cost);
        events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
      }
    }

    const targetUids = performSkill(actor, skill, st, events, forcedTarget);
    grantSpellMastery(actor, skill, targetUids, events);
    emitSkillEvent(actor, skill, targetUids, events);

    if (playersAlive().length === 0) st.winner = "enemy";
    else if (enemiesAlive().length === 0) st.winner = "player";
  }

  st.defending.clear();
  st.guards = {};

  // 回合末：Buff、控制与命中标记同步衰减；状态仅存在 BattleState，不进入会话。
  for (const u of units) {
    if (!u.alive) continue;
    u.buffs = u.buffs.filter((b) => {
      b.duration -= 1;
      return b.duration > 0;
    });
    // 控制状态照常递减（本回合刚施加的也消耗，即"从选择时起算"）；
    // 递减后发 status 事件（duration=剩余值，0 表示解除），供 UI 实时同步显示回合数。
    for (const status of u.statuses) status.duration -= 1;
    for (const status of u.statuses) {
      events.push({ t: "status", uid: u.uid, kind: status.kind, duration: Math.max(0, status.duration) });
    }
    u.statuses = u.statuses.filter((status) => status.duration > 0);
    u.empowerHitTurns = Math.max(0, u.empowerHitTurns - 1);
  }

  if (!st.winner) {
    if (playersAlive().length === 0) st.winner = "enemy";
    else if (enemiesAlive().length === 0) st.winner = "player";
    else if (st.round >= st.maxRounds) {
      const pHp = playersAlive().reduce((s, u) => s + u.hp, 0);
      const eHp = enemiesAlive().reduce((s, u) => s + u.hp, 0);
      st.winner = pHp >= eHp ? "player" : "enemy";
    }
  }
  if (st.winner) events.push({ t: "end", winner: st.winner, rounds: st.round });
  return events;
}

/** 自动玩家决策：人控魔辅仙攻，召唤兽保留最高可用法术优先。 */
function autoPlayerAction(actor: UnitRuntime, st: BattleState): PlayerAction {
  const foes = enemiesOf(actor, st.units);
  if (foes.length === 0) return { kind: "defend" };
  const firstFoe = foes[0].uid;
  if (actor.classId === "chongwu") {
    const spell = chooseAllySkill(actor);
    return spell.id === "attack"
      ? { kind: "attack", targetUid: firstFoe }
      : { kind: "skill", skillId: spell.id, targetUid: firstFoe };
  }
  if (!actor.classId) return { kind: "attack", targetUid: firstFoe };

  const affordable = learnedSpellsForUnit(actor.defId).filter((candidate) =>
    actor.mp >= spellMpCost(candidate, spellMasteryValue(actor, candidate)),
  );
  if (actor.classId === "ren") {
    const rotation = Math.max(0, st.round - 1);
    for (let offset = 0; offset < affordable.length; offset += 1) {
      const spell = affordable[(rotation + offset) % affordable.length];
      const target = spell.control
        ? foes.find((foe) => !hasStatus(foe, spell.control!))
        : firstFoe ? foes.find((foe) => foe.uid === firstFoe) : undefined;
      if (target) return { kind: "skill", skillId: spell.id, targetUid: target.uid };
    }
    return { kind: "attack", targetUid: firstFoe };
  }
  if (actor.classId === "mo") {
    const allies = aliveOf(st.units, "player");
    const haste = affordable.find((candidate) => candidate.id === "qiankunjiesu");
    const hasteTarget = allies.find((ally) => !hasPositiveBuff(ally, "spd"));
    if (haste && hasteTarget) {
      return { kind: "skill", skillId: haste.id, targetUid: hasteTarget.uid };
    }
    const weakness = affordable.find((candidate) => candidate.id === "hanqingmomo");
    const weaknessTarget = allies.find((ally) => !hasPositiveBuff(ally, "def"));
    if (weakness && weaknessTarget) {
      return { kind: "skill", skillId: weakness.id, targetUid: weaknessTarget.uid };
    }
    const empower = affordable.find((candidate) => candidate.id === "moshenfushen");
    const empowerTarget = allies.find((ally) => !hasPositiveBuff(ally, "atk"));
    if (empower && empowerTarget) {
      return { kind: "skill", skillId: empower.id, targetUid: empowerTarget.uid };
    }
    const drain = affordable.find((candidate) => candidate.id === "yanluozhuiming");
    return drain
      ? { kind: "skill", skillId: drain.id, targetUid: firstFoe }
      : { kind: "attack", targetUid: firstFoe };
  }

  // 仙族保持旧规则：仅选基础伤害大于1的最高阶，同阶按回合轮换。
  const spells = affordable.filter((candidate) => candidate.spellTier
    && classicReferenceSpellBaseDamage(
      actor.level, candidate.spellTier, spellMasteryValue(actor, candidate),
    ) > 1);
  const strongestTier = Math.max(0, ...spells.map((candidate) => candidate.spellTier ?? 0));
  const candidates = spells.filter((candidate) => candidate.spellTier === strongestTier);
  const spell = candidates.length > 0
    ? candidates[Math.max(0, st.round - 1) % candidates.length]
    : undefined;
  return spell
    ? { kind: "skill", skillId: spell.id, targetUid: firstFoe }
    : { kind: "attack", targetUid: firstFoe };
}

function autoPlayerCommands(st: BattleState): BattleCommands {
  const commands: BattleCommands = {};
  if (!st.units.some((unit) => unit.alive && unit.side === "enemy")) return commands;
  for (const actor of aliveOf(st.units, "player")) {
    commands[actor.uid] = autoPlayerAction(actor, st);
  }
  return commands;
}

/** 全量模拟薄包装：保持旧签名兼容 sim/回放调用 */
export function simulateBattle(setup: BattleSetup, catalog: EnemyCatalog): BattleResult {
  const st = createBattleState(setup, catalog);
  const allEvents: BattleEvent[] = [];
  while (!st.winner) {
    allEvents.push(...stepRound(st, autoPlayerCommands(st)));
  }
  return {
    events: allEvents,
    winner: st.winner!,
    rounds: st.round,
    survivors: [...aliveOf(st.units, "player"), ...aliveOf(st.units, "enemy")].map((u) => u.uid),
  };
}

/** 战报统计：按攻击者汇总伤害、暴击与击杀，供结算页回顾。 */
export interface BattleStat {
  attacker: string;
  damage: number;
  crits: number;
  kills: number;
  /** 被躲闪的次数 */
  misses: number;
  /** 命中次数（不含躲闪） */
  attacks: number;
}

export function summarizeBattle(events: BattleEvent[]): BattleStat[] {
  const map = new Map<string, BattleStat>();
  for (const ev of events) {
    if (ev.t === "drain") {
      const stat = map.get(ev.attacker)
        ?? { attacker: ev.attacker, damage: 0, crits: 0, kills: 0, misses: 0, attacks: 0 };
      stat.attacks += 1;
      stat.damage += ev.hpLoss;
      if (ev.dead) stat.kills += 1;
      map.set(ev.attacker, stat);
      continue;
    }
    if (ev.t !== "damage") continue;
    const who = ev.attacker ?? "?";
    const s = map.get(who) ?? { attacker: who, damage: 0, crits: 0, kills: 0, misses: 0, attacks: 0 };
    if (ev.missed) {
      s.misses += 1;
    } else {
      s.attacks += 1;
      s.damage += ev.amount;
      if (ev.crit) s.crits += 1;
      if (ev.dead) s.kills += 1;
    }
    map.set(who, s);
  }
  return [...map.values()].sort((a, b) => b.damage - a.damage);
}
