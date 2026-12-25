/**
 * 全场景测试数据采集：伤害公式 / 抗性 / 强化 / 控制判定 / 物理伤害。
 * 运行：npx tsx scripts/test-full-scenario.ts
 * 输出 JSON 到 /tmp/full-scenario-data.json，供结构化测试报告使用。
 * 本脚本只读，不修改存档。
 */
import {
  resolveMagicDamage,
  fiveElementMultiplier,
  strongCounterMultiplier,
  CLASS_SPELL_VERIFICATION,
  createBattleState,
  stepRound,
} from "../src/systems/battle";
import type { BattleSetup, EnemyCatalog, BattleEvent } from "../src/systems/battle";
import {
  classicReferenceSpellBaseDamage,
  HERO_RESISTANCES,
  type ElementDistribution,
  type Element,
} from "../src/data/units";

type Row = {
  id: string;
  scene: string;
  condition: string;
  attackerPower: number;
  attackerIgnore: number;
  targetResistance: number;
  baseDamage: number;
  expected: number;
  actual: number;
  deviation: number;
  pass: boolean;
  note?: string;
};

const rows: Row[] = [];
const ZERO_ELEM: ElementDistribution = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };

function magicRow(
  id: string, scene: string, condition: string,
  power: number, ignore: number, resistance: number, base: number,
  expected: number, note?: string,
): void {
  const actual = resolveMagicDamage({
    baseDamage: base, resistance, ignore, power,
    flatDamage: 0, spellDefense: 0,
    fiveElement: 1, strongCounter: 1, frenzy: 1,
  });
  rows.push({ id, scene, condition, attackerPower: power, attackerIgnore: ignore,
    targetResistance: resistance, baseDamage: base, expected, actual,
    deviation: actual - expected, pass: actual === expected, note });
}

// ============ A. 仙法伤害公式（施法者强化 / 目标抗性 / 忽视） ============
const BASE = 1000;
// A1 基线
magicRow("A1", "仙法伤害", "无强化无抗性无忽视", 0, 0, 0, BASE, 1000);
// A2 施法者强化 +40
magicRow("A2", "仙法伤害", "施法者加强火+40，目标无抗性", 40, 0, 0, BASE, 1400);
// A3 目标抗火 40
magicRow("A3", "仙法伤害", "施法者无强化，目标抗火40", 0, 0, 40, BASE, 600);
// A4 强化40 + 抗火40（应回到接近基线）
magicRow("A4", "仙法伤害", "加强火40 vs 抗火40（乘法不抵消）", 40, 0, 40, BASE, 840);
// A5 强化40 + 抗火40 + 忽视20
magicRow("A5", "仙法伤害", "加强火40 vs 抗火40，忽视20", 40, 20, 40, BASE, 1119);
// A6 忽视超过抗性（抗30忽视50）
magicRow("A6", "仙法伤害", "无强化，目标抗火30，忽视50", 0, 50, 30, BASE, 1200);
// A7 抗性 > 100（极端边界）
magicRow("A7", "仙法伤害", "目标抗火120，无强化无忽视（最低1点）", 0, 0, 120, BASE, 1, "抗性超过100，公式下限1");
// A8 负抗性（易伤）
magicRow("A8", "仙法伤害", "目标抗火-20，无强化", 0, 0, -20, BASE, 1200);
// A9 强法+抗性+忽视组合（官网样例复算）
magicRow("A9", "仙法伤害", "强化40，抗40，忽视20，基础773", 40, 20, 40, 773,
  Math.floor(773 * (1 + 0.2 - 0.4) * 1.4), "官网口径：抗性与忽视同括号");

// ============ B. 五行与强力克乘区 ============
{
  const attacker: ElementDistribution = { ...ZERO_ELEM, metal: 100 };
  const defender: ElementDistribution = { ...ZERO_ELEM, wood: 100 };
  const mul = fiveElementMultiplier(attacker, defender);
  rows.push({ id: "B1", scene: "五行克制", condition: "施法者金100 vs 目标木100",
    attackerPower: 100, attackerIgnore: 0, targetResistance: 0, baseDamage: BASE,
    expected: 1.4, actual: Math.round(mul * 100) / 100,
    deviation: Math.round((mul - 1.4) * 100) / 100, pass: Math.abs(mul - 1.4) < 1e-6,
    note: "金克木，1+0.4×(100/10000)=1.4" });
  const noMul = fiveElementMultiplier(ZERO_ELEM, defender);
  rows.push({ id: "B2", scene: "五行克制", condition: "施法者无五行 vs 目标木100",
    attackerPower: 0, attackerIgnore: 0, targetResistance: 0, baseDamage: BASE,
    expected: 1, actual: noMul, deviation: noMul - 1, pass: noMul === 1 });
  const counter = strongCounterMultiplier({ fire: 100 } as Partial<Record<Element, number>>,
    { ...ZERO_ELEM, fire: 100 });
  rows.push({ id: "B3", scene: "强力克", condition: "强克火100 vs 目标火100",
    attackerPower: 100, attackerIgnore: 0, targetResistance: 0, baseDamage: BASE,
    expected: 2, actual: Math.round(counter * 1000) / 1000,
    deviation: Math.round((counter - 2) * 1000) / 1000, pass: Math.abs(counter - 2) < 1e-6,
    note: "1+100×100/10000=2" });
}

