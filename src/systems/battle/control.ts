/** 人法控制、友方增益与百分比吸取结算。 */
import { clamp } from "../../shared/math";
import type { ControlKind, SkillDef } from "../../data/skills";
import type { UnitRuntime, BattleState, BattleEvent } from "./types";
import { hasStatus, skillTargetLimit, wakeFromSleep } from "./units";
import { orderedEnemyTargets, orderedAllyTargets, pushMiss } from "./targeting";
import { CLASS_SPELL_VERIFICATION } from "./formulas";

export function performControl(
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

export function performAllyBuffs(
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

export function performDrain(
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
