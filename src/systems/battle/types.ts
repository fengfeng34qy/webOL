/** 战斗引擎数据类型：单位运行时、事件、指令、战斗状态。 */
import type {
  ClassId, Element, Race, AttributePoints, Resistances, ElementDistribution,
} from "../../data/units";
import type { EquippedMap } from "../../data/equipment";
import type { ControlKind, SpellMastery } from "../../data/skills";
import type { Bag } from "../../data/items";
import type { SpellPowerBySchool } from "../../data/equip/types";
import type { NeidanSkillType, Realm, PetNeidan } from "../../data/neidans";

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


export function isPlayerAction(input: PlayerAction | BattleCommands): input is PlayerAction {
  return "kind" in input;
}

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
