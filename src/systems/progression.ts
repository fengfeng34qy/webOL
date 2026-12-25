/** 成长与结算 —— 策划案 5.2 / 7.3 */

import { expToNext, addLevelAttributes, PLAYER_UNITS, type ClassId } from "../data/units";
import {
  initialSpellMasteryForUnit,
  masteryCapForClass,
  type SpellMastery,
} from "../data/skills";
import type { GameSessionState } from "../state/session";
import { neidanExpToNext } from "../data/neidans";

export interface BattleReward {
  gold: number;
  exp: number;
  stars: number;
}

/** 通关奖励：经验按关卡类型 */
export function rewardFor(type: "normal" | "elite" | "boss"): { gold: number; exp: number } {
  if (type === "boss") return { gold: 500, exp: 180 };
  if (type === "elite") return { gold: 200, exp: 100 };
  return { gold: 100, exp: 40 };
}

/** 星级：通关1星 + 无人阵亡 +1星 + ≤20回合 +1星 */
export function calcStars(
  winner: "player" | "enemy",
  playersTotal: number,
  playersAlive: number,
  rounds: number,
): number {
  if (winner !== "player") return 0;
  let stars = 1;
  if (playersAlive >= playersTotal) stars += 1;
  if (rounds <= 20) stars += 1;
  return stars;
}

/** 升级只补足并钳制本职业法术，不把其他职业（尤其仙法）带入熟练度。 */
function masteryAfterLevelUp(
  classId: ClassId,
  unitId: string,
  level: number,
  current: SpellMastery,
): SpellMastery {
  const initial = initialSpellMasteryForUnit(unitId, level);
  const cap = masteryCapForClass(classId, level);
  return Object.fromEntries(Object.entries(initial).map(([skillId, initialValue]) => {
    const previous = current[skillId];
    const retained = Number.isInteger(previous) && previous > 0 ? previous : 0;
    return [skillId, Math.min(cap, Math.max(initialValue, retained))];
  }));
}

/** 结算会话：经验升级、银两、星级、通关标记。返回升级信息供演出 */
export function applyVictory(
  session: GameSessionState,
  levelId: string,
  type: "normal" | "elite" | "boss",
  stars: number,
  goldOverride?: number,
): { leveled: Record<string, number> } {
  const { gold, exp } = rewardFor(type);
  session.currencies.silver.amount += goldOverride ?? gold;

  const leveled: Record<string, number> = {};
  for (const unit of session.units) {
    unit.exp += exp;
    let ups = 0;
    while (unit.exp >= expToNext(unit.level)) {
      unit.exp -= expToNext(unit.level);
      unit.level += 1;
      ups += 1;
    }
    if (ups > 0) {
      unit.attributes = addLevelAttributes(unit.attributes, ups);
      unit.unallocatedPoints += ups * 4;
      const classId = PLAYER_UNITS[unit.unitId]?.classId;
      if (unit.kind === "hero" && classId && classId !== "chongwu") {
        unit.spellMastery = masteryAfterLevelUp(classId, unit.unitId, unit.level, unit.spellMastery);
      } else {
        unit.spellMastery = {};
      }
      leveled[unit.unitId] = ups;
    }
    // 内丹经验：仅参战召唤兽的内丹随召唤兽获得经验同步成长（0.25 倍）
    if (unit.kind === "pet" && !unit.idle && unit.neidans?.length) {
      const gain = Math.round(exp * 0.25);
      for (const nd of unit.neidans) {
        nd.exp += gain;
        while (nd.level < 100 && nd.exp >= neidanExpToNext(nd.level)) {
          nd.exp -= neidanExpToNext(nd.level);
          nd.level += 1;
        }
        if (nd.level >= 100) nd.exp = 0;
      }
    }
  }

  if (!session.clearedLevelIds.includes(levelId)) session.clearedLevelIds.push(levelId);
  const prev = session.levelStars[levelId] ?? 0;
  if (stars > prev) session.levelStars[levelId] = stars;

  return { leveled };
}

/** 战败安慰奖励：按关卡类型与回合数给少量银两，避免卡关零收益劝退 */
export function consolationGold(type: "normal" | "elite" | "boss", rounds: number): number {
  const base = rewardFor(type).gold;
  return Math.max(10, Math.round((base * 0.25 + rounds * 2) / 5) * 5);
}
