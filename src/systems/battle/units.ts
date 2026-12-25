/** 单位构建与运行时属性读取：buildUnits / effectiveStat / 熟练度 / 胜负辅助。 */
import {
  CLASSES, PLAYER_UNITS, playerStatsAt,
  type Element, type ElementDistribution,
} from "../../data/units";
import { clamp } from "../../shared/math";
import { loadoutBonuses } from "../../data/equipment";
import { initialSpellMasteryForUnit, masteryCapForClass, spellTargetCount, type SkillDef, type ControlKind } from "../../data/skills";
import { emptyBag } from "../../data/items";
import { aggregateNeidans, applyNeidanToStats } from "../../data/neidans";
import { makeRng } from "./rng";
import type { UnitRuntime, BattleSetup, EnemyCatalog, BattleState, Side, BattleEvent } from "./types";

const EMPTY_ELEMENTS: ElementDistribution = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };

function elementsFromElement(element: Element): ElementDistribution {
  return { ...EMPTY_ELEMENTS, [element]: 100 };
}

export function buildUnits(setup: BattleSetup, catalog: EnemyCatalog): UnitRuntime[] {
  const units: UnitRuntime[] = [];

  for (const slot of setup.players) {
    const def = PLAYER_UNITS[slot.unitId];
    if (!def || !def.classId) throw new Error(`unknown player unit: ${slot.unitId}`);
    const cls = CLASSES[def.classId];
    // 召唤兽不穿人物装备：BattleScene 传入的人物装备池只对主角生效，
    // 否则召唤兽会错误继承高防御装备导致被打只掉 1 点。
    const bonus = def.classId === "chongwu" ? loadoutBonuses({}) : loadoutBonuses(slot.equip);
    const rawBase = playerStatsAt(def.classId, slot.level, slot.attributes, bonus);
    const neidanAgg = def.classId === "chongwu" ? aggregateNeidans(slot.neidans) : aggregateNeidans(undefined);
    const base = def.classId === "chongwu" ? applyNeidanToStats(rawBase, neidanAgg) : rawBase;
    const hp = Math.max(0, Math.min(base.hp, slot.hp ?? base.hp));
    const mp = Math.max(0, Math.min(base.mp, slot.mp ?? base.mp));
    units.push({
      uid: `p_${slot.unitId}`,
      defId: slot.unitId,
      name: slot.name?.trim() || def.name,
      side: "player",
      classId: def.classId,
      level: slot.level,
      row: slot.row,
      col: slot.col,
      hp,
      maxHp: base.hp,
      atk: base.atk,
      def: base.def,
      spd: base.spd,
      crit: base.crit,
      dodge: base.dodge,
      hit: base.hit,
      mp,
      maxMp: base.mp,
      element: cls.element,
      race: cls.race,
      elements: { ...base.elements },
      spellMastery: {
        ...initialSpellMasteryForUnit(def.id, slot.level),
        ...slot.spellMastery,
      },
      statuses: [],
      empowerHitTurns: 0,
      spellIgnore: 0,
      spellPower: base.spellPower,
      spellPowerBySchool: { ...base.spellPowerBySchool },
      spellIgnoreBySchool: { ...base.spellIgnoreBySchool },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...base.resistances },
      rage: 0,
      attackSkillId: "attack",
      ultimateSkillId: cls.skillId,
      buffs: [],
      alive: hp > 0,
      neidanSkills: neidanAgg.skills,
      neidanRealms: neidanAgg.realms,
    });
  }

  for (const slot of setup.enemies) {
    const tpl = catalog.get(slot.unitId);
    if (!tpl) throw new Error(`unknown enemy: ${slot.unitId}`);
    units.push({
      uid: `e_${slot.unitId}_${slot.row}${slot.col}`,
      defId: slot.unitId,
      name: tpl.name,
      side: "enemy",
      level: 0,
      row: slot.row,
      col: slot.col,
      hp: tpl.stats.hp,
      maxHp: tpl.stats.hp,
      atk: tpl.stats.atk,
      def: tpl.stats.def,
      spd: tpl.stats.spd,
      crit: tpl.crit ?? 0.05,
      dodge: tpl.dodge ?? 0.03,
      hit: tpl.hit ?? 0.9,
      mp: tpl.mp ?? 60,
      maxMp: tpl.mp ?? 60,
      element: tpl.element ?? "wood",
      race: "yao",
      elements: tpl.elements ? { ...tpl.elements } : elementsFromElement(tpl.element ?? "wood"),
      spellMastery: {},
      statuses: [],
      empowerHitTurns: 0,
      spellIgnore: 0,
      spellPower: 0,
      spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
      spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...tpl.resistances },
      rage: 0,
      isYaoguai: tpl.isYaoguai,
      attackSkillId: tpl.attackSkillId ?? "attack",
      ultimateSkillId: tpl.ultimateSkillId,
      buffs: [],
      alive: true,
      neidanSkills: {},
      neidanRealms: [],
    });
  }

  return units;
}

