/** 单次出手的技能效果分派与战斗道具/事件辅助。 */
import { classicReferenceSpellBaseDamage } from "../../data/units";
import { isSpellForUnit, masteryCapForClass, type SkillDef } from "../../data/skills";
import { itemById, removeFromBag } from "../../data/items";
import type { UnitRuntime, BattleState, BattleEvent, PlayerAction } from "./types";
import { effectiveStat, hasStatus, skillTargetLimit, spellMasteryValue } from "./units";
import { pickTargets, orderedEnemyTargets, pushMiss } from "./targeting";
import { resolveAttack, applyDamage, applyNeidanProcs } from "./formulas";
import { performControl, performAllyBuffs, performDrain } from "./control";

/** 执行单个角色的出手（技能效果结算），返回本次实际选取的目标 uid。 */
export function performSkill(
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

export function useBattleItem(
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

export function emitSkillEvent(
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

export function grantSpellMastery(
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