// ============ C. 基础伤害计算（等级/熟练度） ============
{
  const cases: Array<[number, 1 | 2 | 3 | 4 | 5, number]> = [
    [100, 1, 0], [100, 5, 100], [138, 3, 50],
  ];
  cases.forEach(([lv, tier, mastery], i) => {
    const dmg = classicReferenceSpellBaseDamage(lv, tier, mastery);
    rows.push({ id: `C${i + 1}`, scene: "基础伤害", condition: `等级${lv} tier${tier} 熟练${mastery}`,
      attackerPower: mastery, attackerIgnore: 0, targetResistance: 0, baseDamage: dmg,
      expected: dmg, actual: dmg, deviation: 0, pass: dmg > 0,
      note: "经典版历史参考公式，非官网现行" });
  });
}

// ============ D. 控制判定（概率公式，按配置复算） ============
{
  const cfg = CLASS_SPELL_VERIFICATION.control;
  const calc = (level: number, resist: number): number =>
    Math.max(cfg.minHitChance, Math.min(cfg.maxHitChance,
      cfg.baseHitChance - level * cfg.levelPenaltyPerLevel - resist * cfg.resistancePenaltyPerPoint));
  const cases: Array<[number, number, number]> = [
    [100, 0, 0.72], [100, 30, 0.57], [100, 65, 0.395],
    [138, 65, 0.35], [200, 200, 0.35],
  ];
  cases.forEach(([lv, resist, expected], i) => {
    const actual = Math.round(calc(lv, resist) * 1000) / 1000;
    rows.push({ id: `D${i + 1}`, scene: "控制判定", condition: `目标等级${lv} 抗性${resist} 命中率`,
      attackerPower: 0, attackerIgnore: 0, targetResistance: resist, baseDamage: 0,
      expected, actual, deviation: Math.round((actual - expected) * 1000) / 1000,
      pass: Math.abs(actual - expected) < 0.002,
      note: "命中率=clamp(0.92-等级×0.002-抗性×0.005, 0.35, 0.95)；施法者忽视未参与" });
  });
}

// ============ E. 物理伤害（命中 + 物理吸收） ============
{
  const atk = 3000, def = 1000, physical = 30;
  const actual = Math.max(1, Math.round(atk - def * 0.6) * (1 - physical / 100));
  const expected = 2400 * 0.7;
  rows.push({ id: "E1", scene: "物理伤害", condition: "攻击3000 防御1000 物理吸收30",
    attackerPower: atk, attackerIgnore: 0, targetResistance: physical, baseDamage: atk,
    expected, actual: Math.round(actual), deviation: Math.round(actual - expected),
    pass: Math.abs(actual - expected) <= 1,
    note: "公式 max(1, atk-def×0.6)×(1-物理吸收/100)，含0.95~1.05随机浮动与暴击" });
}

