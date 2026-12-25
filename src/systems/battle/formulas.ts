/** 伤害与命中结算：五行/强克/官方仙法链、普攻、受击与内丹触发。 */
import { ELEMENT_COUNTER, type Element, type ElementDistribution } from "../../data/units";
import { clamp } from "../../shared/math";
import type { SpellSchool } from "../../data/equip/types";
import type { UnitRuntime, BattleState, BattleEvent } from "./types";
import { effectiveStat, hasStatus, wakeFromSleep } from "./units";

/**
 * 人法命中与抗性修正在此集中维护。免费版官网没有公开完整公式，
 * 以下全部是本地暂行参数，不能作为官方机制证据。
 */
export const CLASS_SPELL_VERIFICATION = {
  official: false,
  control: {
    baseHitChance: 0.92,
    levelPenaltyPerLevel: 0.002,
    resistancePenaltyPerPoint: 0.005,
    minHitChance: 0.35,
    maxHitChance: 0.95,
    maxDurationTurns: 8,
    durationPolicy: "使用 SkillDef.controlMaxTurns，同类重施取较长值",
  },
  buff: {
    maxDurationTurns: 8,
    percentageScale: 100,
  },
  empower: {
    hitFormulaImplemented: false,
    note: "empowerHitTurns 仅记录持续回合，不伪称官网命中增益公式",
  },
  drain: {
    ratesSource: "SkillDef.drainRates",
    note: "HP/MP 比例由技能数据提供，属于待核实本地参数",
  },
} as const;

interface DamageResult {
  missed: boolean;
  amount: number;
  crit: boolean;
  frenzy: boolean;
  advantage: boolean;
}

function spellResistance(
  target: UnitRuntime,
  element: Element,
  resistance?: keyof UnitRuntime["resistances"],
): number {
  if (resistance) return target.resistances[resistance];
  switch (element) {
    case "fire": return target.resistances.fire;
    case "metal": return target.resistances.thunder;
    case "water": return target.resistances.water;
    default: return 0;
  }
}

/** 官网五行修正：1 + 40% × (施法方克目标值 - 目标克施法方值)，最低为1。 */
export function fiveElementMultiplier(
  attacker: ElementDistribution,
  defender: ElementDistribution,
): number {
  const elements: Element[] = ["metal", "wood", "water", "fire", "earth"];
  const attack = elements.reduce((sum, element) =>
    sum + attacker[element] * defender[ELEMENT_COUNTER[element]], 0);
  const defense = elements.reduce((sum, element) =>
    sum + defender[element] * attacker[ELEMENT_COUNTER[element]], 0);
  return 1 + 0.4 * Math.max(0, (attack - defense) / 10000);
}

/** 官网强力克：逐五行项 (1 + 强克点数 × 目标五行点数 / 10000) 相乘。 */
export function strongCounterMultiplier(
  counter: Partial<Record<Element, number>>,
  defender: ElementDistribution,
): number {
  const elements: Element[] = ["metal", "wood", "water", "fire", "earth"];
  return elements.reduce((multiplier, element) =>
    multiplier * (1 + (counter[element] ?? 0) * defender[element] / 10000), 1);
}

export interface MagicDamageInput {
  baseDamage: number;
  resistance: number;
  ignore: number;
  power: number;
  flatDamage: number;
  spellDefense: number;
  fiveElement: number;
  strongCounter: number;
  frenzy: number;
}

/** 官网结算顺序；官网四个实测样例复算一致采用最终截断取整。 */
export function resolveMagicDamage(input: MagicDamageInput): number {
  let damage = input.baseDamage
    * (1 + input.ignore / 100 - input.resistance / 100)
    * (1 + input.power / 100);

  damage += input.flatDamage - input.spellDefense;
  damage *= input.fiveElement * input.strongCounter * input.frenzy;
  return Math.max(1, Math.floor(damage));
}

