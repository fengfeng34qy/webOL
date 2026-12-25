/** 目标选择与合法性校验。 */
import type { SkillDef } from "../../data/skills";
import type { Element } from "../../data/units";
import type { UnitRuntime, BattleState, BattleEvent } from "./types";
import { aliveOf, enemiesOf, alliesOf, effectiveStat, hasPositiveBuff, randomIndex } from "./units";

export function pickTargets(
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

export function pushMiss(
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
export function orderedEnemyTargets(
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

export function orderedAllyTargets(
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

export function isValidManualTarget(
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

export function chooseChaosTarget(actor: UnitRuntime, st: BattleState): string | undefined {
  const candidates = aliveOf(st.units, "player").concat(aliveOf(st.units, "enemy"))
    .filter((unit) => unit.uid !== actor.uid);
  return candidates.length > 0
    ? candidates[randomIndex(st.rng, candidates.length)].uid
    : undefined;
}