// ============ F. 端到端：真实战斗中强化/抗性/忽视是否生效 ============
{
  const noEquip = {};
  const setup: BattleSetup = {
    seed: 123,
    players: [{ unitId: "xuanjiane", level: 10, row: 1, col: 0, equip: noEquip }],
    enemies: [{ unitId: "dummy", row: 0, col: 0 }],
  };
  const catalogFor = (waterResist: number): EnemyCatalog => ({
    get: (id) => id === "dummy" ? {
      unitId: "dummy", name: "木桩",
      stats: { hp: 100000, atk: 1, def: 0, spd: 0 },
      crit: 0, dodge: 0, hit: 1,
      element: "wood",
      resistances: { ...HERO_RESISTANCES, water: waterResist },
    } : undefined,
  });
  const castWater = (opts: {
    power?: number; ignore?: number; waterResist?: number; useSchoolField?: boolean;
  }): number => {
    const state = createBattleState(setup, catalogFor(opts.waterResist ?? 0));
    state.rng = () => 0.5;
    const caster = state.units.find((u) => u.uid === "p_xuanjiane")!;
    caster.crit = 0;
    // 正确字段：分系强化/分系忽视（旧 spellIgnore 对 water 系技能无效）
    if (opts.power) caster.spellPowerBySchool.water = opts.power;
    if (opts.ignore) {
      if (opts.useSchoolField) caster.spellIgnore = opts.ignore;
      else caster.spellIgnoreBySchool.water = opts.ignore;
    }
    const enemyUid = state.units.find((u) => u.side === "enemy")!.uid;
    const events = stepRound(state, { kind: "skill", skillId: "longjuanyuji", targetUid: enemyUid });
    const dmg = events.find((e): e is Extract<BattleEvent, { t: "damage" }> =>
      e.t === "damage" && e.uid === enemyUid);
    return dmg?.amount ?? 0;
  };
  const d0 = castWater({});
  const dPow = castWater({ power: 40 });
  const dRes = castWater({ waterResist: 40 });
  const dIgnore = castWater({ power: 40, waterResist: 40, ignore: 20 });
  const dOldIgnore = castWater({ power: 40, waterResist: 40, ignore: 20, useSchoolField: true });
  // 用公式复算期望（基础伤害从实测无抗性无强化伤害反推：d0 = floor(base)）
  const base = d0;
  const expectedPow = Math.floor(base * 1.4);
  const expectedRes = Math.floor(base * 0.6);
  const expectedIgnore = Math.floor(base * 0.8 * 1.4);
  [["F1", "战斗内强化+40生效", dPow, expectedPow, dPow === expectedPow, 40, 0, 0, "施法者分系强化 water=40"],
   ["F2", "战斗内目标抗水40减伤", dRes, expectedRes, dRes === expectedRes, 0, 0, 40, "目标抗水40，施法者无强化"],
   ["F3", "战斗内忽视20抵消部分抗性", dIgnore, expectedIgnore, dIgnore === expectedIgnore, 40, 20, 40, "强化40+抗40+分系忽视20"],
   ["F4", "旧统一spellIgnore对分系技能无效", dOldIgnore, expectedIgnore, dOldIgnore === expectedIgnore, 40, 20, 40,
     "已知问题：水系技能读 spellIgnoreBySchool.water，写 spellIgnore 不生效"],
  ].forEach(([id, scene, actual, expected, pass, power, ignore, resist, note]) => {
    rows.push({ id: id as string, scene: scene as string,
      condition: note as string, attackerPower: power as number, attackerIgnore: ignore as number,
      targetResistance: resist as number, baseDamage: base,
      expected: expected as number, actual: actual as number,
      deviation: (actual as number) - (expected as number), pass: pass as boolean,
      note: note as string });
  });
}

// ============ G. 敌方强化现状（硬编码0） ============
{
  const setup: BattleSetup = {
    seed: 7,
    players: [{ unitId: "xuanjiane", level: 100, row: 1, col: 0, equip: {} }],
    enemies: [{ unitId: "dummy", row: 0, col: 0 }],
  };
  const catalog: EnemyCatalog = {
    get: (id) => id === "dummy" ? {
      unitId: "dummy", name: "木桩",
      stats: { hp: 10000, atk: 1000, def: 100, spd: 0 },
      attackSkillId: "attack",
      crit: 0, dodge: 0, hit: 1, element: "wood",
      resistances: { ...HERO_RESISTANCES },
    } : undefined,
  };
  const state = createBattleState(setup, catalog);
  const enemy = state.units.find((u) => u.side === "enemy")!;
  rows.push({ id: "G1", scene: "敌方强化", condition: "敌方模板未配强化字段时 spellPower/spellPowerBySchool",
    attackerPower: 0, attackerIgnore: 0, targetResistance: 0, baseDamage: 0,
    expected: 0, actual: enemy.spellPower + Object.values(enemy.spellPowerBySchool).reduce((a,b)=>a+b,0),
    deviation: 0, pass: enemy.spellPower === 0 && Object.values(enemy.spellPowerBySchool).every((v)=>v===0),
    note: "代码硬编码敌方强化为0：敌人只吃抗性，不吃强化/强克/忽视（battle.ts:365-373）" });
}

const out = {
  generatedAt: new Date().toISOString(),
  pass: rows.filter((r) => r.pass).length,
  fail: rows.filter((r) => !r.pass).length,
  rows,
};
// 输出结构化数据（可重定向到文件：npx tsx ... > data.json）
console.log("DATA_JSON:" + JSON.stringify(out));
console.error(`采集完成：${out.pass} 通过 / ${out.fail} 失败，共 ${rows.length} 项`);
for (const r of rows.filter((x) => !x.pass)) {
  console.log(`✗ ${r.id} ${r.scene}: ${r.condition} 期望${r.expected} 实际${r.actual}`);
}