/** 命中与伤害的 RNG 消费收口；仙法无官网证实的随机伤害浮动。 */
export function resolveAttack(
  attacker: UnitRuntime,
  defender: UnitRuntime,
  multiplier: number,
  rng: () => number,
  element: Element,
  noDodge: boolean,
  magic: boolean,
  spellBase: number,
  resistance?: keyof UnitRuntime["resistances"],
  usesFiveElements = true,
  school?: SpellSchool,
): DamageResult {
  if (!noDodge) {
    // 暗度陈仓：攻击方忽视目标部分躲闪（内丹已加成到 attacker.hit / defender.dodge）
    const ignoreDodge = attacker.neidanSkills.ignoreDodgeCounter?.rate ?? 0;
    const effectiveDodge = Math.max(0, defender.dodge - ignoreDodge);
    const hitChance = clamp(attacker.hit - effectiveDodge, 0.05, 0.95);
    if (rng() >= hitChance) return { missed: true, amount: 0, crit: false, frenzy: false, advantage: false };
  } else {
    rng();
  }

  const fiveElement = usesFiveElements ? fiveElementMultiplier(attacker.elements, defender.elements) : 1;
  const advantage = fiveElement > 1;
  if (magic) {
    const frenzy = rng() < clamp(attacker.spellFrenzy, 0, 1);
    const amount = resolveMagicDamage({
      baseDamage: spellBase,
      resistance: spellResistance(defender, element, resistance),
      // 分系忽视：仅对应系法术享受该系忽视
      ignore: school ? (attacker.spellIgnoreBySchool[school as keyof typeof attacker.spellIgnoreBySchool] ?? 0) : attacker.spellIgnore,
      // 官方口径：仅对应系的加强生效；未指定系（人魔法术等）沿用旧统一强法
      power: school ? (attacker.spellPowerBySchool[school] ?? 0) : attacker.spellPower,
      flatDamage: attacker.spellDamage,
      spellDefense: defender.spellDefense,
      fiveElement,
      strongCounter: usesFiveElements ? strongCounterMultiplier(attacker.spellCounter, defender.elements) : 1,
      frenzy: frenzy ? 1 + attacker.spellFrenzyDegree : 1,
    });
    return { missed: false, amount, crit: false, frenzy, advantage };
  }

  const atk = effectiveStat(attacker, "atk");
  const def = effectiveStat(defender, "def");
  let damage = Math.max(1, atk * multiplier - def * 0.6);
  damage *= Math.max(0, 1 - defender.resistances.physical / 100);
  damage *= fiveElement;
  const crit = rng() < clamp(attacker.crit, 0, 0.6);
  if (crit) damage *= 1.5;
  damage *= 0.95 + rng() * 0.1;
  return { missed: false, amount: Math.max(1, Math.round(damage)), crit, frenzy: false, advantage };
}

export function applyDamage(
  attacker: UnitRuntime,
  target: UnitRuntime,
  res: DamageResult,
  physical: boolean,
  element: Element,
  st: BattleState,
  events: BattleEvent[],
  deadTargets: Set<string>,
  fixedFriendlyDamage = false,
): void {
  if (res.missed || res.amount <= 0) return;
  let amount = res.amount;
  if (physical && !fixedFriendlyDamage && st.defending.has(target.uid)) amount = Math.max(1, Math.floor(amount * 0.5));

  const guardUid = physical && !fixedFriendlyDamage ? st.guards[target.uid] : undefined;
  const guard = guardUid
    ? st.units.find((u) => u.uid === guardUid && u.alive && !hasStatus(u, "seal"))
    : undefined;
  const portions: Array<{ unit: UnitRuntime; amount: number }> = [];
  if (guard && guard.uid !== target.uid) {
    const guarded = Math.max(1, Math.round(amount * 0.7));
    portions.push({ unit: guard, amount: guarded });
    if (amount - guarded > 0) portions.push({ unit: target, amount: amount - guarded });
  } else {
    portions.push({ unit: target, amount });
  }

  for (const portion of portions) {
    const victim = portion.unit;
    if (hasStatus(victim, "seal")) {
      events.push({
        t: "damage", uid: victim.uid, attacker: attacker.uid,
        amount: 0, crit: false, frenzy: false, missed: true,
        hpAfter: victim.hp, dead: false, advantage: false, element,
      });
      continue;
    }
    victim.hp = Math.max(0, victim.hp - portion.amount);
    const dead = victim.hp <= 0;
    events.push({
      t: "damage", uid: victim.uid, attacker: attacker.uid,
      amount: portion.amount, crit: res.crit, frenzy: res.frenzy, missed: false,
      hpAfter: victim.hp, dead, advantage: res.advantage, element,
    });
    wakeFromSleep(victim, events);
    if (dead && !deadTargets.has(victim.uid)) {
      victim.alive = false;
      deadTargets.add(victim.uid);
      events.push({ t: "death", uid: victim.uid });
    }
  }
}

