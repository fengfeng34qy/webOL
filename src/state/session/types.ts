/** 会话数据类型：单位进度、货币、装备/背包、会话根对象。 */
import type { NeidanInstance, PetNeidan } from "../../data/neidans";
import type { AttributePoints } from "../../data/units";
import type { Bag } from "../../data/items";
import type { SpellMastery } from "../../data/skills";
import type { EquipInstance, EquippedMap } from "../../data/equipment";
export type UnitKind = "hero" | "pet";
export type CurrencyCode = "silver";

export interface UnitProgress {
  unitId: string;
  kind: UnitKind;
  name?: string;
  level: number;
  exp: number;
  idle: boolean;
  /** 退出战斗后保留的当前气血/法力；升级、换装只钳制上限，不自动回满。 */
  hp: number;
  mp: number;
  attributes: AttributePoints;
  unallocatedPoints: number;
  /** 英雄按职业维护法术熟练度；召唤兽为空 */
  spellMastery: SpellMastery;
  /** 召唤兽实例成长率（未设置时用模板 PET_INITIAL.growth 兜底） */
  growth?: number;
  /** 召唤兽初值 */
  initial?: { hp: number; mp: number; atk: number; spd: number };
  /** 召唤兽亲密度 */
  affinity?: number;
  /** 召唤兽内丹（最多3个生效槽） */
  neidans?: PetNeidan[];
}

export interface CurrencyBalance {
  code: CurrencyCode;
  name: string;
  precision: number;
  amount: number;
}

export interface EquipmentState {
  /** 装备实例池；每个实例有唯一 instanceUid */
  owned: EquipInstance[];
  equipped: EquippedMap;
}

export interface BagState {
  capacity: number;
  slots: Bag;
}

export interface GameSessionState {
  sessionId: string;
  /** 用户标识：暂时取电脑唯一标识（见 /api/user-id） */
  userId: string;
  scenarioId: string;
  chapterId: number;
  clearedLevelIds: string[];
  levelStars: Record<string, number>;
  currencies: Record<CurrencyCode, CurrencyBalance>;
  units: UnitProgress[];
  equipment: EquipmentState;
  /** 召唤兽内丹实例池；背包格/已服内丹通过 instanceUid 关联 */
  neidanInstances: NeidanInstance[];
  bag: BagState;
}
