/**
 * 装备数据核心类型 —— 模板 / 实例分离模型。
 *
 * 铁律：
 *  1. 模板只读，运行时永不修改；
 *  2. instanceUid 是实例唯一身份，穿戴/移动/持久化一律以它为准；
 *  3. name 仅用于展示与分组，不作为身份。
 */

import type { AttributePoints, Resistances } from "../units";

/** 12 个装备部位 */
export type EquipSlot =
  | "cloak" | "helm" | "weapon" | "armor" | "trinket" | "shoes"
  | "mask" | "necklace" | "lring" | "rring" | "belt" | "amulet";

export interface EquipSlotDef {
  slot: EquipSlot;
  name: string;
  side: "left" | "right";
  row: number;
}

/** 法术系别：官方强法按系分别加强，仅对应系法术享受 */
export type SpellSchool = "fire" | "water" | "thunder" | "wind";

/** 四系强法（百分比点数，如 48 表示 +48%） */
export type SpellPowerBySchool = Record<SpellSchool, number>;

/** 装备属性加成（兼容旧结构） */
export interface EquipBonus {
  hp?: number;
  mp?: number;
  atk?: number;
  def?: number;
  spd?: number;
  hpPct?: number;
  mpPct?: number;
  /** 旧统一强法：兼容读取，汇总时归入火系 */
  spellPower?: number;
  /** 分系强法（官方口径：加强火/水/雷/风） */
  spellPowerBySchool?: Partial<SpellPowerBySchool>;
  hitPenalty?: number;
  attributes?: Partial<AttributePoints>;
  resistances?: Partial<Resistances>;
  /** 分系强法（DB 扁平键） */
  spellPowerFire?: number;
  spellPowerWater?: number;
  spellPowerThunder?: number;
  spellPowerWind?: number;
  /** 忽视人法抗混/冰/睡/毒（官方炼化属性） */
  spellIgnoreChaos?: number;
  spellIgnoreIce?: number;
  spellIgnoreSleep?: number;
  spellIgnorePoison?: number;
  /** 忽视仙法抗性（分系） */
  spellIgnoreFire?: number;
  spellIgnoreWater?: number;
  spellIgnoreThunder?: number;
  spellIgnoreWind?: number;
  /** 强力克五行 */
  counterMetal?: number;
  counterWood?: number;
  counterWater?: number;
  counterFire?: number;
  counterEarth?: number;
}

export interface EquipmentRequirements {
  level: number;
  gender?: "female" | "male";
  attributes?: Partial<AttributePoints>;
}

export type SourceType = "mock" | "drop" | "quest" | "craft" | "shop" | "event";

export interface SourceDef {
  key: SourceType;
  name: string;
  boundByDefault: boolean;
}

/** 装备模板（只读配置） */
export interface EquipTemplate {
  templateId: string;
  name: string;
  slot: EquipSlot;
  iconKey: string;
  color: number;
  requirements: EquipmentRequirements | null;
  /** 佩戴要求的展示文案（来自 mock.json，无要求时为空串） */
  requirementText: string;
  sourceAllow: SourceType[];
  stackable: boolean;
  baseDesc: string;
}

/** 装备实例（运行时数据）——官方装备属性炼化产生，全部存在实例上 */
export interface EquipInstance {
  /** 唯一实例 id */
  instanceUid: string;
  templateId: string;
  /** 实例显示名（诛仙/神羽等），来自 DB */
  displayName: string;
  /** 实例全部属性（JSON），如 {atk:2500, spellPowerFire:48, spellIgnoreChaos:12} */
  bonuses: EquipBonus;
  /** 实例佩戴属性要求（JSON，如 {spirit:400}）；等级/性别仍在模板 */
  requirements?: Partial<AttributePoints>;
  source: SourceType;
  bound: boolean;
  obtainedFrom: string;
  obtainedAt: string | null;
  /** 生成种子，0 表示手工配置 */
  rollSeed: number;
  note: string | null;
}

/** 已穿戴装备：slot → instanceUid */
export type EquippedMap = Partial<Record<EquipSlot, string>>;

export interface EquipTotals {
  hp: number;
  mp: number;
  atk: number;
  def: number;
  spd: number;
  hpPct: number;
  mpPct: number;
  /** 旧统一强法（保留兼容，语义上等于火系） */
  spellPower: number;
  /** 分系强法，百分比点数 */
  spellPowerBySchool: SpellPowerBySchool;
  /** 分系忽视（仙法四系+人法四项） */
  spellIgnoreBySchool: SpellPowerBySchool & { chaos: number; ice: number; sleep: number; poison: number };
  /** 强力克五行 */
  counterMetal: number;
  counterWood: number;
  counterWater: number;
  counterFire: number;
  counterEarth: number;
  hitPenalty: number;
  attributes: AttributePoints;
  resistances: Resistances;
}

export interface EquipLoadout {
  equipped?: EquippedMap;
  /** 当前会话的装备实例池，用于按 uid 解析属性 */
  instances?: EquipInstance[];
}
