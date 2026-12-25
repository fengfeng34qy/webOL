/** 会话读取辅助：主角/银两/背包/装备/气血与内丹摘要。 */
import { sessionProvider } from "./provider";
import { GameSessionState } from "./types";
import { PLAYER_UNITS, playerStatsAt, unitDisplayName } from "../../data/units";
import type { Bag } from "../../data/items";
import { loadoutBonuses } from "../../data/equipment";
import { aggregateNeidans, applyNeidanToStats } from "../../data/neidans";
import type { EquipLoadout } from "../../data/equipment";
export function sessionHero(session: GameSessionState): { id: string; name: string } {
  const hero = session.units.find((unit) => unit.kind === "hero");
  if (!hero) throw new Error("会话缺少主角");
  return { id: hero.unitId, name: unitDisplayName(hero) };
}

export function silverAmount(session: GameSessionState): number {
  return session.currencies.silver.amount;
}

export function cloneBag(bag: Bag): Bag {
  return bag.map((slot) => slot ? { ...slot } : null);
}

export function equipmentLoadout(session: GameSessionState): EquipLoadout {
  return {
    equipped: session.equipment.equipped,
    instances: session.equipment.owned,
  };
}

export function unitMaxStats(session: GameSessionState, unitId: string): ReturnType<typeof playerStatsAt> {
  const unit = session.units.find((entry) => entry.unitId === unitId);
  const classId = PLAYER_UNITS[unitId]?.classId;
  if (!unit || !classId) throw new Error(`unknown player unit: ${unitId}`);
  // 召唤兽不穿人物装备，避免继承人物装备属性（防御/气血等）
  const bonus = classId === "chongwu" ? loadoutBonuses({}) : loadoutBonuses(equipmentLoadout(session));
  const base = playerStatsAt(classId, unit.level, unit.attributes, bonus);
  return classId === "chongwu" ? applyNeidanToStats(base, aggregateNeidans(unit.neidans)) : base;
}

export interface UnitVitals {
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
}

export function unitVitals(session: GameSessionState, unitId: string): UnitVitals {
  const unit = session.units.find((entry) => entry.unitId === unitId);
  const max = unitMaxStats(session, unitId);
  return {
    hp: Math.max(0, Math.min(max.hp, unit?.hp ?? max.hp)),
    mp: Math.max(0, Math.min(max.mp, unit?.mp ?? max.mp)),
    maxHp: max.hp,
    maxMp: max.mp,
  };
}

export function clampUnitVitals(session: GameSessionState): void {
  for (const unit of session.units) {
    const max = unitMaxStats(session, unit.unitId);
    unit.hp = Math.max(0, Math.min(max.hp, Math.floor(unit.hp ?? max.hp)));
    unit.mp = Math.max(0, Math.min(max.mp, Math.floor(unit.mp ?? max.mp)));
  }
}

/**
 * 读取当前会话快照：mutate 会整体替换会话对象，闭包里的 session 是旧快照。
 * 面板在换装/加点后需要读最新值时统一走这里。
 */
export function liveSession(fallback: GameSessionState): GameSessionState {
  return sessionProvider.getCurrent() ?? fallback;
}

/** 从背包格解析内丹实例摘要（保留 pet_neidan + instanceUid 双守卫，兼容旧存档） */
export function neidanBriefOfSlot(
  session: GameSessionState,
  slot: NonNullable<Bag[number]>,
): { templateId: string; level: number } | undefined {
  if (slot.itemId !== "pet_neidan" || !slot.instanceUid) return undefined;
  const inst = (session.neidanInstances ?? []).find((e) => e.instanceUid === slot.instanceUid);
  return inst ? { templateId: inst.templateId, level: inst.level } : undefined;
}