// ---------- 属性读取（含 buff） ----------

export function effectiveStat(u: UnitRuntime, stat: "atk" | "def" | "spd"): number {
  let base = stat === "atk" ? u.atk : stat === "def" ? u.def : u.spd;
  let pct = 0;
  for (const b of u.buffs) {
    if (b.stat === stat) pct += b.value;
  }
  return Math.max(1, Math.round((base * (100 + pct)) / 100));
}

/** 所有伤害、目标数与 AI 决策统一使用同一熟练度入口。 */
export function spellMasteryValue(actor: UnitRuntime, skill: SkillDef): number {
  if (!actor.classId || actor.classId === "chongwu") return 1;
  const cap = Math.max(1, masteryCapForClass(actor.classId, actor.level));
  const raw = actor.spellMastery[skill.id] ?? cap;
  return clamp(Number.isFinite(raw) ? Math.floor(raw) : cap, 1, cap);
}

export function hasStatus(unit: UnitRuntime, kind: ControlKind): boolean {
  return unit.statuses.some((status) => status.kind === kind && status.duration > 0);
}

export function hasPositiveBuff(unit: UnitRuntime, stat: "atk" | "def" | "spd"): boolean {
  return unit.buffs.some((buff) => buff.stat === stat && buff.value > 0 && buff.duration > 0);
}

export function wakeFromSleep(unit: UnitRuntime, events: BattleEvent[]): void {
  const index = unit.statuses.findIndex((status) => status.kind === "sleep");
  if (index < 0) return;
  unit.statuses.splice(index, 1);
  events.push({ t: "status", uid: unit.uid, kind: "sleep" });
}

export function aliveOf(units: UnitRuntime[], side: Side): UnitRuntime[] {
  return units.filter((u) => u.alive && u.side === side);
}

export function randomIndex(rng: () => number, length: number): number {
  return Math.min(length - 1, Math.max(0, Math.floor(rng() * length)));
}

export function enemiesOf(u: UnitRuntime, units: UnitRuntime[]): UnitRuntime[] {
  return aliveOf(units, u.side === "player" ? "enemy" : "player");
}

export function alliesOf(u: UnitRuntime, units: UnitRuntime[]): UnitRuntime[] {
  return aliveOf(units, u.side);
}

/** 动态定位玩家主角：优先非召唤兽，兼容仅上阵召唤兽的旧 fixture。 */
export function playerHeroUid(source: BattleState | BattleSetup | UnitRuntime[]): string | undefined {
  const units = Array.isArray(source)
    ? source
    : "units" in source ? source.units : undefined;
  if (units) {
    const players = units.filter((unit) => unit.side === "player");
    return (players.find((unit) => unit.alive && unit.classId !== "chongwu")
      ?? players.find((unit) => unit.classId !== "chongwu")
      ?? players.find((unit) => unit.alive)
      ?? players[0])?.uid;
  }

  if (Array.isArray(source) || "units" in source) return undefined;
  const players = source.players;
  const slot = players.find((entry) => PLAYER_UNITS[entry.unitId]?.classId !== "chongwu")
    ?? players[0];
  return slot ? `p_${slot.unitId}` : undefined;
}

export function createBattleState(setup: BattleSetup, catalog: EnemyCatalog): BattleState {
  const units = buildUnits(setup, catalog);
  const rng = makeRng(setup.seed);
  // 同速权重：开局随机定一次，之后固定，避免每回合出手顺序乱跳
  const speedTiebreak: Record<string, number> = {};
  for (const u of units) speedTiebreak[u.uid] = rng();
  return {
    units,
    rng,
    round: 0,
    winner: null,
    maxRounds: 50,
    potions: setup.potions ?? 3,
    bag: setup.bag?.map((slot) => slot ? { ...slot } : null) ?? emptyBag(),
    defending: new Set<string>(),
    guards: {},
    neidanCountered: new Set<string>(),
    speedTiebreak,
  };
}

export function skillTargetLimit(actor: UnitRuntime, skill: SkillDef): number {
  if (skill.spellTier || skill.classId === "ren" || skill.classId === "mo") {
    return spellTargetCount(skill, spellMasteryValue(actor, skill));
  }
  return Math.max(1, skill.maxTargets ?? 5);
}