/**
 * 内丹技能命中后结算：浩然正气（法力反噬伤敌）/ 隔山打牛（溅射）/ 借力打力（受击反击）。
 * 只在物理命中后调用；无对应技能或 rate<=0 时完全不消费 rng（保证既有战斗断言不漂移）。
 */
export function applyNeidanProcs(
  actor: UnitRuntime,
  target: UnitRuntime,
  res: DamageResult,
  physical: boolean,
  units: UnitRuntime[],
  st: BattleState,
  events: BattleEvent[],
  rng: () => number,
): void {
  if (!physical || res.missed || res.amount <= 0) return;

  // 浩然正气：rng<rate → 按自身法力上限的 power% 给目标造成气血伤害（目标 MP 不扣）
  const mf = actor.neidanSkills.manaFeedback;
  if (mf && mf.rate > 0 && target.alive) {
    if (rng() < mf.rate) {
      const amount = Math.max(1, Math.round(actor.maxMp * mf.power));
      target.hp = Math.max(0, target.hp - amount);
      const dead = target.hp <= 0;
      events.push({
        t: "damage", uid: target.uid, attacker: actor.uid,
        amount, crit: false, frenzy: false, missed: false,
        hpAfter: target.hp, dead, advantage: false,
      });
      if (dead) { target.alive = false; events.push({ t: "death", uid: target.uid }); }
    }
  }

  // 隔山打牛：rng<rate → 对另一个存活敌方（非目标、非友军）追加本次物理伤害的 power%
  const splash = actor.neidanSkills.splash;
  if (splash && splash.rate > 0) {
    if (rng() < splash.rate) {
      const others = units.filter((u) => u.alive && u.side !== actor.side && u.uid !== target.uid);
      if (others.length) {
        const victim = others[Math.floor(rng() * others.length) % others.length];
        const amount = Math.max(1, Math.round(res.amount * splash.power));
        victim.hp = Math.max(0, victim.hp - amount);
        const dead = victim.hp <= 0;
        events.push({
          t: "damage", uid: victim.uid, attacker: actor.uid,
          amount, crit: false, frenzy: false, missed: false,
          hpAfter: victim.hp, dead, advantage: false,
        });
        if (dead) { victim.alive = false; events.push({ t: "death", uid: victim.uid }); }
      }
    }
  }

  // 借力打力：目标存活、本回合未反击过、rng<rate → 对攻击者追加半伤反击
  const counter = target.neidanSkills.counter;
  if (counter && counter.rate > 0 && target.alive && !st.neidanCountered.has(target.uid)) {
    if (rng() < counter.rate) {
      st.neidanCountered.add(target.uid);
      const amount = Math.max(1, Math.round(effectiveStat(target, "atk") * counter.power));
      actor.hp = Math.max(0, actor.hp - amount);
      const dead = actor.hp <= 0;
      events.push({
        t: "damage", uid: actor.uid, attacker: target.uid,
        amount, crit: false, frenzy: false, missed: false,
        hpAfter: actor.hp, dead, advantage: false,
      });
      if (dead) { actor.alive = false; events.push({ t: "death", uid: actor.uid }); }
    }
  }
}
