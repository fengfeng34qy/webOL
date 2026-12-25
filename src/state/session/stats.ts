/** 会话装备/最大值计算（不依赖 Provider，避免模块循环依赖）。 */
import { GameSessionState } from "./types";
import { PLAYER_UNITS, playerStatsAt } from "../../data/units";
import { loadoutBonuses, type EquipLoadout } from "../../data/equipment";
import { aggregateNeidans, applyNeidanToStats } from "../../data/neidans";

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
