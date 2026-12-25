/** 自动决策：召唤兽/敌人选法、玩家单位（人/魔/仙）自动出招。 */
import { classicReferenceSpellBaseDamage } from "../../data/units";
import { SKILLS, learnedSpellsForUnit, petSpellsForLevel, spellMpCost, type SkillDef } from "../../data/skills";
import type { UnitRuntime, BattleState, BattleCommands, PlayerAction } from "./types";
import { aliveOf, enemiesOf, hasPositiveBuff, hasStatus, spellMasteryValue } from "./units";

/** 未手动下令的召唤兽自动使用已掌握且蓝量足够的最强法术，否则普攻。 */
export function chooseAllySkill(actor: UnitRuntime): SkillDef {
  if (actor.classId !== "chongwu") return SKILLS.attack;
  return petSpellsForLevel(actor.level)
    .reverse()
    .find((skill) => actor.mp >= spellMpCost(skill, spellMasteryValue(actor, skill))) ?? SKILLS.attack;
}

/** 敌人 AI：随机放蓝量足够的自带技能或普攻 */
export function chooseEnemySkill(actor: UnitRuntime, rng: () => number): SkillDef {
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

/** 自动玩家决策：人控魔辅仙攻，召唤兽保留最高可用法术优先。 */
export function autoPlayerAction(actor: UnitRuntime, st: BattleState): PlayerAction {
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

export function autoPlayerCommands(st: BattleState): BattleCommands {
  const commands: BattleCommands = {};
  if (!st.units.some((unit) => unit.alive && unit.side === "enemy")) return commands;
  for (const actor of aliveOf(st.units, "player")) {
    commands[actor.uid] = autoPlayerAction(actor, st);
  }
  return commands;
}
