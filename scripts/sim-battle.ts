/**
 * 战斗数值模拟 —— 固定种子跑对局，校准当前关卡胜率与节奏（MVP 仅 1-1）
 * 玩家等级按真实经验曲线推算（通关奖励累积），装备以模板基础属性参与
 * 用法: npm run sim
 */
import { adaptHeroDialogue, CHAPTERS, ENEMY_DEFS, enemyForLevel, type LevelDef } from "../src/data/chapters";
import { CLASS_SPELL_VERIFICATION, buildUnits, createBattleState, fiveElementMultiplier, makeRng, resolveMagicDamage, simulateBattle, stepRound, strongCounterMultiplier, type BattleEvent, type EnemyCatalog, type BattleSetup, type PlayerAction } from "../src/systems/battle";
import { HUMAN_FEMALE_SPELL_IDS, HUMAN_MALE_SPELL_IDS, HUMAN_SPELL_IDS, XUANJIANE_SPELL_IDS, MALE_XIAN_SPELL_IDS, MO_FEMALE_SPELL_IDS, MO_MALE_SPELL_IDS, MO_SPELL_IDS, SKILLS, initialXuanjianeMastery, initialSpellMastery, initialSpellMasteryForUnit, xuanjianeMasteryCap, learnedXuanjianeSpells, learnedSpellsForClass, learnedSpellsForUnit, xuanjianeSpells, petSpellsForLevel, spellCategorySummary, spellMpCost, spellTargetCount, spellsForClass, spellsForUnit } from "../src/data/skills";
import { addToBag, emptyBag, itemById } from "../src/data/items";
import { DEFAULT_FORMATION, formationForSession } from "../src/state/formation";
import { expToNext, HERO_RESISTANCES, INITIAL_ATTRIBUTES, PLAYER_UNITS, RESISTANCE_CAP_UNREBORN, RESISTANCE_FIELDS, attributesAt, classicReferenceSpellBaseDamage, heroStatsAt, playerStatsAt, type Resistances } from "../src/data/units";
import { loadoutBonuses, spellPowerBySchoolOf, templateById, MOCK_INSTANCES, instanceSignature, type EquipInstance, type EquipLoadout } from "../src/data/equipment";

/** 测试辅助：从会话实例池按模板 id 找首个实例（兼容旧断言写法） */
function ownedByTemplate(session: ReturnType<typeof createMockSession>, templateId: string): EquipInstance | undefined {
  return session.equipment.owned.find((entry) => entry.templateId === templateId);
}

/** 测试辅助：把模板 id 断言映射为实例的 templateId */
function uidOf(session: ReturnType<typeof createMockSession>, templateId: string): string | undefined {
  return ownedByTemplate(session, templateId)?.instanceUid;
}
import { SessionProvider, createMockSession, sessionHero, unitMaxStats, unitVitals, validateSession } from "../src/state/session";
import { SessionService, battleVitalSnapshots } from "../src/systems/sessionService";
import { applyVictory, rewardFor } from "../src/systems/progression";
import {
  allNeidans, neidanById, neidanExpToNext, neidanRate, neidanPower,
  aggregateNeidans, applyNeidanToStats,
} from "../src/data/neidans";

function catalogFor(levelId: string): EnemyCatalog {
  const level = findLevelDef(levelId)!;
  return { get: (id) => enemyForLevel(level, id) };
}

/** 按通关奖励推算：过完第 n 关后的玩家等级与累计经验 */
function progressTo(levelIndex: number): { level: number; exp: number } {
  let exp = 0;
  let level = 0;
  let idx = 0;
  for (const ch of CHAPTERS) {
    for (const lv of ch.levels) {
      idx += 1;
      if (idx > levelIndex) break;
      exp += rewardFor(lv.type).exp;
      while (exp >= expToNext(level)) {
        exp -= expToNext(level);
        level += 1;
      }
    }
    if (idx > levelIndex) break;
  }
  return { level, exp };
}

function findLevelDef(levelId: string): LevelDef | null {
  for (const ch of CHAPTERS) {
    const level = ch.levels.find((l) => l.id === levelId);
    if (level) return level;
  }
  return null;
}

function setupFor(
  levelId: string,
  levels: number,
  equip: EquipLoadout,
): BattleSetup | null {
  const level = findLevelDef(levelId);
  if (!level) return null;
  const players = DEFAULT_FORMATION.map((slot) => ({
    unitId: slot.unitId,
    level: levels,
    row: slot.row,
    col: slot.col,
    equip,
  }));
  const enemies = level.enemies.map((e) => ({ unitId: e.unitId, row: e.row, col: e.col }));
  return { seed: 0, players, enemies };
}

function winRate(
  levelId: string,
  levels: number,
  equip: EquipLoadout,
  trials = 50,
): number {
  let wins = 0;
  for (let i = 0; i < trials; i++) {
    const setup = setupFor(levelId, levels, equip);
    if (!setup) return -1;
    setup.seed = 1000 + i * 7919;
    const r = simulateBattle(setup, catalogFor(levelId));
    if (r.winner === "player") wins += 1;
  }
  return wins / trials;
}

const noEquip: EquipLoadout = {};

console.log("== 仙途战斗模拟（默认布阵 · 真实等级曲线 · 50 局/关）==\n");
console.log("关卡      玩家等级  胜率     预期       判定");
console.log("----      --------  -------  ---------  ----");

function targetFor(type: LevelDef["type"]): [number, number, string] {
  if (type === "normal") return [0.9, 1.01, "≥90%"];
  if (type === "elite") return [0.6, 0.8, "70%±10%"];
  return [0.55, 0.75, "60-75%"];
}

let levelNo = 0;
let pass = 0;
let total = 0;
for (const ch of CHAPTERS) {
  for (const lv of ch.levels) {
    levelNo += 1;
    const { level } = progressTo(levelNo - 1); // 过此关前的等级
    const wr = winRate(lv.id, level, noEquip);
    const [lo, hi, label] = targetFor(lv.type);
    const ok = wr >= lo && wr < hi;
    const mark = ok ? "✓" : wr >= hi ? "偏易" : "偏难 ✗";
    if (ok) pass += 1;
    total += 1;
    console.log(
      `${lv.id.padEnd(8)}  Lv${String(level).padEnd(8)}  ${(wr * 100).toFixed(0).padStart(4)}%    ${label.padEnd(9)}  ${mark}`,
    );
  }
}
console.log(`\n达标 ${pass}/${total}`);

// 单关节奏抽查：平均回合数
function avgRounds(levelId: string, level: number, equip: typeof noEquip, trials = 50): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < trials; i++) {
    const setup = setupFor(levelId, level, equip);
    if (!setup) return 0;
    setup.seed = 1000 + i * 7919;
    const r = simulateBattle(setup, catalogFor(levelId));
    if (r.winner === "player") {
      sum += r.rounds;
      n += 1;
    }
  }
  return n ? sum / n : 0;
}

const rounds = avgRounds("1-1", 0, noEquip);
console.log(
  `\n1-1 Lv0 平均胜利回合: ${rounds.toFixed(1)}`,
);

// ---- 被动属性断言：暴击率 / 躲闪率 / 同 seed 可复现 ----
let failed = 0;
function assert(label: string, ok: boolean, detail: string): void {
  console.log(`${ok ? "✓" : "✗"} ${label}: ${detail}`);
  if (!ok) failed += 1;
}

let allDamage = 0;
let missed = 0;
let hits = 0;
let crits = 0;
for (let i = 0; i < 50; i++) {
  const setup = setupFor("1-1", 0, noEquip);
  if (!setup) break;
  setup.seed = 1000 + i * 7919;
  const r = simulateBattle(setup, catalogFor("1-1"));
  for (const ev of r.events) {
    if (ev.t !== "damage") continue;
    allDamage += 1;
    if (ev.missed) missed += 1;
    else {
      hits += 1;
      if (ev.crit) crits += 1;
    }
  }
}
const critRate = hits ? crits / hits : 0;
const dodgeRate = allDamage ? missed / allDamage : 0;
assert("暴击触发率", critRate >= 0.05 && critRate <= 0.18, `${(critRate * 100).toFixed(1)}% (期望 5~18%)`);
assert("躲闪触发率", dodgeRate >= 0.01 && dodgeRate <= 0.15, `${(dodgeRate * 100).toFixed(1)}% (期望 1~15%)`);

// 官方属性公式：新账号 0 级、人物/召唤兽初值与装备结算
const initialHero = playerStatsAt("xian", 0, INITIAL_ATTRIBUTES);
assert(
  "仙族官方 0 级初值",
  initialHero.hp === 300 && initialHero.mp === 390 && initialHero.atk === 70 && initialHero.spd === 10,
  `HP${initialHero.hp}/MP${initialHero.mp}/AP${initialHero.atk}/SP${initialHero.spd}`,
);
const initialPet = playerStatsAt("chongwu", 0, INITIAL_ATTRIBUTES);
assert(
  "雪团官方 0 级初值",
  initialPet.hp === 144 && initialPet.mp === 0 && initialPet.atk === 20 && initialPet.spd === 65,
  `HP${initialPet.hp}/MP${initialPet.mp}/AP${initialPet.atk}/SP${initialPet.spd}`,
);
const mockSession = createMockSession();
assert(
  "Mock 保持当前测试等级与初始属性",
  mockSession.units.find((unit) => unit.unitId === "xuanjiane")?.level === 100
    && Object.values(mockSession.units.find((unit) => unit.unitId === "xuanjiane")!.attributes).every((value) => value === 100)
    && mockSession.units.find((unit) => unit.unitId === "xuetuan")?.level === 0
    && Object.values(mockSession.units.find((unit) => unit.unitId === "xuetuan")!.attributes).every((value) => value === 0),
  "当前 Mock 玄剑娥100级、雪团0级；全局0级初始属性仍为全0",
);
assert(
  "会话法术熟练度按等级上限校验",
  (() => {
    const invalid = createMockSession();
    const xuanjiane = invalid.units.find((unit) => unit.unitId === "xuanjiane")!;
    xuanjiane.spellMastery.jiulongbingfeng = 10001;
    const rejected = validateSession(invalid).some((error) => error.includes("法术熟练度无效"));
    xuanjiane.level = 142;
    xuanjiane.exp = 0;
    xuanjiane.attributes = { constitution: 142, spirit: 142, strength: 142, agility: 142 };
    xuanjiane.unallocatedPoints = 568;
    xuanjiane.spellMastery.jiulongbingfeng = 25000;
    return rejected && validateSession(invalid).length === 0;
  })(),
  "0级拒绝10001；142级接受25000",
);
assert(
  "0级不预发属性点",
  Object.values(attributesAt("xian", 0)).every((v) => v === 0)
    && Object.values(attributesAt("beast", 0)).every((v) => v === 0),
  "玄剑娥与雪团四属性均为 0",
);
assert(
  "首次升级自动成长并发放自由点",
  (() => {
    const session = createMockSession();
    for (const unit of session.units) {
      unit.level = 0;
      unit.exp = 0;
      unit.attributes = { constitution: 0, spirit: 0, strength: 0, agility: 0 };
      unit.unallocatedPoints = 0;
      if (unit.kind === "hero") unit.spellMastery = initialXuanjianeMastery(0);
    }
    applyVictory(session, "1-1", "normal", 3);
    const afterOne = session.units.every((u) => u.level === 0 && u.exp === 40);
    applyVictory(session, "1-1", "normal", 3);
    return afterOne && session.units.every((u) => u.level === 1 && u.exp === 30
      && u.unallocatedPoints === 4
      && Object.values(u.attributes).every((value) => value === 1));
  })(),
  "首胜40经验不升级，第二胜累计80经验升1级：四项各+1，另获4点自由属性点",
);
assert(
  "跨熟练度上限等级时自动补满",
  (() => {
    const session = createMockSession();
    const xuanjiane = session.units.find((unit) => unit.unitId === "xuanjiane")!;
    xuanjiane.level = 101;
    xuanjiane.exp = expToNext(101);
    xuanjiane.attributes = { constitution: 101, spirit: 101, strength: 101, agility: 101 };
    xuanjiane.unallocatedPoints = 404;
    applyVictory(session, "1-1", "normal", 3);
    return xuanjiane.level === 102
      && Object.values(xuanjiane.spellMastery).every((value) => value === 15000)
      && validateSession(session).length === 0;
  })(),
  "101级升102级后15法术熟练度全部补至15000",
);
assert(
  "默认属性按官方自动成长",
  Object.values(attributesAt("xian", 0)).every((v) => v === 0)
    && Object.values(attributesAt("xian", 1)).every((v) => v === 1)
    && Object.values(attributesAt("xian", 3)).every((v) => v === 3),
  "0/1/3级仙族四属性均为0/1/3",
);
assert(
  "0级升级经验有效",
  expToNext(0) === 50 && expToNext(1) === 123,
  "0级升1级需要50经验，1级升2级需要123经验",
);
assert(
  "高等级攻击精确取整",
  heroStatsAt("xian", 138, { ...INITIAL_ATTRIBUTES, strength: 10 }).ap === 252,
  "官方138级仙族力量10时攻击为252，无浮点少1",
);
const equippedStats = playerStatsAt("xian", 0, INITIAL_ATTRIBUTES, loadoutBonuses({ equipped: { shoes: "shoes_2", weapon: "weapon_2" } }));
assert(
  "装备参与最终属性",
  equippedStats.hp === 420 && equippedStats.mp === 390 && equippedStats.atk === 112
    && equippedStats.def === 22 && equippedStats.spd === 24,
  `HP${equippedStats.hp}/MP${equippedStats.mp}/AP${equippedStats.atk}/DEF${equippedStats.def}/SP${equippedStats.spd}`,
);

// 五行克制与法力消耗断言：1-3 的火系妖将为水克火提供真实对局样本
let advantages = 0;
let mpEvents = 0;
let ultimateEvents = 0;
for (let i = 0; i < 50; i++) {
  const setup = setupFor("1-3", 3, noEquip);
  if (!setup) break;
  setup.seed = 1000 + i * 7919;
  const r = simulateBattle(setup, catalogFor("1-3"));
  for (const ev of r.events) {
    if (ev.t === "damage" && ev.advantage) advantages += 1;
    if (ev.t === "mp") mpEvents += 1;
    if (ev.t === "skill" && ev.ultimate) ultimateEvents += 1;
  }
}
assert("无五行加点不产生克制伤害", advantages === 0, `${advantages} 次克制伤害；五行修正由独立样例验证`);
assert("法力事件产生", mpEvents > 0, `${mpEvents} 次 MP 变动（施法/回蓝）`);
assert("怒气绝技已停用", ultimateEvents === 0, "技能手动释放，不自动触发绝技");

const setupA = setupFor("1-1", 0, noEquip)!;
const setupB = setupFor("1-1", 0, noEquip)!;
setupA.seed = setupB.seed = 777;
const runA = JSON.stringify(simulateBattle(setupA, catalogFor("1-1")).events);
const runB = JSON.stringify(simulateBattle(setupB, catalogFor("1-1")).events);
assert("同 seed 可复现", runA === runB, runA === runB ? "两次事件序列一致" : "事件序列不一致");
assert("随机数状态可精确恢复", (() => {
  const rng = makeRng(777);
  const state = rng.getState!();
  const expected = [rng(), rng(), rng()];
  rng(); rng();
  rng.setState!(state);
  return [rng(), rng(), rng()].every((value, index) => value === expected[index]);
})(), "回滚随机数后后续序列与事务前一致");

// ---- 召唤兽手动操作：防御 / 保护 / 道具 / 多单位指令 / 法术解锁 ----
const tacticCatalog: EnemyCatalog = {
  get: (id) => id === "dummy" ? {
    unitId: id,
    name: "木桩",
    stats: { hp: 10000, atk: 40, def: 0, spd: 999 },
    attackSkillId: "attack",
    crit: 0,
    dodge: 0,
    hit: 1,
    element: "water",
    resistances: { ...HERO_RESISTANCES },
  } : undefined,
};

function tacticSetup(
  players: BattleSetup["players"],
  bag: BattleSetup["bag"] = emptyBag(),
): BattleSetup {
  return {
    seed: 123,
    players,
    enemies: [{ unitId: "dummy", row: 0, col: 0 }],
    bag,
  };
}

function tacticEnemy(attackSkillId = "attack"): EnemyCatalog {
  return {
    get: (id) => id === "dummy" ? {
      ...tacticCatalog.get("dummy")!,
      attackSkillId,
    } : undefined,
  };
}

const heroSlot = { unitId: "xuanjiane", level: 0, row: 1, col: 0, equip: noEquip };
const petSlot = { unitId: "xuetuan", level: 0, row: 1, col: 1, equip: noEquip };
assert(
  "战斗入场读取会话当前气血与法力",
  (() => {
    const state = createBattleState(tacticSetup([
      { ...heroSlot, hp: 123, mp: 7 },
      { ...petSlot, hp: 0, mp: 0 },
    ]), tacticCatalog);
    const hero = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
    const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
    return hero.hp === 123 && hero.mp === 7 && pet.hp === 0 && !pet.alive;
  })(),
  "玩家按当前值入场，0血召唤兽保持倒地状态",
);
const enemyDamage = (events: ReturnType<typeof stepRound>, uid: string): number | undefined =>
  events.find((event): event is Extract<BattleEvent, { t: "damage" }> =>
    event.t === "damage" && event.attacker?.startsWith("e_") === true && event.uid === uid && !event.missed,
  )?.amount;
const damageTo = (events: ReturnType<typeof stepRound>, uid: string): number | undefined =>
  events.find((event): event is Extract<BattleEvent, { t: "damage" }> =>
    event.t === "damage" && event.uid === uid && !event.missed,
  )?.amount;

const resistanceKeys = RESISTANCE_FIELDS.map((field) => field.key);
const spellResistanceKeys = ["fire", "wind", "water", "thunder"] as const;
const humanResistanceKeys = ["seal", "sleep", "chaos", "poison", "forget"] as const;
assert(
  "怪物官方11项抗性完整、合法且覆盖物理/仙法/人法",
  Object.values(ENEMY_DEFS).every((enemy) =>
    resistanceKeys.every((key) =>
      Number.isFinite(enemy.resistances[key])
      && enemy.resistances[key] >= 0
      && enemy.resistances[key] <= RESISTANCE_CAP_UNREBORN[key],
    )
    && enemy.resistances.physical > 0
    && spellResistanceKeys.some((key) => enemy.resistances[key] > 0)
    && humanResistanceKeys.some((key) => enemy.resistances[key] > 0),
  ),
  `${Object.keys(ENEMY_DEFS).length}种怪物均配置物理/仙法/人法抗性`,
);

{
  const state = createBattleState({
    seed: 123,
    players: [heroSlot],
    enemies: [{ unitId: "shiwang", row: 0, col: 0 }],
  }, { get: (id) => ENEMY_DEFS[id] });
  const boss = state.units.find((unit) => unit.defId === "shiwang")!;
  assert(
    "怪物抗性同步到战斗运行时",
    boss.resistances.physical === 25 && boss.resistances.fire === 35 && boss.resistances.chaos === 20,
    `妖王物吸${boss.resistances.physical}/抗火${boss.resistances.fire}/抗混${boss.resistances.chaos}`,
  );
}

{
  const state = createBattleState(tacticSetup([{ ...heroSlot, level: 20 }]), tacticCatalog);
  assert(
    "玩家官方抗性同步到战斗运行时",
    state.units[0].resistances.fire === 5 && state.units[0].resistances.water === 5,
    `20级玄剑娥抗火${state.units[0].resistances.fire}/抗水${state.units[0].resistances.water}`,
  );
}

const resistanceCatalog = (values: Partial<Resistances>): EnemyCatalog => ({
  get: (id) => id === "dummy" ? {
    ...tacticCatalog.get("dummy")!,
    stats: { ...tacticCatalog.get("dummy")!.stats, spd: 0 },
    crit: 0,
    resistances: { ...HERO_RESISTANCES, ...values },
  } : undefined,
});

const physicalDamage = (physical: number): number => {
  const state = createBattleState(tacticSetup([heroSlot]), resistanceCatalog({ physical }));
  state.rng = () => 0.5;
  state.units[0].crit = 0;
  const enemyUid = state.units.find((unit) => unit.side === "enemy")!.uid;
  return damageTo(stepRound(state, { kind: "attack", targetUid: enemyUid }), enemyUid) ?? 0;
};
const basePhysicalDamage = physicalDamage(0);
const absorbedPhysicalDamage = physicalDamage(30);
assert(
  "怪物物理吸收按官方百分比减伤",
  basePhysicalDamage === 69 && absorbedPhysicalDamage === 49,
  `未吸收${basePhysicalDamage} / 物吸30后${absorbedPhysicalDamage}`,
);

const magicDamage = (overrides: Partial<Parameters<typeof resolveMagicDamage>[0]> = {}): number =>
  resolveMagicDamage({
    baseDamage: 10000, resistance: 0, ignore: 0, power: 0, flatDamage: 0,
    spellDefense: 0, fiveElement: 1, strongCounter: 1, frenzy: 1, ...overrides,
  });
assert("官网抗性与忽视公式", magicDamage({ resistance: 30 }) === 7000
  && magicDamage({ resistance: 30, ignore: 20 }) === 9000, "抗30=7000；抗30+忽视20=9000");
assert("官网强法位于忽视/抗性之后", magicDamage({ resistance: 30, power: 50 }) === 10500,
  "(10000×70%)×150%=10500");
assert("官网固定法伤不截断负基础项", magicDamage({ baseDamage: 10000, resistance: 150, flatDamage: 6000 }) === 1000,
  "(-5000+6000)=1000");
assert("官网固定法伤在法防之前独立加成", magicDamage({ resistance: 30, flatDamage: 3600 }) === 10600
  && magicDamage({ resistance: 30, flatDamage: 3600, spellDefense: 900 }) === 9700,
  "抗30后7000+3600=10600；再减法防900=9700");
assert("官网最终截断而非四舍五入", resolveMagicDamage({
  baseDamage: 11997, resistance: 0, ignore: 47.3, power: 0, flatDamage: 0,
  spellDefense: 0, fiveElement: 1.4, strongCounter: 2.82, frenzy: 1,
}) === 69767, "11997×1.473×2.82×1.4=69767");
assert("官网含强克、五行、狂暴的最终截断样例", [
  { counter: 2.36, frenzy: 1.5, expected: 87580 },
  { counter: 2.96, frenzy: 1.5, expected: 109846 },
].every(({ counter, frenzy, expected }) => resolveMagicDamage({
  baseDamage: 11997, resistance: 0, ignore: 47.3, power: 0, flatDamage: 0,
  spellDefense: 0, fiveElement: 1.4, strongCounter: counter, frenzy,
}) === expected), "87580 / 109846");
assert("官网36%忽视与189%强力克样例", resolveMagicDamage({
  baseDamage: 11997, resistance: 0, ignore: 36, power: 0, flatDamage: 0,
  spellDefense: 0, fiveElement: 1.4, strongCounter: 2.89, frenzy: 1.5,
}) === 99021, "11997×1.36×2.89×1.4×1.5=99021");
assert("官网3600法伤对照表", [14449, 36123, 62614, 26029, 55312, 91102]
  .every((base) => resolveMagicDamage({
    baseDamage: base, resistance: 0, ignore: 0, power: 0, flatDamage: 3600,
    spellDefense: 0, fiveElement: 1, strongCounter: 1, frenzy: 1,
  }) - base === 3600), "159/200级六行均精确增加3600");
assert("官网伤害最低1点", magicDamage({ baseDamage: 0 }) === 1
  && magicDamage({ baseDamage: 10000, resistance: 130 }) === 1, "基础0与高抗均兜底1");
const zeroElements = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
assert("官网五行克修正", fiveElementMultiplier(
  { ...zeroElements, fire: 100 }, { ...zeroElements, metal: 100 },
) === 1.4 && fiveElementMultiplier(
  { ...zeroElements, metal: 100 }, { ...zeroElements, fire: 100 },
) === 1, "100火克100金=1.4；被克不扣基础");
assert("官网强力克连乘", strongCounterMultiplier(
  { fire: 20, water: 30 }, { ...zeroElements, fire: 100, water: 50 },
) === 1.38, "(1+20×100/10000)×(1+30×50/10000)=1.2×1.15=1.38");
assert("官网狂暴独立乘区", magicDamage({ frenzy: 1.5 }) === 15000, "10000×1.5=15000");

const waterSpellDamage = (water: number, ignore = 0): number => {
  const state = createBattleState(
    tacticSetup([{ ...heroSlot, level: 10 }]),
    resistanceCatalog({ water }),
  );
  state.rng = () => 0.5;
  const caster = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  caster.crit = 0;
  caster.spellIgnore = ignore;
  const enemyUid = state.units.find((unit) => unit.side === "enemy")!.uid;
  return damageTo(stepRound(state, {
    kind: "skill", skillId: "longjuanyuji", targetUid: enemyUid,
  }), enemyUid) ?? 0;
};
const waterBase = classicReferenceSpellBaseDamage(10, 1, xuanjianeMasteryCap(10));
assert(
  "玄剑娥基础伤害与怪物仙法抗性、忽视按官网顺序结算",
  waterSpellDamage(0) === waterBase
    && waterSpellDamage(40) === Math.floor(waterBase * 0.6)
    && waterSpellDamage(40, 20) === Math.floor(waterBase * 0.8)
    && waterSpellDamage(-20) === Math.floor(waterBase * 1.2),
  `基础${waterBase} / 抗水40后${waterSpellDamage(40)} / 抗40忽视20后${waterSpellDamage(40, 20)} / 抗水-20后${waterSpellDamage(-20)}`,
);

assert(
  "玄剑娥具备官网三系15法术且寒霜咒已移除",
  XUANJIANE_SPELL_IDS.length === 15 && new Set(XUANJIANE_SPELL_IDS).size === 15 && !SKILLS.hanshuangzhou
    && ["fire", "metal", "water"].every((element) => xuanjianeSpells().filter((spell) => spell.element === element).length === 5),
  "火/雷/水各5个，共15个",
);
const expectedXuanjianeSpells = [
  ["diyuliehuo", "地狱烈火", "fire", 1],
  ["tianleinuhuo", "天雷怒火", "fire", 2],
  ["sanweizhenhuo", "三味真火", "fire", 3],
  ["liehuojiaoyang", "烈火骄阳", "fire", 4],
  ["jiuyinchunhuo", "九阴纯火", "fire", 5],
  ["leitingpili", "雷霆霹雳", "metal", 1],
  ["rizhaoguanghua", "日照光华", "metal", 2],
  ["leishennuji", "雷神怒击", "metal", 3],
  ["dianshanleiming", "电闪雷鸣", "metal", 4],
  ["tianzhudimie", "天诛地灭", "metal", 5],
  ["longjuanyuji", "龙卷雨击", "water", 1],
  ["longtengshuijian", "龙腾水溅", "water", 2],
  ["longxiaojiusian", "龙啸九天", "water", 3],
  ["jiaolongchuhai", "蛟龙出海", "water", 4],
  ["jiulongbingfeng", "九龙冰封", "water", 5],
] as const;
assert(
  "玄剑娥15法术名称与逐阶顺序锁定",
  JSON.stringify(xuanjianeSpells().map((spell) => [spell.id, spell.name, spell.element, spell.spellTier]))
    === JSON.stringify(expectedXuanjianeSpells),
  "火/雷/水三系各按一至五阶排列",
);
assert("玄剑娥15法术默认全开且熟练度按等级满上限",
  learnedXuanjianeSpells().length === 15
    && [0, 101, 102, 121, 122, 141, 142, 200].every((level) => {
      const cap = xuanjianeMasteryCap(level);
      const mastery = initialXuanjianeMastery(level);
      return Object.keys(mastery).length === 15 && Object.values(mastery).every((value) => value === cap);
    })
    && [0, 101, 102, 121, 122, 141, 142, 200].map(xuanjianeMasteryCap)
      .join(",") === "10000,10000,15000,15000,20000,20000,25000,25000",
  "0-101级10000；102-121级15000；122-141级20000；142级以上25000");
const expectedTargetCounts: Array<[1 | 2 | 3 | 4 | 5, Array<[number, number]>]> = [
  [1, [[1, 1], [10000, 1], [25000, 1]]], [2, [[1, 1], [10000, 1], [25000, 1]]], [4, [[1, 1], [10000, 1], [25000, 1]]],
  [3, [[1, 2], [719, 2], [720, 3], [5214, 3], [5215, 4], [16609, 4], [16610, 5], [25000, 5]]],
  [5, [[1, 3], [557, 3], [558, 4], [5620, 4], [5621, 5], [25000, 5]]],
];
for (const [tier, samples] of expectedTargetCounts) {
  const spell = xuanjianeSpells().find((entry) => entry.spellTier === tier)!;
  assert(`${tier}阶仙法官网目标阈值`, samples.every(([mastery, targets]) => spellTargetCount(spell, mastery) === targets),
    samples.map(([mastery, targets]) => `熟练${mastery}=${targets}目标`).join("；"));
}
for (const [skillId, , element] of expectedXuanjianeSpells) {
  const spell = SKILLS[skillId];
  const mastery = 10000;
  const setup = tacticSetup([{ ...heroSlot, level: 10, spellMastery: Object.fromEntries(XUANJIANE_SPELL_IDS.map((id) => [id, mastery])) }]);
  setup.enemies = Array.from({ length: 6 }, (_, row) => ({ unitId: "dummy", row, col: 0 }));
  const state = createBattleState(setup, tacticCatalog);
  state.rng = () => 0.5;
  const caster = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  caster.crit = 0;
  caster.mp = 100000;
  const primaryTarget = state.units.find((unit) => unit.side === "enemy")!.uid;
  const events = stepRound(state, {
    kind: "skill", skillId, targetUid: primaryTarget,
  });
  const hits = events.filter((event): event is Extract<BattleEvent, { t: "damage" }> =>
    event.t === "damage" && event.attacker === "p_xuanjiane",
  );
  const cost = spellMpCost(spell, mastery);
  assert(
    `玄剑娥法术目标、耗蓝与熟练 ${spell.name}`,
    hits.length === spellTargetCount(spell, mastery)
      && new Set(hits.map((hit) => hit.uid)).size === spellTargetCount(spell, mastery)
      && hits[0]?.uid === primaryTarget && hits.every((hit) => !hit.missed && hit.element === element)
      && caster.mp === 100000 - cost && caster.spellMastery[skillId] === 10000
      && spell.damageType === "magic",
    `${hits.length}目标 / 耗蓝${cost} / 熟练封顶${caster.spellMastery[skillId]} / ${element} / 法术必中`,
  );
}

{
  const setup = tacticSetup([{ ...heroSlot, level: 102, spellMastery: Object.fromEntries(XUANJIANE_SPELL_IDS.map((id) => [id, 100])) }]);
  const state = createBattleState(setup, tacticCatalog);
  state.rng = () => 0.5;
  const caster = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  caster.crit = 0;
  caster.mp = 100000;
  const enemyUid = state.units.find((unit) => unit.side === "enemy")!.uid;
  const before = caster.spellMastery.diyuliehuo;
  const events = stepRound(state, { kind: "skill", skillId: "diyuliehuo", targetUid: enemyUid });
  assert("低于等级上限的熟练度成功施法后增长", caster.spellMastery.diyuliehuo === before + 1
    && events.some((event) => event.t === "mastery" && event.skillId === "diyuliehuo" && event.value === before + 1),
    `熟练${before}→${caster.spellMastery.diyuliehuo}`);

  const full = createBattleState(tacticSetup([{ ...heroSlot, level: 10 }]), tacticCatalog);
  const fullCaster = full.units.find((unit) => unit.uid === "p_xuanjiane")!;
  fullCaster.mp = 100000;
  const fullEvents = stepRound(full, { kind: "skill", skillId: "diyuliehuo", targetUid: enemyUid });
  assert("默认满熟练施法不产生虚假熟练度事件",
    fullCaster.spellMastery.diyuliehuo === 10000
      && !fullEvents.some((event) => event.t === "mastery"),
    "熟练保持10000，不重复发增长事件");

  const unlocked = createBattleState(tacticSetup([{ ...heroSlot, level: 102 }]), tacticCatalog);
  const unlockedCaster = unlocked.units.find((unit) => unit.uid === "p_xuanjiane")!;
  unlockedCaster.mp = 100000;
  const unlockedEvents = stepRound(unlocked, { kind: "skill", skillId: "tianleinuhuo", targetUid: enemyUid });
  assert("高阶法术无前阶熟练解锁要求",
    unlockedEvents.some((event) => event.t === "skill" && event.skillId === "tianleinuhuo")
      && unlockedEvents.some((event) => event.t === "damage" && event.attacker === "p_xuanjiane")
      && !unlockedEvents.some((event) => event.t === "fizzle"),
    "二阶法术直接施放并产生伤害");

  const noMp = createBattleState(tacticSetup([{ ...heroSlot, level: 10 }]), tacticCatalog);
  const poorCaster = noMp.units.find((unit) => unit.uid === "p_xuanjiane")!;
  poorCaster.mp = spellMpCost(SKILLS.diyuliehuo, 10000) - 1;
  const fizzle = stepRound(noMp, { kind: "skill", skillId: "diyuliehuo", targetUid: enemyUid });
  assert("法力不足不施放且不涨熟练", fizzle.some((event) => event.t === "fizzle")
    && poorCaster.spellMastery.diyuliehuo === 10000, "fizzle；熟练保持10000");
}

{
  const setup = tacticSetup([{ ...heroSlot, level: 10 }]);
  const base = createBattleState(setup, resistanceCatalog({ thunder: 0 }));
  const resisted = createBattleState(setup, resistanceCatalog({ thunder: 40 }));
  for (const state of [base, resisted]) state.rng = () => 0.5;
  const enemyUid = base.units.find((unit) => unit.side === "enemy")!.uid;
  const cast = (state: typeof base): number => damageTo(stepRound(state, {
    kind: "skill", skillId: "leitingpili", targetUid: enemyUid,
  }), enemyUid) ?? 0;
  const baseThunderDamage = cast(base);
  const resistedThunderDamage = cast(resisted);
  assert("雷法读取抗雷而不是默认零抗性", baseThunderDamage === waterBase && resistedThunderDamage === Math.floor(waterBase * 0.6),
    `雷霆霹雳基础${baseThunderDamage} / 抗雷40后${resistedThunderDamage}`);
}

{
  const state = createBattleState(tacticSetup([{ ...heroSlot, level: 10 }]), tacticCatalog);
  state.rng = () => 0;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  enemy.ultimateSkillId = "diyuliehuo";
  const cost = spellMpCost(SKILLS.diyuliehuo, 1);
  enemy.mp = cost - 1;
  const denied = stepRound(state, { kind: "defend" });
  assert("敌方法术蓝量不足自动普攻", denied.some((event) =>
    event.t === "skill" && event.uid === enemy.uid && event.skillId === "attack"), "不足时不落空、不施法");
  enemy.mp = cost;
  const cast = stepRound(state, { kind: "defend" });
  assert("敌方法术检查并扣除MP", cast.some((event) =>
    event.t === "skill" && event.uid === enemy.uid && event.skillId === "diyuliehuo")
    && enemy.mp === 0, `消耗${cost}点MP`);
}

{
  const skillIds = XUANJIANE_SPELL_IDS.filter((id) => spellTargetCount(SKILLS[id], 10000) > 1);
  for (const skillId of skillIds) {
    const setup = tacticSetup([{ ...heroSlot, level: 10, spellMastery: Object.fromEntries(XUANJIANE_SPELL_IDS.map((id) => [id, 10000])) }]);
    setup.enemies = Array.from({ length: 6 }, (_, row) => ({ unitId: "dummy", row, col: 0 }));
    const state = createBattleState(setup, tacticCatalog);
    state.rng = () => 0.5;
    state.units.find((unit) => unit.uid === "p_xuanjiane")!.mp = 100000;
    const events = stepRound(state, {
      kind: "skill", skillId, targetUid: state.units.find((unit) => unit.side === "enemy")!.uid,
    });
    const hits = events.filter((event) => event.t === "damage" && event.uid.startsWith("e_"));
    assert(`群法目标上限 ${SKILLS[skillId].name}`, hits.length === spellTargetCount(SKILLS[skillId], 10000),
      `${skillId} 命中${hits.length}个`);

    const autoState = createBattleState(setup, tacticCatalog);
    autoState.rng = () => 0.5;
    autoState.units.find((unit) => unit.uid === "p_xuanjiane")!.mp = 100000;
    const autoEvents = stepRound(autoState, { kind: "skill", skillId });
    const autoHits = autoEvents.filter((event) => event.t === "damage" && event.uid.startsWith("e_"));
    assert(`无主目标群法上限 ${SKILLS[skillId].name}`, autoHits.length === spellTargetCount(SKILLS[skillId], 10000),
      `${skillId} 自动选取命中${autoHits.length}个`);
  }
}

{
  const normal = createBattleState(tacticSetup([heroSlot]), tacticCatalog);
  const guarded = createBattleState(tacticSetup([heroSlot]), tacticCatalog);
  normal.units[0].mp = 0;
  guarded.units[0].mp = 0;
  const normalEvents = stepRound(normal, { kind: "potion" });
  const guardedEvents = stepRound(guarded, { kind: "defend" });
  const baseDamage = enemyDamage(normalEvents, "p_xuanjiane") ?? 0;
  const defendedDamage = enemyDamage(guardedEvents, "p_xuanjiane") ?? 0;
  assert(
    "防御减半直接物理伤害",
    baseDamage > 1 && defendedDamage === Math.max(1, Math.floor(baseDamage * 0.5))
      && guardedEvents.findIndex((event) => event.t === "turn" && event.uid.startsWith("e_"))
        < guardedEvents.findIndex((event) => event.t === "defend"),
    `高速敌人先手，未防御${baseDamage} / 防御${defendedDamage}`,
  );
  assert("防御状态回合末清除", guarded.defending.size === 0, "下一回合不会继承防御");
}

let spellDefenseChecked = false;
for (let seed = 0; seed < 40 && !spellDefenseChecked; seed++) {
  const normal = createBattleState({ ...tacticSetup([heroSlot]), seed }, tacticEnemy("pet_water_1"));
  const guarded = createBattleState({ ...tacticSetup([heroSlot]), seed }, tacticEnemy("pet_water_1"));
  normal.units[0].mp = 0;
  guarded.units[0].mp = 0;
  const normalEvents = stepRound(normal, { kind: "potion" });
  const guardedEvents = stepRound(guarded, { kind: "defend" });
  const cast = normalEvents.some((event) => event.t === "skill" && event.uid.startsWith("e_") && event.skillId === "pet_water_1");
  if (!cast) continue;
  const baseDamage = enemyDamage(normalEvents, "p_xuanjiane") ?? 0;
  const defendedDamage = enemyDamage(guardedEvents, "p_xuanjiane") ?? 0;
  assert("防御不减免法术", baseDamage === defendedDamage && baseDamage > 0, `法术伤害均为${baseDamage}`);
  spellDefenseChecked = true;
}
assert("防御法术样本", spellDefenseChecked, "已取得敌方法术命中样本");

let freeSpellDefenseChecked = false;
for (let seed = 0; seed < 60 && !freeSpellDefenseChecked; seed++) {
  const normal = createBattleState({ ...tacticSetup([heroSlot]), seed }, tacticEnemy("shilingbo"));
  const guarded = createBattleState({ ...tacticSetup([heroSlot]), seed }, tacticEnemy("shilingbo"));
  normal.units[0].mp = 0;
  guarded.units[0].mp = 0;
  const normalEvents = stepRound(normal, { kind: "potion" });
  const guardedEvents = stepRound(guarded, { kind: "defend" });
  const cast = normalEvents.some((event) => event.t === "skill" && event.uid.startsWith("e_") && event.skillId === "shilingbo");
  if (!cast) continue;
  const baseDamage = enemyDamage(normalEvents, "p_xuanjiane") ?? 0;
  const defendedDamage = enemyDamage(guardedEvents, "p_xuanjiane") ?? 0;
  assert("无耗蓝法术仍按法术结算", baseDamage === defendedDamage && baseDamage > 0, `噬灵波伤害均为${baseDamage}`);
  freeSpellDefenseChecked = true;
}
assert("无耗蓝法术样本", freeSpellDefenseChecked, "已取得噬灵波命中样本");

let protectionChecked = false;
for (let seed = 0; seed < 60 && !protectionChecked; seed++) {
  const baseline = createBattleState({ ...tacticSetup([heroSlot, petSlot]), seed }, tacticCatalog);
  const protectedState = createBattleState({ ...tacticSetup([heroSlot, petSlot]), seed }, tacticCatalog);
  const enemyUid = baseline.units.find((unit) => unit.side === "enemy")!.uid;
  const baselineEvents = stepRound(baseline, {
    p_xuanjiane: { kind: "attack", targetUid: enemyUid },
    p_xuetuan: { kind: "defend" },
  });
  const baseDamage = enemyDamage(baselineEvents, "p_xuanjiane");
  const enemyUsedBasic = baselineEvents.some((event) => event.t === "skill" && event.uid.startsWith("e_") && event.skillId === "attack");
  if (baseDamage === undefined || !enemyUsedBasic) continue;
  const protectedEvents = stepRound(protectedState, {
    p_xuanjiane: { kind: "attack", targetUid: enemyUid },
    p_xuetuan: { kind: "protect", targetUid: "p_xuanjiane" },
  });
  const guardedDamage = enemyDamage(protectedEvents, "p_xuetuan") ?? 0;
  const remainingDamage = enemyDamage(protectedEvents, "p_xuanjiane") ?? 0;
  assert(
    "保护按70%分摊直接物理伤害",
    guardedDamage === Math.max(1, Math.round(baseDamage * 0.7))
      && remainingDamage === baseDamage - guardedDamage
      && guardedDamage + remainingDamage === baseDamage
      && protectedEvents.findIndex((event) => event.t === "turn" && event.uid.startsWith("e_"))
        < protectedEvents.findIndex((event) => event.t === "guard"),
    `高速敌人先手，总伤${baseDamage} / 保护者${guardedDamage} / 被保护者${remainingDamage}`,
  );
  assert("保护状态回合末清除", Object.keys(protectedState.guards).length === 0, "下一回合不会继承保护");
  protectionChecked = true;
}
assert("保护分摊样本", protectionChecked, "已取得敌方普攻被保护目标样本");

let protectionSpellChecked = false;
for (let seed = 0; seed < 60 && !protectionSpellChecked; seed++) {
  const baseline = createBattleState({ ...tacticSetup([heroSlot, petSlot]), seed }, tacticEnemy("pet_water_1"));
  const protectedState = createBattleState({ ...tacticSetup([heroSlot, petSlot]), seed }, tacticEnemy("pet_water_1"));
  const enemyUid = baseline.units.find((unit) => unit.side === "enemy")!.uid;
  const baselineEvents = stepRound(baseline, {
    p_xuanjiane: { kind: "attack", targetUid: enemyUid },
    p_xuetuan: { kind: "defend" },
  });
  const cast = baselineEvents.some((event) => event.t === "skill" && event.uid.startsWith("e_") && event.skillId === "pet_water_1");
  const baseDamage = enemyDamage(baselineEvents, "p_xuanjiane");
  if (!cast || baseDamage === undefined) continue;
  const protectedEvents = stepRound(protectedState, {
    p_xuanjiane: { kind: "attack", targetUid: enemyUid },
    p_xuetuan: { kind: "protect", targetUid: "p_xuanjiane" },
  });
  const remainingDamage = enemyDamage(protectedEvents, "p_xuanjiane") ?? 0;
  const guardedDamage = enemyDamage(protectedEvents, "p_xuetuan") ?? 0;
  assert("保护不分摊法术", remainingDamage === baseDamage && guardedDamage === 0, `法术伤害均为${remainingDamage}`);
  protectionSpellChecked = true;
}
assert("保护法术样本", protectionSpellChecked, "已取得敌方法术命中被保护目标样本");

{
  const setup = tacticSetup([heroSlot, petSlot]);
  setup.enemies = [
    { unitId: "dummy", row: 0, col: 0 },
    { unitId: "dummy", row: 1, col: 0 },
  ];
  const state = createBattleState({ ...setup, seed: 20261130 }, tacticCatalog);
  const enemies = state.units.filter((unit) => unit.side === "enemy" && unit.alive);
  const hero = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
  const heroMp = hero.mp;
  const petMp = pet.mp;
  const events = stepRound(state, {
    p_xuanjiane: { kind: "attack", targetUid: enemies[0].uid },
    p_xuetuan: { kind: "attack", targetUid: enemies[1].uid },
  });
  const heroAttack = events.find((event) => event.t === "skill" && event.uid === hero.uid && event.skillId === "attack");
  const petAttack = events.find((event) => event.t === "skill" && event.uid === pet.uid && event.skillId === "attack");
  assert(
    "主角与召唤兽可分别普攻不同敌方目标",
    heroAttack?.t === "skill" && heroAttack.targetUids.includes(enemies[0].uid)
      && petAttack?.t === "skill" && petAttack.targetUids.includes(enemies[1].uid)
      && hero.mp === heroMp && pet.mp === petMp,
    "两种玩家单位均按点击目标路由普攻，且不消耗法力",
  );
}

{
  const state = createBattleState(tacticSetup([heroSlot, petSlot]), tacticCatalog);
  const hero = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
  const heroMp = hero.mp;
  const petMp = pet.mp;
  hero.hit = 1;
  hero.dodge = 0;
  pet.hit = 1;
  pet.dodge = 0;
  const events = stepRound(state, {
    p_xuanjiane: { kind: "attack", targetUid: pet.uid },
    p_xuetuan: { kind: "attack", targetUid: hero.uid },
  });
  assert(
    "主角与召唤兽可互相普攻",
    events.some((event) => event.t === "damage" && event.attacker === hero.uid && event.uid === pet.uid && event.amount === 1)
      && events.some((event) => event.t === "damage" && event.attacker === pet.uid && event.uid === hero.uid && event.amount === 1)
      && hero.mp === heroMp && pet.mp === petMp,
    "主角普攻召唤兽、召唤兽普攻主角均固定造成1点伤害，且不消耗法力",
  );
}

{
  const state = createBattleState(tacticSetup([heroSlot, petSlot]), tacticCatalog);
  const hero = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  hero.spd = 999;
  pet.spd = 1;
  enemy.spd = 500;
  state.rng = () => 0;
  const events = stepRound(state, { p_xuanjiane: { kind: "flee" } });
  const fleeIndex = events.findIndex((event) => event.t === "flee" && event.success);
  const endIndex = events.findIndex((event) => event.t === "end");
  assert(
    "逃跑成功立即结束且不执行后续单位行动",
    fleeIndex >= 0 && endIndex === fleeIndex + 1 && state.winner === "enemy"
      && !events.slice(fleeIndex + 1).some((event) => event.t === "turn"
        && (event.uid === pet.uid || event.uid === enemy.uid)),
    "主角逃跑成功后直接离场，召唤兽与怪物均不再出手",
  );
}

{
  const state = createBattleState(tacticSetup([heroSlot, petSlot]), tacticCatalog);
  const hero = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  hero.spd = 999;
  pet.spd = 1;
  enemy.spd = 0;
  pet.hit = 1;
  pet.dodge = 0;
  let firstRoll = true;
  state.rng = () => {
    if (firstRoll) {
      firstRoll = false;
      return 0.99;
    }
    return 0.5;
  };
  const events = stepRound(state, { p_xuanjiane: { kind: "flee" } });
  const fleeIndex = events.findIndex((event) => event.t === "flee" && !event.success);
  const petTurnIndex = events.findIndex((event) => event.t === "turn" && event.uid === pet.uid);
  const petAttackIndex = events.findIndex((event) => event.t === "skill"
    && event.uid === pet.uid && event.skillId === "attack");
  assert(
    "逃跑失败继续回合且召唤兽正常出手",
    fleeIndex >= 0 && fleeIndex < petTurnIndex && petTurnIndex < petAttackIndex
      && state.winner === null,
    "主角逃跑失败只消耗自身行动，召唤兽仍按速度顺序执行指令",
  );
}

{
  const bag = emptyBag();
  addToBag(bag, "pet_food", 1);
  addToBag(bag, "hp_pill", 1);
  const state = createBattleState(tacticSetup([heroSlot, petSlot], bag), tacticCatalog);
  state.units.find((unit) => unit.uid === "p_xuanjiane")!.hp = 100;
  state.units.find((unit) => unit.uid === "p_xuetuan")!.hp = 50;
  const events = stepRound(state, {
    p_xuanjiane: { kind: "item", itemId: "hp_pill", targetUid: "p_xuanjiane" },
    p_xuetuan: { kind: "item", itemId: "pet_food", targetUid: "p_xuetuan" },
  });
  const heals = events.filter((event) => event.t === "heal");
  assert(
    "战斗道具回血并扣减背包",
    heals.some((event) => event.uid === "p_xuanjiane" && event.amount === 200)
      && heals.some((event) => event.uid === "p_xuetuan" && event.amount === 94)
      && !state.bag.some((slot) => slot?.itemId === "hp_pill" || slot?.itemId === "pet_food"),
    `产生${heals.length}次治疗，两种道具均已消耗`,
  );
}

{
  const bag = emptyBag();
  addToBag(bag, "pet_food", 1);
  const state = createBattleState(tacticSetup([heroSlot, petSlot], bag), tacticCatalog);
  const events = stepRound(state, {
    p_xuanjiane: { kind: "item", itemId: "pet_food", targetUid: "p_xuanjiane" },
    p_xuetuan: { kind: "attack" },
  });
  assert(
    "召唤兽口粮不能用于人物",
    !events.some((event) => event.t === "heal") && state.bag.some((slot) => slot?.itemId === "pet_food"),
    "无效目标不消耗道具",
  );
}

{
  const petLevel10 = { ...petSlot, level: 10 };
  const state = createBattleState(tacticSetup([heroSlot, petLevel10]), tacticCatalog);
  const enemyUid = state.units.find((unit) => unit.side === "enemy")!.uid;
  const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
  assert("10级召唤兽具备施法蓝量", pet.mp >= 12, `MP${pet.mp}，一阶法术耗蓝12`);
  const events = stepRound(state, {
    p_xuanjiane: { kind: "defend" },
    p_xuetuan: { kind: "skill", skillId: "pet_water_1", targetUid: enemyUid },
  });
  assert(
    "同一回合分别下达人物与召唤兽指令",
    events.some((event) => event.t === "defend" && event.uid === "p_xuanjiane")
      && events.some((event) => event.t === "skill" && event.uid === "p_xuetuan" && event.skillId === "pet_water_1"),
    "玄剑娥防御、雪团施法均按速度执行",
  );
}

assert(
  "召唤兽法术按10/30/50/70级解锁",
  [0, 9, 10, 29, 30, 49, 50, 69, 70].map((level) => petSpellsForLevel(level).length).join(",") === "0,0,1,1,2,2,3,3,4",
  "0级无法术，10级一阶，30级二阶，50级三阶，70级四阶",
);

{
  const petLevel70 = { ...petSlot, level: 70 };
  const state = createBattleState(tacticSetup([petLevel70]), tacticCatalog);
  state.units.find((unit) => unit.uid === "p_xuetuan")!.mp = 20;
  const events = stepRound(state, {});
  assert(
    "自动施法回退到可用阶位",
    events.some((event) => event.t === "skill" && event.uid === "p_xuetuan" && event.skillId === "pet_water_2"),
    "MP20时跳过三四阶，自动使用耗蓝18的二阶法术",
  );
}

{
  const state = createBattleState(tacticSetup([heroSlot, petSlot]), tacticCatalog);
  const events = stepRound(state, { kind: "attack" });
  assert(
    "单动作旧签名兼容",
    events.some((event) => event.t === "skill" && event.uid === "p_xuanjiane" && event.skillId === "attack"),
    "旧调用仍只向玄剑娥下达动作，雪团自动行动",
  );
}

// ---- 无存档会话与业务命令回归 ----
const fixtureA = createMockSession();
const fixtureB = createMockSession();
assert(
  "Mock 数据完整且每次深拷贝",
  validateSession(fixtureA).length === 0
    && fixtureA.units.map((unit) => `${unit.unitId}:${unit.level}`).join(",") === "xuanjiane:100,xuetuan:0"
    && fixtureA.currencies.silver.amount === 500
    && fixtureA.equipment.owned.length === MOCK_INSTANCES.length
    && fixtureA.bag.slots.slice(2, 8).every((slot) => slot?.count === 1 && slot.instanceUid && itemById(slot.itemId)?.kind === "equipment")
    && fixtureA.units.every((unit) => {
      const max = unitMaxStats(fixtureA, unit.unitId);
      return unit.hp === max.hp && unit.mp === max.mp;
    })
    && fixtureA.bag.capacity === 24
    && fixtureA !== fixtureB && fixtureA.bag.slots !== fixtureB.bag.slots
    && fixtureA.equipment.owned[0] !== fixtureB.equipment.owned[0]
    && fixtureA.equipment.owned[0].bonuses !== fixtureB.equipment.owned[0].bonuses
    && fixtureA.equipment.owned.every((item, i) => item.instanceUid === fixtureB.equipment.owned[i].instanceUid)
    && fixtureA.equipment.owned.find((e) => e.templateId === "zhuxian_14")!.requirements!.spirit === 400,
  "玄剑娥100级、雪团0级、银两500、装备实例池、6件装备在背包，Fixture 实例互不共享",
);

assert(
  "会话校验拒绝孤立背包装备",
  (() => {
    const orphan = createMockSession();
    const starterUid = uidOf(orphan, "zhuxian_14");
    orphan.equipment.owned = orphan.equipment.owned.filter((item) => item.instanceUid !== starterUid);
    return validateSession(orphan).some((error) => error.includes("背包装备实例无效"));
  })(),
  "背包装备必须存在于装备清单",
);

const storageData = new Map<string, string>([
  ["xiantu.save.v1", "legacy-save"],
  ["xiantu.save.v1.bak", "legacy-backup"],
  ["xiantu.settings.v1", "audio-preference"],
  ["xiantu.dialogSpeed.v1", "dialogue-preference"],
]);
(globalThis as { localStorage?: Storage }).localStorage = {
  get length() { return storageData.size; },
  clear: () => storageData.clear(),
  getItem: (key: string) => storageData.get(key) ?? null,
  key: (index: number) => [...storageData.keys()][index] ?? null,
  removeItem: (key: string) => { storageData.delete(key); },
  setItem: (key: string, value: string) => { storageData.set(key, value); },
};
const provider = new SessionProvider();
let notifications = 0;
provider.subscribe(() => { notifications += 1; });
const current = provider.start();
const commands = new SessionService(provider);
assert(
  "Provider 保持会话身份并仅清理旧游戏存档",
  provider.start() === current && notifications === 1
    && !storageData.has("xiantu.save.v1") && !storageData.has("xiantu.save.v1.bak")
    && storageData.get("xiantu.settings.v1") === "audio-preference"
    && storageData.get("xiantu.dialogSpeed.v1") === "dialogue-preference",
  "start 幂等，旧主备档已删除，音频与对话偏好保留",
);

const cloak = ownedByTemplate(current, "cloak_1")!;
const cloakTemplate = templateById(cloak.templateId)!;
assert(
  "装备命令只修改穿戴映射",
  commands.equip(cloakTemplate.slot, cloak) && current.equipment.equipped[cloakTemplate.slot] === cloak.instanceUid
    && current.equipment.owned.some((item) => item.instanceUid === cloak.instanceUid)
    && !commands.equip("weapon", cloak)
    && commands.equip(cloakTemplate.slot, null) && !current.equipment.equipped[cloakTemplate.slot]
    && current.bag.slots.some((slot) => slot?.instanceUid === cloak.instanceUid && slot.itemId === cloak.templateId),
  "装备不丢失，错误部位被拒绝，卸下后返回背包",
);
assert(
  "背包已满时拒绝卸下且装备保持穿戴",
  (() => {
    const fullProvider = new SessionProvider();
    const full = fullProvider.start();
    const fullCommands = new SessionService(fullProvider);
    const fullCloak = ownedByTemplate(full, "cloak_1")!;
    const fullSlot = templateById(fullCloak.templateId)!.slot;
    if (!fullCommands.equip(fullSlot, fullCloak)) return false;
    full.bag.slots = Array.from({ length: full.bag.slots.length }, () => ({ itemId: "herb", count: 1 }));
    return !fullCommands.equip(fullSlot, null)
      && full.equipment.equipped[fullSlot] === fullCloak.instanceUid
      && full.bag.slots.every((slot) => slot?.itemId === "herb")
      && validateSession(full).length === 0;
  })(),
  "背包无空位时卸下整笔拒绝，不丢装备也不出现重复物品",
);
assert(
  "非战斗状态可使用回复道具且不会溢出",
  (() => {
    const xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const max = unitMaxStats(current, "xuanjiane");
    xuanjiane.hp = max.hp - 50;
    xuanjiane.mp = max.mp - 20;
    const usedHp = commands.useBagItem(0);
    const usedMp = commands.useBagItem(1);
    const healed = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const countAfter = current.bag.slots[0]?.count;
    const rejectedAtFull = !commands.useBagItem(0);
    return usedHp && usedMp && healed.hp === max.hp && healed.mp === max.mp
      && countAfter === 2 && current.bag.slots[1]?.count === 1 && rejectedAtFull;
  })(),
  "补血丹与补法丹在地图/面板外也可使用，满状态时不消耗",
);
assert(
  "长安城血蓝条自动用药按最低治疗量优先",
  (() => {
    const provider = new SessionProvider();
    provider.start();
    const fixture = provider.getCurrent()!;
    const service = new SessionService(provider);
    fixture.bag.slots = emptyBag();
    addToBag(fixture.bag.slots, "hp_pill", 1);
    addToBag(fixture.bag.slots, "pet_food", 1);
    addToBag(fixture.bag.slots, "mp_pill", 1);
    const heroMax = unitMaxStats(fixture, "xuanjiane");
    const petMax = unitMaxStats(fixture, "xuetuan");
    let hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    let pet = fixture.units.find((unit) => unit.unitId === "xuetuan")!;
    hero.hp = heroMax.hp - 150;
    pet.hp = petMax.hp - 50;
    hero.mp = heroMax.mp - 50;
    const heroHealed = service.autoUseHealingItem("xuanjiane", "hp");
    hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    const heroUsedLowestValid = hero.hp === heroMax.hp
      && !fixture.bag.slots.some((slot) => slot?.itemId === "hp_pill")
      && fixture.bag.slots.some((slot) => slot?.itemId === "pet_food");
    pet = fixture.units.find((unit) => unit.unitId === "xuetuan")!;
    pet.hp = petMax.hp - 50;
    const petHealed = service.autoUseHealingItem("xuetuan", "hp");
    pet = fixture.units.find((unit) => unit.unitId === "xuetuan")!;
    const petUsedLowest = pet.hp === petMax.hp
      && !fixture.bag.slots.some((slot) => slot?.itemId === "pet_food");
    const mpHealed = service.autoUseHealingItem("xuanjiane", "mp");
    hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    const mpUsed = hero.mp === heroMax.mp
      && !fixture.bag.slots.some((slot) => slot?.itemId === "mp_pill");
    const fullRejected = !service.autoUseHealingItem("xuanjiane", "hp");
    addToBag(fixture.bag.slots, "mp_pill", 1);
    hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    hero.hp = 0;
    hero.mp = heroMax.mp - 1;
    const deadHpRejected = !service.autoUseHealingItem("xuanjiane", "hp");
    const deadMpRejected = !service.autoUseHealingItem("xuanjiane", "mp");
    hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    const deadUnchanged = hero.hp === 0 && hero.mp === heroMax.mp - 1
      && fixture.bag.slots.some((slot) => slot?.itemId === "mp_pill");
    hero.hp = heroMax.hp - 1;
    const noItemRejected = !service.autoUseHealingItem("xuanjiane", "hp");
    hero = fixture.units.find((unit) => unit.unitId === "xuanjiane")!;
    return heroHealed && heroUsedLowestValid && petHealed && petUsedLowest
      && mpHealed && mpUsed && fullRejected && deadHpRejected && deadMpRejected
      && deadUnchanged && noItemRejected && hero.hp === heroMax.hp - 1
      && validateSession(fixture).length === 0;
  })(),
  "人物血条排除召唤兽口粮，召唤兽血条优先100治疗口粮，蓝条使用法药且满状态/倒地/无药不消耗",
);
assert(
  "右键背包装备穿戴并自动回收替换物",
  (() => {
    const fixtureProvider = new SessionProvider();
    fixtureProvider.start();
    const fixture = fixtureProvider.getCurrent()!;
    const fixtureCommands = new SessionService(fixtureProvider);
    const weapon = ownedByTemplate(fixture, "weapon_1")!;
    if (!fixtureCommands.equip("weapon", weapon)) return false;
    for (let i = 0; i < 300; i += 1) fixtureCommands.spendAttributePoint("xuanjiane", "spirit");
    if (!fixtureCommands.equipFromBag(2)) return false;
    const stats = unitMaxStats(fixture, "xuanjiane");
    const zhuxianUid = uidOf(fixture, "zhuxian_14");
    return fixture.equipment.equipped.weapon === zhuxianUid
      && fixture.bag.slots[2]?.itemId === "weapon_1"
      && !fixture.bag.slots.some((slot) => slot?.instanceUid === zhuxianUid)
      && stats.spellPower === 48 && stats.spellPowerBySchool.fire === 48 && stats.atk >= 2500
      && validateSession(fixture).length === 0;
  })(),
  "诛仙穿戴后从背包移除，旧武器回包，强法与攻击生效",
);
assert(
  "直接替换穿戴装备时原子回收旧装备",
  (() => {
    const replacementProvider = new SessionProvider();
    replacementProvider.start();
    const replacement = replacementProvider.getCurrent()!;
    const replacementCommands = new SessionService(replacementProvider);
    const oldWeapon = ownedByTemplate(replacement, "weapon_1")!;
    const newWeapon = ownedByTemplate(replacement, "weapon_2")!;
    if (!replacementCommands.equip("weapon", oldWeapon)) return false;
    return replacementCommands.equip("weapon", newWeapon)
      && replacement.equipment.equipped.weapon === newWeapon.instanceUid
      && replacement.bag.slots.some((slot) => slot?.instanceUid === oldWeapon.instanceUid)
      && !replacement.bag.slots.some((slot) => slot?.instanceUid === newWeapon.instanceUid)
      && validateSession(replacement).length === 0;
  })(),
  "旧武器返回背包，新武器不在背包，校验通过",
);
assert(
  "装备佩戴要求在业务与会话边界强制执行",
  (() => {
    const lowProvider = new SessionProvider();
    lowProvider.start();
    const lowSpirit = lowProvider.getCurrent()!;
    const lowCommands = new SessionService(lowProvider);
    lowCommands.equip("weapon", ownedByTemplate(lowSpirit, "zhuxian_14")!);
    const rejectedForSpirit = lowCommands.lastError === "需要灵性 400"
      && !lowSpirit.equipment.equipped.weapon;

    const humanProvider = new SessionProvider();
    humanProvider.selectHero("human");
    const human = humanProvider.getCurrent()!;
    const humanCommands = new SessionService(humanProvider);
    humanCommands.equip("weapon", ownedByTemplate(human, "zhuxian_14")!);
    const rejectedForGender = humanCommands.lastError === "仅限女性角色佩戴"
      && !human.equipment.equipped.weapon;

    // 实例不再携带 requirements；要求从只读模板取，篡改实例属性无法绕过校验
    const tamperedProvider = new SessionProvider();
    tamperedProvider.start();
    const tampered = tamperedProvider.getCurrent()!;
    // 实例属性被伪造：非数值应被校验拒绝
    const tamperedUid = uidOf(tampered, "zhuxian_14")!;
    const tamperedInstance = tampered.equipment.owned.find((item) => item.instanceUid === tamperedUid)!;
    (tamperedInstance as any).bonuses = { atk: "bad" };
    const tamperedErrors = validateSession(tampered);
    const canonicalRequirementApplied = tamperedErrors.some((error) => error.includes("装备属性数值无效"));

    const corrupted = createMockSession();
    corrupted.equipment.equipped.weapon = uidOf(corrupted, "zhuxian_14");
    const corruptedErrors = validateSession(corrupted);
    return rejectedForSpirit && rejectedForGender && canonicalRequirementApplied
      && corruptedErrors.some((error) => error.includes("不满足佩戴要求"));
  })(),
  "灵性不足与性别不符均拒绝；伪造已穿戴装备无法通过会话校验",
);
assert(
  "14级装备属性与抗性按经典版参考结算",
  (() => {
    const fixture = createMockSession();
    fixture.equipment.equipped = {
      weapon: uidOf(fixture, "zhuxian_14"), helm: uidOf(fixture, "shenyu_14"),
      armor: uidOf(fixture, "xuanhuo_14"), necklace: uidOf(fixture, "xingchen_14"),
      shoes: uidOf(fixture, "zhuiri_14"),
    };
    const stats = unitMaxStats(fixture, "xuanjiane");
    return stats.spellPower === 48
      && stats.spellPowerBySchool.fire === 48
      && stats.resistances.physical === 10
      && stats.resistances.seal === 32
      && stats.resistances.thunder === 51
      && stats.spd >= 100;
  })(),
  "强法合计48（归一不翻倍），物理吸收10、抗人法32、抗雷51，装备速度生效",
);
assert(
  "同名装备实例可按 uid 区分不同属性",
  (() => {
    const fixture = createMockSession();
    const plain = ownedByTemplate(fixture, "zhuxian_14")!;
    const variant = fixture.equipment.owned.find(
      (item) => item.templateId === "zhuxian_14" && item.instanceUid !== plain.instanceUid,
    )!;
    if (!variant) return false;
    const plainUid = plain.instanceUid;
    const variantUid = variant.instanceUid;
    // 主角初始灵性 100，穿诛仙（需灵性 400）会触发佩戴要求校验；
    // 属性对比直接走 unitMaxStats（不涉及会话校验），校验单独在未穿戴状态验证。
    fixture.equipment.equipped = { weapon: plainUid };
    const plainStats = unitMaxStats(fixture, "xuanjiane");
    fixture.equipment.equipped = { weapon: variantUid };
    const variantStats = unitMaxStats(fixture, "xuanjiane");
    fixture.equipment.equipped = {};
    return plain.instanceUid !== variant.instanceUid
      && plain.templateId === variant.templateId
      && instanceSignature(plain) !== instanceSignature(variant)
      && variantStats.atk === plainStats.atk
      && variantStats.spellPower > plainStats.spellPower
      && validateSession(fixture).length === 0;
  })(),
  "两把诛仙共用模板但 uid/签名/强法不同，且校验通过",
);
assert(
  "宠物待机命令生效",
  commands.setPetIdle("xuetuan", true) && current.units.find((unit) => unit.unitId === "xuetuan")?.idle === true
    && !commands.setPetIdle("xuanjiane", true),
  "仅召唤兽可切换待机",
);

const battleBag = current.bag.slots.map((slot) => slot ? { ...slot } : null);
battleBag[0]!.count -= 1;
assert(
  "战斗背包克隆回写且不共享引用",
  commands.syncBattleBag(battleBag) && current.bag.slots[0]?.count === 1
    && current.bag.slots !== battleBag && current.bag.slots[0] !== battleBag[0],
  "扣除1个补血丹后会话背包为1",
);
assert(
  "战斗背包与熟练度原子提交",
  (() => {
    const beforeBag = JSON.stringify(current.bag.slots);
    const xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const beforeMastery = JSON.stringify(xuanjiane.spellMastery);
    const invalidBag = current.bag.slots.slice(1);
    if (commands.syncBattleProgress(invalidBag, { ...xuanjiane.spellMastery, diyuliehuo: 2 })) return false;
    if (JSON.stringify(current.bag.slots) !== beforeBag || JSON.stringify(xuanjiane.spellMastery) !== beforeMastery) return false;
    return commands.syncBattleProgress(current.bag.slots, { ...xuanjiane.spellMastery, diyuliehuo: 2 });
  })(),
  "容量错误时背包与熟练度均不提交，合法时一次提交",
);
assert(
  "每回合回写人物与召唤兽当前气血法力",
  (() => {
    const xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const vitals = [
      { unitId: "xuanjiane", hp: 321, mp: 123 },
      { unitId: "xuetuan", hp: 77, mp: 0 },
    ];
    if (!commands.syncBattleProgress(current.bag.slots, xuanjiane.spellMastery, vitals)) return false;
    const hero = unitVitals(current, "xuanjiane");
    const pet = unitVitals(current, "xuetuan");
    const before = JSON.stringify(current.units);
    const invalid = commands.syncBattleProgress(current.bag.slots, xuanjiane.spellMastery, [
      { unitId: "xuanjiane", hp: hero.maxHp + 1, mp: 0 },
    ]);
    return hero.hp === 321 && hero.mp === 123 && pet.hp === 77 && pet.mp === 0
      && !invalid && JSON.stringify(current.units) === before;
  })(),
  "真实HP/MP写回会话，越界数据整笔拒绝",
);
assert(
  "死亡召唤兽离场快照不回写零气血",
  (() => {
    const snapshots = battleVitalSnapshots([
      { defId: "xuanjiane", classId: "xian", side: "player", hp: 0, mp: 12, alive: false },
      { defId: "xuetuan_dead", classId: "chongwu", side: "player", hp: 0, mp: 0, alive: false },
      { defId: "xuetuan", classId: "chongwu", side: "player", hp: 77, mp: 9, alive: true },
      { defId: "yaojun", classId: "mo", side: "enemy", hp: 0, mp: 0, alive: false },
    ]);
    return snapshots.length === 3
      && snapshots.some((unit) => unit.unitId === "xuanjiane" && unit.hp === 0 && !unit.preserveHp)
      && snapshots.some((unit) => unit.unitId === "xuetuan_dead" && unit.preserveHp)
      && snapshots.some((unit) => unit.unitId === "xuetuan" && unit.hp === 77 && unit.mp === 9 && !unit.preserveHp);
  })(),
  "主角死亡仍保留0气血，离场召唤兽仅跳过HP回写但保留MP，敌方跳过",
);
assert(
  "召唤兽施法死亡后保留最终耗蓝且不被后续回合覆盖",
  (() => {
    const mpProvider = new SessionProvider();
    const mpSession = mpProvider.start();
    const mpCommands = new SessionService(mpProvider);
    const hero = mpSession.units.find((unit) => unit.unitId === "xuanjiane")!;
    const pet = mpSession.units.find((unit) => unit.unitId === "xuetuan")!;
    pet.level = 10;
    pet.attributes = { constitution: 10, spirit: 10, strength: 10, agility: 10 };
    pet.unallocatedPoints = 40;
    pet.hp = 88;
    pet.mp = 20;
    const first = mpCommands.syncBattleProgress(mpSession.bag.slots, hero.spellMastery, [
      { unitId: "xuetuan", hp: 0, mp: 8, preserveHp: true },
    ], "xuanjiane");
    const afterDeath = mpSession.units.find((unit) => unit.unitId === "xuetuan")!;
    const restored = mpCommands.restorePetHp("xuetuan");
    const next = mpCommands.syncBattleProgress(mpSession.bag.slots, hero.spellMastery, [
      { unitId: "xuetuan", hp: 0, mp: 8, preserveHp: true },
    ], "xuanjiane");
    const afterNext = mpSession.units.find((unit) => unit.unitId === "xuetuan")!;
    const maxHp = unitMaxStats(mpSession, "xuetuan").hp;
    const heroPreserveRejected = !mpCommands.syncBattleProgress(mpSession.bag.slots, hero.spellMastery, [
      { unitId: "xuanjiane", hp: 0, mp: 0, preserveHp: true },
    ], "xuanjiane");
    return first && restored && next && heroPreserveRejected
      && afterDeath.hp === 88 && afterDeath.mp === 8
      && afterNext.hp === maxHp && afterNext.mp === 8;
  })(),
  "死亡当回合MP20→8并保存，离场回满HP，后续回合不回写0HP且MP仍为8",
);
assert(
  "召唤兽死亡后仅恢复满气血",
  (() => {
    const petProvider = new SessionProvider();
    const petSession = petProvider.start();
    const petCommands = new SessionService(petProvider);
    const pet = petSession.units.find((unit) => unit.unitId === "xuetuan")!;
    const hero = petSession.units.find((unit) => unit.unitId === "xuanjiane")!;
    pet.hp = 0;
    pet.mp = 0;
    hero.hp = 123;
    const petMax = unitMaxStats(petSession, "xuetuan");
    const restored = petCommands.restorePetHp("xuetuan");
    const rejectedHero = !petCommands.restorePetHp("xuanjiane");
    const restoredPet = petSession.units.find((unit) => unit.unitId === "xuetuan")!;
    const preservedHero = petSession.units.find((unit) => unit.unitId === "xuanjiane")!;
    return restored && rejectedHero && restoredPet.hp === petMax.hp && restoredPet.mp === 0 && preservedHero.hp === 123
      && validateSession(petSession).length === 0;
  })(),
  "雪团HP回满、MP保持0，人物拒绝自动回血且仍保留当前HP",
);
current.bag.slots[10] = { itemId: "hp_pill", count: 1 };
assert(
  "整理背包合并同类",
  commands.sortBag() && current.bag.slots[0]?.count === 2 && current.bag.slots[10] === null,
  "同类补血丹合并到第一格",
);
const beforeVictory = current.currencies.silver.amount;
const beforeProgress = new Map(current.units.map((unit) => [unit.unitId, {
  level: unit.level,
  unallocatedPoints: unit.unallocatedPoints,
  hp: unit.hp,
  mp: unit.mp,
}]));
assert(
  "胜利结算更新货币与关卡记录",
  commands.applyVictory("1-1", "normal", 3, 120)
    && current.currencies.silver.amount === beforeVictory + 120
    && current.clearedLevelIds.includes("1-1") && current.levelStars["1-1"] === 3,
  "银两+120，1-1已通关且三星",
);
commands.applyVictory("1-1", "normal", 2, 120);
assert("星级保留历史最高", current.levelStars["1-1"] === 3, "重复挑战低星级不覆盖三星");
assert(
  "升级按官方自动成长并保留自由点与当前气血",
  current.units.every((unit) => {
    const before = beforeProgress.get(unit.unitId)!;
    return unit.level >= before.level
      && unit.attributes.constitution === unit.level
      && unit.attributes.spirit === unit.level
      && unit.attributes.strength === unit.level
      && unit.attributes.agility === unit.level
      && unit.unallocatedPoints === before.unallocatedPoints + (unit.level - before.level) * 4
      && unit.hp === before.hp && unit.mp === before.mp;
  }),
  "升级只提高上限并增加自由点，不回满当前HP/MP",
);
assert(
  "自由属性点分配与返还原子生效",
  (() => {
    let xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const baseSpirit = xuanjiane.attributes.spirit;
    const basePoints = xuanjiane.unallocatedPoints;
    commands.spendAttributePoint("xuanjiane", "spirit");
    commands.spendAttributePoint("xuanjiane", "spirit");
    xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const spent = xuanjiane.attributes.spirit === baseSpirit + 2 && xuanjiane.unallocatedPoints === basePoints - 2;
    commands.refundAttributePoint("xuanjiane", "spirit");
    xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    const refunded = xuanjiane.attributes.spirit === baseSpirit + 1 && xuanjiane.unallocatedPoints === basePoints - 1;
    while (xuanjiane.unallocatedPoints > 0) {
      commands.spendAttributePoint("xuanjiane", "spirit");
      xuanjiane = current.units.find((unit) => unit.unitId === "xuanjiane")!;
    }
    const exhausted = xuanjiane.unallocatedPoints === 0;
    return spent && refunded && exhausted
      && !commands.spendAttributePoint("xuanjiane", "spirit")
      && !commands.refundAttributePoint("xuetuan", "strength")
      && validateSession(current).length === 0;
  })(),
  "灵性分配后可返还；耗尽后不能继续加点，自动成长点不能返还",
);
assert(
  "会话校验拒绝缺失、倒退与膨胀属性点",
  (() => {
    const snapshot = JSON.stringify(current.units);
    const missing = structuredClone(current);
    Reflect.deleteProperty(missing.units[0].attributes, "strength");
    const belowAuto = structuredClone(current);
    belowAuto.units[0].attributes.strength = 0;
    const inflated = structuredClone(current);
    inflated.units[0].attributes = { constitution: 100, spirit: 100, strength: 100, agility: 100 };
    inflated.units[0].unallocatedPoints = 999;
    return validateSession(missing).length > 0
      && validateSession(belowAuto).length > 0
      && validateSession(inflated).length > 0
      && !provider.commit(missing) && !provider.commit(belowAuto) && !provider.commit(inflated)
      && JSON.stringify(current.units) === snapshot;
  })(),
  "四项字段、自动成长下限与总点数守恒均在提交边界强制校验",
);
assert(
  "有效章节保持，非法章节不修改会话",
  commands.setChapter(1) && current.chapterId === 1 && !commands.setChapter(999) && current.chapterId === 1,
  "有效章节切换，非法章节不修改会话",
);
const silverBeforeInvalid = current.currencies.silver.amount;
assert(
  "会话命令拒绝非法边界数据",
  !commands.syncBattleBag([{ itemId: "unknown", count: 1 }])
    && !commands.applyVictory("unknown-level", "normal", 99, -10)
    && current.currencies.silver.amount === silverBeforeInvalid
    && !current.clearedLevelIds.includes("unknown-level"),
  `非法背包、关卡、星级与负奖励均不提交；当前银两${current.currencies.silver.amount}，通关${current.clearedLevelIds.join(",")}`,
);
assert(
  "事务提交保持会话根对象身份",
  commands.setChapter(1) && provider.getCurrent() === current,
  "所有场景继续引用同一 SessionProvider 会话",
);
assert(
  "会话校验安全拒绝损坏数据",
  validateSession({} as Parameters<typeof validateSession>[0]).length > 0
    && !provider.commit({ ...current, chapterId: 999 }) && current.chapterId === 1,
  "缺失字段返回错误，非法提交不污染当前会话",
);
const resetSession = provider.reset();
assert(
  "显式重置恢复 Mock 且不恢复刷新进度",
  resetSession !== current && resetSession.sessionId !== current.sessionId
    && resetSession.chapterId === 1 && resetSession.clearedLevelIds.length === 0
    && resetSession.currencies.silver.amount === 500
    && validateSession(resetSession).length === 0,
  "重置后的会话元数据、进度和资源均回到初始值",
);

// ---- 三族会话、人魔控制与辅助、动态主角回归 ----
const raceFixtures = [
  { race: "human", unitId: "jianxiake", name: "飞剑侠", classId: "ren", spellIds: HUMAN_SPELL_IDS },
  { race: "mo", unitId: "hutouguai", name: "虎头怪", classId: "mo", spellIds: MO_SPELL_IDS },
  { race: "xian", unitId: "xuanjiane", name: "玄剑娥", classId: "xian", spellIds: XUANJIANE_SPELL_IDS },
] as const;

const genderedHeroFixtures = [
  ...raceFixtures,
  { race: "human", unitId: "feijiannv", name: "飞剑女", classId: "ren", spellIds: HUMAN_FEMALE_SPELL_IDS },
  { race: "mo", unitId: "humeiren", name: "狐美人", classId: "mo", spellIds: MO_FEMALE_SPELL_IDS },
  { race: "xian", unitId: "shentianbing", name: "神天兵", classId: "xian", spellIds: MALE_XIAN_SPELL_IDS },
] as const;

const officialClassTargets = [
  { skillId: "shixinkuangluan", samples: [[1, 3], [972, 3], [973, 4], [7046, 4], [7047, 5], [25000, 5]] },
  { skillId: "bairimian", samples: [[1, 3], [225, 3], [226, 4], [1637, 4], [1638, 5], [5214, 5], [5215, 6], [11863, 6], [11864, 7]] },
  { skillId: "simianchuge", samples: [[1, 3], [225, 3], [226, 4], [1637, 4], [1638, 5], [5214, 5], [5215, 6], [11863, 6], [11864, 7]] },
  { skillId: "qiankunjiesu", samples: [[1, 3], [116, 3], [117, 4], [1173, 4], [1174, 5], [4532, 5], [4533, 6], [11825, 6], [11826, 7]] },
  { skillId: "moshenfushen", samples: [[1, 3], [116, 3], [117, 4], [1173, 4], [1174, 5], [4532, 5], [4533, 6], [11825, 6], [11826, 7]] },
  { skillId: "yanluozhuiming", samples: [[1, 3], [225, 3], [226, 4], [1637, 4], [1638, 5], [5214, 5], [5215, 6], [11863, 6], [11864, 7]] },
] as const;

assert(
  "人魔五法官方案例目标阈值逐档一致",
  officialClassTargets.every(({ skillId, samples }) =>
    samples.every(([mastery, targets]) => spellTargetCount(SKILLS[skillId], mastery) === targets)),
  officialClassTargets.map(({ skillId }) => `${SKILLS[skillId].name}${spellTargetCount(SKILLS[skillId], 1)}→${spellTargetCount(SKILLS[skillId], 25000)}目标`).join("；"),
);

assert(
  "三族官网初值与成长系数生效",
  (() => {
    const onePoint = { constitution: 1, spirit: 1, strength: 1, agility: 1 };
    const human = playerStatsAt("ren", 0, onePoint);
    const mo = playerStatsAt("mo", 0, onePoint);
    const xian = playerStatsAt("xian", 0, onePoint);
    return human.hp === 384 && human.mp === 320 && human.atk === 73 && human.spd === 8
      && mo.hp === 352 && mo.mp === 222 && mo.atk === 85 && mo.spd === 11
      && xian.hp === 320 && xian.mp === 418 && xian.atk === 72 && xian.spd === 11;
  })(),
  "人1.2/1/0.95/0.8；魔1.1/0.6/1.3/1；仙1/1.4/0.7/1",
);

assert(
  "仙族沿用满熟练要求，人魔按官网初值熟练1",
  (() => {
    const human = initialSpellMastery("ren", 100);
    const mo = initialSpellMastery("mo", 100);
    const xian = initialSpellMastery("xian", 100);
    return Object.values(human).every((value) => value === 1)
      && Object.values(mo).every((value) => value === 1)
      && Object.values(xian).every((value) => value === 10000);
  })(),
  "玄剑娥15法熟练10000；飞剑侠与虎头怪各3法熟练1，施法无熟练门槛",
);

assert(
  "三族 Mock 主角、雪团等级与法术名单严格隔离",
  raceFixtures.every(({ race, unitId, classId, spellIds }) => {
    const session = createMockSession("race-regression", race);
    const hero = session.units.find((unit) => unit.kind === "hero");
    const pet = session.units.find((unit) => unit.kind === "pet");
    const expected = [...spellIds].sort().join(",");
    return validateSession(session).length === 0
      && session.units.map((unit) => unit.unitId).join(",") === `${unitId},xuetuan`
      && hero?.unitId === unitId && hero.level === 100
      && pet?.unitId === "xuetuan" && pet.level === 0 && pet.spellMastery && Object.keys(pet.spellMastery).length === 0
      && hero?.spellMastery && Object.keys(hero.spellMastery).sort().join(",") === expected
      && spellsForClass(classId).map((spell) => spell.id).join(",") === [...spellIds].join(",")
      && learnedSpellsForClass(classId).length === spellIds.length
      && spellIds.every((id) => SKILLS[id].classId === classId);
  }) && raceFixtures.map((fixture) => fixture.spellIds.length).join(",") === "3,3,15"
    && raceFixtures.every((fixture, index) => raceFixtures.every((other, otherIndex) =>
      index === otherIndex || !fixture.spellIds.some((id) =>
        (other.spellIds as readonly string[]).includes(id))))
    && raceFixtures[0].name === "飞剑侠" && raceFixtures[1].name === "虎头怪" && raceFixtures[2].name === "玄剑娥",
  "人=飞剑侠3法、魔=虎头怪3法、仙=玄剑娥15法；雪团0级且无法术熟练度",
);

assert(
  "六名男女主角使用正确职业、姓名与法术且会话校验通过",
  genderedHeroFixtures.every(({ race, unitId, name, classId, spellIds }) => {
    const session = createMockSession("gendered-heroes", race, unitId, "云清尘");
    const hero = session.units.find((unit) => unit.kind === "hero")!;
    return validateSession(session).length === 0
      && PLAYER_UNITS[unitId].name === name
      && PLAYER_UNITS[unitId].classId === classId
      && sessionHero(session).id === unitId && sessionHero(session).name === "云清尘"
      && hero.name === "云清尘"
      && Object.keys(hero.spellMastery).sort().join(",") === [...spellIds].sort().join(",")
      && learnedSpellsForUnit(unitId).map((spell) => spell.id).join(",") === [...spellIds].join(",")
      && Object.keys(initialSpellMasteryForUnit(unitId, 100)).sort().join(",") === [...spellIds].sort().join(",");
  }) && genderedHeroFixtures.length === 6
    && !(HUMAN_FEMALE_SPELL_IDS as readonly string[]).includes("shixinkuangluan")
    && !(HUMAN_MALE_SPELL_IDS as readonly string[]).includes("wandugongxin")
    && !(MO_FEMALE_SPELL_IDS as readonly string[]).includes("qiankunjiesu")
    && !(MO_MALE_SPELL_IDS as readonly string[]).includes("hanqingmomo")
    && (MALE_XIAN_SPELL_IDS as readonly string[]).includes("xiuliqiankun") && !(XUANJIANE_SPELL_IDS as readonly string[]).includes("xiuliqiankun")
    && (XUANJIANE_SPELL_IDS as readonly string[]).includes("jiuyinchunhuo") && !(MALE_XIAN_SPELL_IDS as readonly string[]).includes("jiuyinchunhuo")
    && MALE_XIAN_SPELL_IDS.filter((id) => SKILLS[id].category === "wind").length === 5
    && XUANJIANE_SPELL_IDS.filter((id) => SKILLS[id].category === "fire").length === 5
    && ["leitingpili", "tianzhudimie", "longjuanyuji", "jiulongbingfeng"].every((id) =>
      (MALE_XIAN_SPELL_IDS as readonly string[]).includes(id) && (XUANJIANE_SPELL_IDS as readonly string[]).includes(id))
    && spellCategorySummary("jianxiake") === "混乱·昏睡·封印"
    && spellCategorySummary("feijiannv") === "毒·昏睡·封印"
    && spellCategorySummary("hutouguai") === "急速·强力·震慑"
    && spellCategorySummary("humeiren") === "盘丝·强力·震慑"
    && spellCategorySummary("shentianbing") === "风·雷·水"
    && spellCategorySummary("xuanjiane") === "火·雷·水",
  "六名角色法术按性别隔离：人男混/女毒、魔男速/女盘、仙男风/女火，水雷共有",
);

assert(
  "角色名边界与会话切换按具体角色重建",
  (() => {
    let longRejected = false;
    let invalidRejected = false;
    try { createMockSession("name", "xian", "xuanjiane", "一二三四五六七八九十一二三"); } catch { longRejected = true; }
    try { createMockSession("name", "xian", "xuanjiane", "云清尘!"); } catch { invalidRejected = true; }
    const provider = new SessionProvider();
    const male = provider.selectHero("xian", "shentianbing", "御风");
    const female = provider.selectHero("xian", "xuanjiane", "照雪");
    const sameFemale = provider.selectHero("xian", "xuanjiane", "照雪");
    const dialogue = adaptHeroDialogue(CHAPTERS[0].levels[0].preDialogue, sessionHero(female))!;
    const runtime = buildUnits({
      seed: 1,
      players: [{ unitId: "xuanjiane", name: "照雪", level: 100, row: 1, col: 1, equip: {} }],
      enemies: [],
    }, { get: () => undefined });
    return longRejected && invalidRejected
      && male.units[0].unitId === "shentianbing" && male.units[0].name === "御风"
      && female !== male && female.units[0].unitId === "xuanjiane" && female.units[0].name === "照雪"
      && sameFemale === female
      && dialogue.some((line) => line.speaker === "照雪" && line.portrait === "xuanjiane")
      && runtime[0].name === "照雪";
  })(),
  "拒绝超长/非法姓名；同族男女切换更换unitId；姓名进入剧情和战斗单位",
);

assert(
  "战前与战后对话动态跟随当前主角且不污染关卡原文",
  (() => {
    const level = CHAPTERS[0].levels[0];
    const original = JSON.stringify(level);
    return raceFixtures.every(({ unitId, name }) => {
      const hero = { id: unitId, name };
      const pre = adaptHeroDialogue(level.preDialogue, hero)!;
      const post = adaptHeroDialogue(level.postDialogue, hero)!;
      return pre.some((line) => line.speaker === name && line.portrait === unitId && !line.text.includes("玄剑娥"))
        && post.length === 2
        && JSON.stringify(level) === original;
    });
  })(),
  "三族说话人、正文和头像正确替换，战后剧情数据保持不可变",
);

{
  const raceProvider = new SessionProvider();
  const original = raceProvider.start();
  const originalHero = original.units.find((unit) => unit.kind === "hero")!;
  const originalMax = unitMaxStats(original, originalHero.unitId);
  original.currencies.silver.amount = 777;
  original.clearedLevelIds = ["1-1"];
  original.levelStars = { "1-1": 3 };
  originalHero.hp = originalMax.hp - 31;
  originalHero.mp = originalMax.mp - 17;
  const originalPet = original.units.find((unit) => unit.kind === "pet")!;
  originalPet.hp -= 7;
  const snapshot = JSON.stringify(original.units);
  const metadata = {
    sessionId: original.sessionId,
    silver: original.currencies.silver.amount,
    chapterId: original.chapterId,
    cleared: [...original.clearedLevelIds],
    stars: { ...original.levelStars },
  };
  const same = raceProvider.selectHero("xian");
  const samePreserved = same === original && same.sessionId === metadata.sessionId
    && same.currencies.silver.amount === metadata.silver && same.chapterId === metadata.chapterId
    && JSON.stringify(same.clearedLevelIds) === JSON.stringify(metadata.cleared)
    && JSON.stringify(same.levelStars) === JSON.stringify(metadata.stars)
    && JSON.stringify(same.units) === snapshot;

  let switched = true;
  const formations: string[] = [];
  for (const race of ["human", "mo", "xian"] as const) {
    const next = raceProvider.selectHero(race);
    const expected = raceFixtures.find((fixture) => fixture.race === race)!;
    const formation = formationForSession(next);
    const cells = formation.map((slot) => `${slot.row},${slot.col}`);
    const nextSnapshot = JSON.stringify(next);
    const sameRace = raceProvider.selectHero(race);
    formations.push(`${race}:${formation.map((slot) => slot.unitId).join(",")}`);
    switched = switched && next !== original && next.sessionId !== metadata.sessionId
      && sameRace === next && JSON.stringify(sameRace) === nextSnapshot
      && next.units[0].unitId === expected.unitId
      && validateSession(next).length === 0
      && formation.map((slot) => slot.unitId).join(",") === `${expected.unitId},xuetuan`
      && new Set(cells).size === cells.length
      && cells.every((cell) => {
        const [row, col] = cell.split(",").map(Number);
        return row >= 0 && row <= 2 && col >= 0 && col <= 2;
      });
  }
  assert(
    "SessionProvider 同族保留会话、换族新建且布阵动态跟随",
    samePreserved && switched && validateSession(original).length === 0,
    `同族保留ID/银两/关卡/HP/MP；${formations.join("；")}`,
  );
}

/** 零抗性、零攻击的本地 stub；控制命中仍走引擎公式与种子随机。 */
function controlledRaceBattle(skillId: string, unitId = "jianxiake") {
  const state = createBattleState(tacticSetup([{ ...heroSlot, unitId }]), tacticCatalog);
  state.rng = makeRng(0);
  for (const unit of state.units) unit.spd = 0;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  enemy.atk = 0;
  enemy.hit = 1;
  const caster = state.units.find((unit) => unit.side === "player")!;
  caster.hit = 1;
  caster.mp = Math.max(caster.maxMp, spellMpCost(SKILLS[skillId], 10000) * 2);
  return { state, caster, enemy };
}

const controlFixtures = [
  { skillId: "shixinkuangluan", kind: "chaos" },
  { skillId: "bairimian", kind: "sleep" },
  { skillId: "simianchuge", kind: "seal" },
] as const;

assert(
  "人法控制事件与同类重施保留较长持续",
  controlFixtures.every(({ skillId, kind }) => {
    const { state, caster, enemy } = controlledRaceBattle(skillId);
    const skill = SKILLS[skillId];
    const cost = spellMpCost(skill, 10000);
    const mpBefore = caster.mp;
    const first = stepRound(state, { kind: "skill", skillId, targetUid: enemy.uid });
    const firstControl = first.find((event) => event.t === "control" && event.skillId === skillId);
    const firstStatus = enemy.statuses.find((status) => status.kind === kind);
    const firstOk = firstControl?.t === "control" && firstControl.applied && !firstControl.resisted
      && firstControl.duration === skill.controlMaxTurns! - 1 // 从选择时起算，事件报回合末剩余值
      && first.some((event) => event.t === "status" && event.uid === enemy.uid && event.kind === kind)
      && first.some((event) => event.t === "skill" && event.uid === caster.uid
        && event.skillId === skillId && event.targetUids.includes(enemy.uid))
      && firstStatus?.duration === skill.controlMaxTurns! - 1
      && caster.mp === mpBefore - cost;

    // 第一回合末已递减；同族重施必须取 max(剩余, 技能上限)，不能把持续重置得更短。
    caster.mp = Math.max(caster.maxMp, cost);
    state.rng = makeRng(0);
    const second = stepRound(state, { kind: "skill", skillId, targetUid: enemy.uid });
    const secondControl = second.find((event) => event.t === "control" && event.skillId === skillId);
    return firstOk && secondControl?.t === "control" && secondControl.applied
      && secondControl.duration === skill.controlMaxTurns! - 1
      && enemy.statuses.find((status) => status.kind === kind)?.duration === skill.controlMaxTurns! - 1
      && skill.controlMaxTurns! <= CLASS_SPELL_VERIFICATION.control.maxDurationTurns;
  }),
  "失心狂乱/百日眠/四面楚歌均产生 status+control；重施后仍保持5/8/8回合上限",
);

function highMasteryChaosBattle(seed = 123) {
  const state = createBattleState({
    seed,
    players: [{ ...heroSlot, unitId: "jianxiake" }],
    enemies: [
      { unitId: "dummy", row: 0, col: 0 },
      { unitId: "dummy", row: 1, col: 0 },
    ],
  }, tacticCatalog);
  for (const unit of state.units) {
    unit.spd = 0;
    unit.dodge = 0;
    unit.crit = 0;
  }
  const caster = state.units.find((unit) => unit.side === "player")!;
  const chaotic = state.units.find((unit) => unit.uid === "e_dummy_00")!;
  const ally = state.units.find((unit) => unit.uid === "e_dummy_10")!;
  caster.hit = 1;
  caster.spellMastery.shixinkuangluan = 10000;
  caster.mp = Math.max(caster.maxMp, spellMpCost(SKILLS.shixinkuangluan, 10000));
  chaotic.atk = 10;
  chaotic.hit = 1;
  ally.alive = false;
  ally.hp = 0;
  stepRound(state, { [caster.uid]: { kind: "skill", skillId: "shixinkuangluan", targetUid: chaotic.uid } });
  ally.alive = true;
  ally.hp = ally.maxHp;
  chaotic.spd = 100;
  state.rng = makeRng(seed);
  return { state, caster, chaotic, ally };
}

function chaosAttackTarget(seed: number, firstRoll?: number): string | undefined {
  const { state, caster, chaotic } = highMasteryChaosBattle(seed);
  if (firstRoll !== undefined) {
    let first = true;
    state.rng = () => {
      if (first) {
        first = false;
        return firstRoll;
      }
      return 0.5;
    };
  }
  const events = stepRound(state, { [caster.uid]: { kind: "defend" } });
  for (const event of events) {
    if (event.t === "skill" && event.uid === chaotic.uid && event.skillId === "attack") {
      return event.targetUids[0];
    }
  }
  return undefined;
}

assert(
  "失心狂乱按随机结果攻击战场任意其他单位",
  (() => {
    const { caster, chaotic, ally } = highMasteryChaosBattle();
    const playerTarget = chaosAttackTarget(123, 0);
    const allyTarget = chaosAttackTarget(123, 0.999);
    return chaotic.statuses.some((status) => status.kind === "chaos")
      && playerTarget === caster.uid
      && allyTarget === ally.uid
      && playerTarget !== chaotic.uid
      && allyTarget !== chaotic.uid;
  })(),
  "同一场战斗既可随机攻击我方，也可攻击己方队友，不执行原敌方指令",
);

assert(
  "混乱状态普攻己方不套用1点伤害限制",
  (() => {
    const { state, caster, chaotic, ally } = highMasteryChaosBattle();
    let first = true;
    state.rng = () => {
      if (first) {
        first = false;
        return 0.999;
      }
      return 0.5;
    };
    const events = stepRound(state, { [caster.uid]: { kind: "defend" } });
    return events.some((event) => event.t === "damage"
      && event.attacker === chaotic.uid && event.uid === ally.uid && event.amount > 1);
  })(),
  "失心狂乱随机攻击己方队友仍按正常普攻伤害结算",
);

assert(
  "白日眠禁止目标行动",
  (() => {
    const { state, enemy } = controlledRaceBattle("bairimian");
    stepRound(state, { kind: "skill", skillId: "bairimian", targetUid: enemy.uid });
    const hpBefore = enemy.hp;
    const sleeping = stepRound(state, { kind: "defend" });
    return !sleeping.some((event) => event.t === "skill" && event.uid === enemy.uid)
      && enemy.hp === hpBefore && enemy.statuses.some((status) => status.kind === "sleep");
  })(),
  "睡眠目标应跳过行动；无手动指令的敌人也不得触发AI",
);

function sleepingPlayerBattle() {
  const bag = emptyBag();
  addToBag(bag, "hp_pill", 1);
  addToBag(bag, "mp_pill", 1);
  const state = createBattleState(tacticSetup([
    heroSlot,
    { ...heroSlot, unitId: "jianxiake", row: 2, col: 2 },
  ], bag), tacticCatalog);
  state.rng = () => 1;
  for (const unit of state.units) unit.spd = 0;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  enemy.atk = 0;
  enemy.hit = 0;
  const caster = state.units.find((unit) => unit.uid === "p_xuanjiane")!;
  const ally = state.units.find((unit) => unit.uid === "p_jianxiake")!;
  ally.hp = Math.min(100, ally.maxHp);
  caster.statuses.push({ kind: "sleep", duration: 2 });
  return { state, caster, ally };
}

assert(
  "百日眠允许对友方使用补血道具",
  (() => {
    const { state, caster, ally } = sleepingPlayerBattle();
    const before = ally.hp;
    const events = stepRound(state, {
      p_xuanjiane: { kind: "item", itemId: "hp_pill", targetUid: ally.uid },
      p_jianxiake: { kind: "defend" },
    });
    const heal = events.find((event) => event.t === "skill"
      && event.uid === caster.uid && event.skillId === "use_item");
    return heal?.t === "skill" && heal.targetUids.includes(ally.uid)
      && ally.hp === Math.min(ally.maxHp, before + 200)
      && !state.bag.some((slot) => slot?.itemId === "hp_pill");
  })(),
  "睡眠者可消耗回合并指定其他存活友方补血，不只限自身",
);

assert(
  "白日眠取消防御保护蓝药与补法道具",
  (() => {
    const actions: PlayerAction[] = [
      { kind: "defend" },
      { kind: "protect", targetUid: "p_jianxiake" },
      { kind: "potion" },
      { kind: "item", itemId: "mp_pill", targetUid: "p_xuanjiane" },
    ];
    return actions.every((action) => {
      const { state, caster } = sleepingPlayerBattle();
      const mpBefore = caster.mp;
      const events = stepRound(state, {
        p_xuanjiane: action,
        p_jianxiake: { kind: "defend" },
      });
      return caster.statuses.some((status) => status.kind === "sleep")
        && caster.mp === mpBefore
        && !events.some((event) => event.t === "defend" && event.uid === caster.uid)
        && !events.some((event) => event.t === "guard" && event.uid === caster.uid)
        && !events.some((event) => event.t === "skill" && event.uid === caster.uid)
        && !events.some((event) => event.t === "mp" && event.uid === caster.uid)
        && state.bag.some((slot) => slot?.itemId === "mp_pill" && slot.count === 1);
    });
  })(),
  "官网经典版昏睡规则：攻击/防御/保护/魔法/逃跑指令取消，只保留补血道具",
);

assert(
  "满熟练失心狂乱的多seed目标分布覆盖敌我双方",
  (() => {
    const counts = { player: 0, ally: 0, self: 0 };
    for (let seed = 1; seed <= 200; seed += 1) {
      const { caster, chaotic, ally } = highMasteryChaosBattle(seed);
      const target = chaosAttackTarget(seed);
      if (target === caster.uid) counts.player += 1;
      else if (target === ally.uid) counts.ally += 1;
      else if (target === chaotic.uid) counts.self += 1;
    }
    return counts.player >= 60 && counts.ally >= 60 && counts.self === 0;
  })(),
  "200局中敌我目标均大量出现，证明不是固定攻击己方或自身",
);

assert(
  "百日眠受到非防御攻击后醒来",
  (() => {
    const { state, caster, enemy } = controlledRaceBattle("bairimian");
    stepRound(state, { kind: "skill", skillId: "bairimian", targetUid: enemy.uid });
    caster.spd = 10;
    const hpBefore = enemy.hp;
    state.rng = makeRng(0);
    const attacked = stepRound(state, { kind: "attack", targetUid: enemy.uid });
    const hit = attacked.find((event): event is Extract<BattleEvent, { t: "damage" }> =>
      event.t === "damage" && event.attacker === caster.uid && event.uid === enemy.uid && !event.missed);
    return hit !== undefined && hit.amount > 0 && enemy.hp < hpBefore
      && attacked.some((event) => event.t === "status" && event.uid === enemy.uid && event.kind === "sleep")
      && !enemy.statuses.some((status) => status.kind === "sleep");
  })(),
  "玩家普攻命中后移除睡眠并产生打断事件",
);

assert(
  "四面楚歌禁止行动且免疫伤害并产生 MISS",
  (() => {
    const { state, caster, enemy } = controlledRaceBattle("simianchuge");
    stepRound(state, { kind: "skill", skillId: "simianchuge", targetUid: enemy.uid });
    const hpBefore = enemy.hp;
    state.rng = makeRng(0);
    const events = stepRound(state, { kind: "attack", targetUid: enemy.uid });
    const miss = events.find((event): event is Extract<BattleEvent, { t: "damage" }> =>
      event.t === "damage" && event.attacker === caster.uid && event.uid === enemy.uid);
    return !events.some((event) => event.t === "skill" && event.uid === enemy.uid)
      && miss?.t === "damage" && miss.missed && miss.amount === 0
      && miss.hpAfter === hpBefore && !miss.dead && enemy.hp === hpBefore
      && enemy.statuses.some((status) => status.kind === "seal");
  })(),
  "封印目标不行动；普攻产生 amount=0/missed=true，HP与封印状态不变",
);

function supportRaceBattle() {
  const players: BattleSetup["players"] = [
    { ...heroSlot, unitId: "hutouguai" },
    petSlot,
    { ...heroSlot, unitId: "jianxiake", row: 2, col: 2, hp: 0 },
  ];
  const state = createBattleState(tacticSetup(players), tacticCatalog);
  state.rng = makeRng(0);
  for (const unit of state.units) unit.spd = 0;
  const enemy = state.units.find((unit) => unit.side === "enemy")!;
  enemy.atk = 0;
  const caster = state.units.find((unit) => unit.uid === "p_hutouguai")!;
  caster.mp = 1000;
  return { state, caster, enemy };
}

for (const fixture of [
  { skillId: "qiankunjiesu", stat: "spd", value: 20, label: "速度" },
  { skillId: "moshenfushen", stat: "atk", value: 18, label: "攻击" },
] as const) {
  assert(
    `魔神辅助 ${SKILLS[fixture.skillId].name} 对存活友方按百分比生效`,
    (() => {
      const { state, caster } = supportRaceBattle();
      const skill = SKILLS[fixture.skillId];
      const mpBefore = caster.mp;
      const events = stepRound(state, {
        p_hutouguai: { kind: "skill", skillId: fixture.skillId },
        p_xuetuan: { kind: "defend" },
      });
      const buffs = events.filter((event): event is Extract<BattleEvent, { t: "buff" }> =>
        event.t === "buff" && event.sourceSkillId === fixture.skillId);
      const living = state.units.filter((unit) => unit.side === "player" && unit.alive);
      const dead = state.units.find((unit) => unit.uid === "p_jianxiake")!;
      const pet = state.units.find((unit) => unit.uid === "p_xuetuan")!;
      const enemy = state.units.find((unit) => unit.side === "enemy")!;
      const buffStateOk = buffs.length === living.length
        && living.every((unit) => buffs.some((event) => event.uid === unit.uid
          && event.stat === fixture.stat && event.value === fixture.value
          && event.duration === 8 && event.duration <= CLASS_SPELL_VERIFICATION.buff.maxDurationTurns))
        && living.every((unit) => unit.buffs.some((buff) => buff.stat === fixture.stat
          && buff.value === fixture.value && buff.duration === 7))
        && dead.buffs.length === 0 && !buffs.some((event) => event.uid === dead.uid)
        && caster.mp === mpBefore - spellMpCost(skill, 10000)
        && (fixture.skillId !== "moshenfushen" || (living.every((unit) => unit.empowerHitTurns === 7)
          && buffs.every((event) => event.empowerHitTurns === 8)));
      let behaviorOk = false;
      if (fixture.skillId === "qiankunjiesu") {
        // 雪团基础速度40低于敌方45，20%后为48，应实际改变出手顺序。
        pet.spd = 40;
        caster.spd = 10;
        enemy.spd = 45;
        const next = stepRound(state, {
          p_hutouguai: { kind: "defend" },
          p_xuetuan: { kind: "defend" },
        });
        behaviorOk = next.find((event) => event.t === "turn")?.uid === pet.uid;
      } else {
        const baseline = supportRaceBattle();
        baseline.enemy.def = 0;
        enemy.def = 0;
        baseline.caster.crit = 0;
        caster.crit = 0;
        baseline.caster.hit = 1;
        caster.hit = 1;
        baseline.state.rng = makeRng(0);
        state.rng = makeRng(0);
        const baseEvents = stepRound(baseline.state, {
          p_hutouguai: { kind: "attack", targetUid: baseline.enemy.uid },
          p_xuetuan: { kind: "defend" },
        });
        const buffedEvents = stepRound(state, {
          p_hutouguai: { kind: "attack", targetUid: enemy.uid },
          p_xuetuan: { kind: "defend" },
        });
        const baseDamage = damageTo(baseEvents, baseline.enemy.uid) ?? 0;
        const buffedDamage = damageTo(buffedEvents, enemy.uid) ?? 0;
        behaviorOk = baseDamage > 0 && buffedDamage > baseDamage;
      }
      return buffStateOk && behaviorOk;
    })(),
    `自身与雪团获得${fixture.value}%${fixture.label}Buff，持续8回合且实际影响行动；0血飞剑侠不获得`,
  );
}

assert(
  "阎罗追命按当前HP/MP百分比扣除",
  (() => {
    const { state, enemy } = supportRaceBattle();
    enemy.hp = 123;
    enemy.maxHp = 10000;
    enemy.mp = 57;
    enemy.maxMp = 600;
    const skill = SKILLS.yanluozhuiming;
    const events = stepRound(state, {
      p_hutouguai: { kind: "skill", skillId: skill.id, targetUid: enemy.uid },
      p_xuetuan: { kind: "defend" },
    });
    const drain = events.find((event): event is Extract<BattleEvent, { t: "drain" }> =>
      event.t === "drain" && event.uid === enemy.uid);
    return drain !== undefined && drain.hpLoss === Math.floor(123 * skill.drainRates!.hp)
      && drain.mpLoss === Math.floor(57 * skill.drainRates!.mp)
      && drain.hpAfter === 111 && drain.mpAfter === 52 && !drain.dead
      && enemy.hp === 111 && enemy.mp === 52 && enemy.alive
      && !events.some((event) => event.t === "damage" && event.uid === enemy.uid);
  })(),
  "上限10000HP/600MP、当前123HP/57MP时按10%扣除12/5，而非按上限扣除",
);

{
  const { state, enemy } = supportRaceBattle();
  enemy.hp = 1;
  enemy.mp = 1;
  const events = stepRound(state, {
    p_hutouguai: { kind: "skill", skillId: "yanluozhuiming", targetUid: enemy.uid },
    p_xuetuan: { kind: "defend" },
  });
  const drain = events.find((event): event is Extract<BattleEvent, { t: "drain" }> =>
    event.t === "drain" && event.uid === enemy.uid);
  assert(
    "阎罗追命低血量至少扣除1点并可致死",
    drain !== undefined && drain.hpLoss === 1 && drain.mpLoss === 1
      && drain.hpAfter === 0 && drain.mpAfter === 0 && drain.dead
      && !enemy.alive && events.some((event) => event.t === "death" && event.uid === enemy.uid),
    drain ? `1HP/1MP实际扣除${drain.hpLoss}/${drain.mpLoss}，dead=${drain.dead}；取整规则为待核实本地规则`
      : "未产生drain事件",
  );
}

const ownSpellByUnit = {
  jianxiake: "shixinkuangluan",
  hutouguai: "qiankunjiesu",
  xuanjiane: "diyuliehuo",
} as const;
const foreignSpellByUnit = {
  jianxiake: "diyuliehuo",
  hutouguai: "bairimian",
  xuanjiane: "simianchuge",
} as const;

assert(
  "动态单 action 旧签名作用于当前主角",
  raceFixtures.every(({ unitId }) => {
    const skillId = ownSpellByUnit[unitId];
    const { state, caster, enemy } = controlledRaceBattle(skillId, unitId);
    const targetUid = SKILLS[skillId].targetRule === "allAllies" ? undefined : enemy.uid;
    const events = stepRound(state, { kind: "skill", skillId, targetUid });
    const actorSpell = events.find((event) => event.t === "skill" && event.skillId === skillId);
    return actorSpell?.t === "skill" && actorSpell.uid === caster.uid
      && caster.uid === `p_${unitId}`
      && (unitId === "xuanjiane" || !state.units.some((unit) => unit.uid === "p_xuanjiane"))
      && !events.some((event) => event.t === "fizzle");
  }),
  "飞剑侠/虎头怪/玄剑娥分别路由到自身UID，不再硬编码p_xuanjiane",
);

assert(
  "动态主角MP不足与跨族法术均拒绝",
  raceFixtures.every(({ unitId }) => {
    const ownSpell = ownSpellByUnit[unitId];
    const poor = controlledRaceBattle(ownSpell, unitId);
    const ownTarget = SKILLS[ownSpell].targetRule === "allAllies" ? undefined : poor.enemy.uid;
    poor.caster.mp = spellMpCost(SKILLS[ownSpell], 10000) - 1;
    const mpBefore = poor.caster.mp;
    const deniedMp = stepRound(poor.state, { kind: "skill", skillId: ownSpell, targetUid: ownTarget });
    const mpOk = deniedMp.some((event) => event.t === "fizzle"
      && event.uid === poor.caster.uid && event.reason === "mp")
      && poor.caster.mp === mpBefore
      && !deniedMp.some((event) => event.t === "skill" && event.uid === poor.caster.uid);

    const foreignSpell = foreignSpellByUnit[unitId];
    const cross = controlledRaceBattle(foreignSpell, unitId);
    const crossMpBefore = cross.caster.mp;
    const deniedClass = stepRound(cross.state, { kind: "skill", skillId: foreignSpell, targetUid: cross.enemy.uid });
    const classOk = deniedClass.some((event) => event.t === "fizzle"
      && event.uid === cross.caster.uid && event.reason === "unlearned")
      && cross.caster.mp === crossMpBefore
      && !deniedClass.some((event) => event.t === "skill" && event.uid === cross.caster.uid);
    return mpOk && classOk;
  }),
  "三族各自MP不足返回mp，跨族名单返回unlearned，均不扣蓝或施法",
);

let legacyXianCasts = 0;
for (const skillId of XUANJIANE_SPELL_IDS) {
  const { state, caster, enemy } = controlledRaceBattle(skillId, "xuanjiane");
  const cost = spellMpCost(SKILLS[skillId], 10000);
  const mpBefore = caster.mp;
  const events = stepRound(state, { kind: "skill", skillId, targetUid: enemy.uid });
  if (events.some((event) => event.t === "skill" && event.uid === "p_xuanjiane" && event.skillId === skillId)
    && events.some((event) => event.t === "damage" && event.attacker === "p_xuanjiane"
      && event.uid === enemy.uid && !event.missed && event.amount > 0)
    && !events.some((event) => event.t === "fizzle")
    && caster.mp === mpBefore - cost) {
    legacyXianCasts += 1;
  }
}
assert(
  "仙族旧15法回归名单与逐法施法不变",
  legacyXianCasts === 15 && XUANJIANE_SPELL_IDS.length === 15
    && JSON.stringify(XUANJIANE_SPELL_IDS) === JSON.stringify(expectedXuanjianeSpells.map(([id]) => id))
    && XUANJIANE_SPELL_IDS.every((id) => spellsForClass("xian").some((spell) => spell.id === id))
    && !HUMAN_SPELL_IDS.some((id) => (XUANJIANE_SPELL_IDS as readonly string[]).includes(id))
    && !MO_SPELL_IDS.some((id) => (XUANJIANE_SPELL_IDS as readonly string[]).includes(id)),
  `旧15法逐法实际施法通过${legacyXianCasts}/15，原目标/耗蓝/熟练度回归保持不变`,
);

let maleXianCasts = 0;
for (const skillId of MALE_XIAN_SPELL_IDS) {
  const { state, enemy } = controlledRaceBattle(skillId, "shentianbing");
  const events = stepRound(state, { kind: "skill", skillId, targetUid: enemy.uid });
  if (events.some((event) => event.t === "skill" && event.uid === "p_shentianbing" && event.skillId === skillId)
    && events.some((event) => event.t === "damage" && event.attacker === "p_shentianbing"
      && event.uid === enemy.uid && !event.missed && event.amount > 0)
    && !events.some((event) => event.t === "fizzle")) {
    maleXianCasts += 1;
  }
}
assert(
  "神天兵风水雷15法逐法实际施法",
  maleXianCasts === 15 && MALE_XIAN_SPELL_IDS.length === 15
    && spellsForUnit("shentianbing").every((spell) => spell.classId === "xian"),
  `风/雷/水各5法，实际施法通过${maleXianCasts}/15`,
);

assert(
  "飞剑女万毒攻心可施法并造成伤害",
  (() => {
    const { state, caster, enemy } = controlledRaceBattle("wandugongxin", "feijiannv");
    const events = stepRound(state, { kind: "skill", skillId: "wandugongxin", targetUid: enemy.uid });
    return events.some((event) => event.t === "skill" && event.skillId === "wandugongxin")
      && events.some((event) => event.t === "damage" && event.attacker === caster.uid
        && event.uid === enemy.uid && !event.missed && event.amount > 0)
      && !events.some((event) => event.t === "fizzle");
  })(),
  "女族专属毒法进入实际战斗名单，不再只有首页文案",
);

assert(
  "万毒攻心读取抗中毒而不是抗雷",
  (() => {
    const damageWith = (thunder: number, poison: number): number => {
      const { state, caster, enemy } = controlledRaceBattle("wandugongxin", "feijiannv");
      enemy.resistances.thunder = thunder;
      enemy.resistances.poison = poison;
      const events = stepRound(state, { kind: "skill", skillId: "wandugongxin", targetUid: enemy.uid });
      return events.find((event): event is Extract<BattleEvent, { t: "damage" }> =>
        event.t === "damage" && event.attacker === caster.uid && event.uid === enemy.uid,
      )?.amount ?? 0;
    };
    const base = damageWith(0, 0);
    return base > 0 && damageWith(80, 0) === base && damageWith(0, 80) < base;
  })(),
  "毒法独立使用抗中毒；高抗雷不影响毒伤，高抗毒按比例降低毒伤",
);

assert(
  "狐美人含情脉脉可施法并施加盘丝增益",
  (() => {
    const { state, caster } = controlledRaceBattle("hanqingmomo", "humeiren");
    const events = stepRound(state, { p_humeiren: { kind: "skill", skillId: "hanqingmomo" } });
    return events.some((event) => event.t === "buff" && event.sourceSkillId === "hanqingmomo"
      && event.uid === caster.uid && event.stat === "def" && event.duration === 8)
      && !events.some((event) => event.t === "fizzle");
  })(),
  "女魔专属盘丝进入实际战斗名单；具体抗性公式仍按技能详情标注待核实",
);

assert(
  "同族异性专属法术被战斗引擎拒绝",
  [
    ["jianxiake", "wandugongxin"],
    ["feijiannv", "shixinkuangluan"],
    ["hutouguai", "hanqingmomo"],
    ["humeiren", "qiankunjiesu"],
    ["shentianbing", "jiuyinchunhuo"],
    ["xuanjiane", "xiuliqiankun"],
  ].every(([unitId, skillId]) => {
    const { state, caster } = controlledRaceBattle(skillId, unitId);
    const mpBefore = caster.mp;
    const events = stepRound(state, { kind: "skill", skillId });
    return events.some((event) => event.t === "fizzle" && event.reason === "unlearned")
      && caster.mp === mpBefore;
  }),
  "混乱/毒、加速/盘丝、风法/火法六组异性专属技能均不串用",
);

// ==================== 召唤兽内丹系统 ====================
const NEIDAN_TEMPLATES = allNeidans();
assert(
  "内丹配置：四界17种模板齐全，5种技能类型正确",
  NEIDAN_TEMPLATES.length === 17
    && NEIDAN_TEMPLATES.filter((n) => n.skillType !== "none").length === 5
    && neidanById("haoran_zhengqi")?.skillType === "manaFeedback"
    && neidanById("geshan_daniu")?.skillType === "splash"
    && neidanById("jieli_dali")?.skillType === "counter"
    && neidanById("lingbo_weibu")?.skillType === "dodge"
    && neidanById("andu_chencang")?.skillType === "ignoreDodgeCounter",
  `模板 ${NEIDAN_TEMPLATES.length} 种，技能 ${NEIDAN_TEMPLATES.filter((n) => n.skillType !== "none").map((n) => n.name).join("/")}`,
);

assert(
  "内丹数值：Lv100 触发率/效果对齐官方基准 32.47%/45.54%",
  Math.abs(neidanRate(neidanById("haoran_zhengqi")!, 100) - 0.3247) < 1e-6
    && Math.abs(neidanPower(neidanById("haoran_zhengqi")!, 100) - 0.4554) < 1e-6
    && neidanRate(neidanById("haoran_zhengqi")!, 1) > 0
    && neidanRate(neidanById("haoran_zhengqi")!, 1) < neidanRate(neidanById("haoran_zhengqi")!, 100)
    && neidanExpToNext(1) > 0 && neidanExpToNext(100) > neidanExpToNext(1),
  `Lv100 rate=${neidanRate(neidanById("haoran_zhengqi")!, 100).toFixed(4)}, Lv1 rate=${neidanRate(neidanById("haoran_zhengqi")!, 1).toFixed(4)}`,
);

// 内丹属性加成进入 buildUnits 与 unitMaxStats（共用 aggregateNeidans/applyNeidanToStats）
{
  const baseSlot = { ...petSlot, level: 100 };
  const noNd = buildUnits(tacticSetup([baseSlot]), tacticCatalog).find((u) => u.defId === "xuetuan")!;
  const withNd = buildUnits(tacticSetup([{ ...baseSlot, neidans: [{ neidanId: "haoran_zhengqi", level: 100, exp: 0 }] }]), tacticCatalog)
    .find((u) => u.defId === "xuetuan")!;
  assert(
    "内丹属性加成：浩然正气 Lv100 使召唤兽攻击按 attrBase 提升",
    withNd.atk > noNd.atk && withNd.neidanRealms[0] === "ren"
      && !!withNd.neidanSkills.manaFeedback && withNd.neidanSkills.manaFeedback!.rate > 0,
    `atk ${noNd.atk} → ${withNd.atk}，realm=${withNd.neidanRealms[0]}`,
  );
  // applyNeidanToStats 直接校验（面板 unitMaxStats 共用）
  const dummy = { hp: 100, mp: 100, atk: 100, spd: 100, dodge: 0.1, hit: 0.9 };
  const agg = aggregateNeidans([{ neidanId: "haoran_zhengqi", level: 100, exp: 0 }]);
  const boosted = applyNeidanToStats(dummy, agg);
  assert(
    "内丹聚合：atkPct 百分比加成与 dodge/hit 概率点加成正确",
    boosted.atk > dummy.atk && boosted.hp === dummy.hp && boosted.dodge === dummy.dodge,
    `atk ${dummy.atk}→${boosted.atk}, hp ${dummy.hp}→${boosted.hp}`,
  );
}

// 浩然正气：物攻命中后法力反噬伤敌，目标法力不损耗（官方口径）
{
  let feedbackHit = 0;
  let targetMpChanged = false;
  for (let seed = 0; seed < 12 && feedbackHit === 0; seed += 1) {
    const setup = tacticSetup([{
      ...petSlot, level: 100,
      neidans: [{ neidanId: "haoran_zhengqi", level: 100, exp: 0 }],
    }]);
    const state = createBattleState(setup, tacticCatalog);
    state.rng = makeRng(seed);
    const pet = state.units.find((u) => u.side === "player")!;
    const enemy = state.units.find((u) => u.side === "enemy")!;
    pet.hit = 1; pet.spd = 999; enemy.spd = 0;
    const mpBefore = enemy.mp;
    const events = stepRound(state, { kind: "attack" });
    // 浩然正气追加的 damage 事件数量 > 普攻 1 次即触发
    const damageCount = events.filter((e) => e.t === "damage" && e.attacker === pet.uid).length;
    if (damageCount > 1) feedbackHit += 1;
    if (enemy.mp !== mpBefore) targetMpChanged = true;
  }
  assert(
    "浩然正气：物攻命中触发法力反噬伤敌（追加伤害），且不扣目标法力",
    feedbackHit > 0 && !targetMpChanged,
    `触发 ${feedbackHit}/12 次，目标法力变化=${targetMpChanged}`,
  );
}

// 内丹存档校验：超槽 / 非法模板 / 重复 / 等级越界均被拒
{
  const mk = (neidans: unknown): ReturnType<typeof createMockSession> => {
    const s = createMockSession();
    const pet = s.units.find((u) => u.kind === "pet")!;
    (pet as { neidans?: unknown }).neidans = neidans;
    return s;
  };
  const ok = mk([{ neidanId: "haoran_zhengqi", level: 1, exp: 0 }]);
  const tooMany = mk(Array.from({ length: 4 }, (_, i) => ({ neidanId: `n${i}`, level: 1, exp: 0 })));
  const badTpl = mk([{ neidanId: "not_exist", level: 1, exp: 0 }]);
  const dup = mk([
    { neidanId: "haoran_zhengqi", level: 1, exp: 0 },
    { neidanId: "haoran_zhengqi", level: 1, exp: 0 },
  ]);
  const badLevel = mk([{ neidanId: "haoran_zhengqi", level: 9999, exp: 0 }]);
  assert(
    "内丹校验：合法通过，超3槽/非法模板/同宠重复/等级越界被拒",
    validateSession(ok).length === 0 && validateSession(tooMany).length > 0
      && validateSession(badTpl).length > 0 && validateSession(dup).length > 0
      && validateSession(badLevel).length > 0,
    `合法=${validateSession(ok).length} 超槽=${validateSession(tooMany).length} 非法模板=${validateSession(badTpl).length} 重复=${validateSession(dup).length} 等级=${validateSession(badLevel).length}`,
  );
}

// 内丹经验成长：applyVictory 后参战宠内丹经验增长并可升级
{
  const s = createMockSession();
  const pet = s.units.find((u) => u.kind === "pet")!;
  pet.idle = false;
  (pet as { neidans?: unknown }).neidans = [{ neidanId: "haoran_zhengqi", level: 1, exp: 0 }];
  const beforeLevel = (pet.neidans ?? [])[0]?.level ?? 0;
  const beforeExp = (pet.neidans ?? [])[0]?.exp ?? 0;
  applyVictory(s, "1-1", "boss", 3);
  const after = (pet.neidans ?? [])[0];
  assert(
    "内丹成长：applyVictory 后参战宠内丹获得经验/升级",
    !!after && (after.exp > beforeExp || after.level > beforeLevel),
    `Lv${beforeLevel}/exp${beforeExp} → Lv${after?.level}/exp${after?.exp}`,
  );
}

// 内丹道具服用/卸下：右键服用消耗背包道具（含等级），卸下返还道具（不降级）
{
  const provider = new SessionProvider();
  provider.start();
  const s = provider.getCurrent()!;
  const service = new SessionService(provider);
  const pet = s.units.find((u) => u.kind === "pet")!;
  pet.neidans = [];
  s.bag.slots = emptyBag();
  const uid = "neidan_haoran_zhengqi_test50";
  s.neidanInstances = [{ instanceUid: uid, templateId: "haoran_zhengqi", level: 50, exp: 7, source: "test" }];
  s.bag.slots[0] = { itemId: "pet_neidan", count: 1, instanceUid: uid };
  const okFeed = service.feedNeidanFromBag(pet.unitId, 0);
  const afterFeed = provider.getCurrent()!;
  const fed = afterFeed.units.find((u) => u.unitId === pet.unitId)?.neidans?.[0];
  const consumed = afterFeed.bag.slots[0] === null;
  const okUnequip = service.unequipNeidan(pet.unitId, "haoran_zhengqi");
  const afterUnequip = provider.getCurrent()!;
  const returnedSlot = afterUnequip.bag.slots.find((sl) => sl?.itemId === "pet_neidan");
  const returnedInst = afterUnequip.neidanInstances.find((e) => e.instanceUid === uid);
  const remaining = afterUnequip.units.find((u) => u.unitId === pet.unitId)?.neidans?.length ?? 0;
  assert(
    "内丹道具：右键服用消耗背包道具实例并继承等级，卸下返还实例不降级",
    okFeed && consumed && fed?.level === 50 && fed?.exp === 7 && fed?.instanceUid === uid
      && okUnequip && remaining === 0
      && returnedSlot?.instanceUid === uid
      && returnedInst?.level === 50 && returnedInst?.exp === 7,
    `服用=${okFeed} 消耗=${consumed} Lv${fed?.level}/exp${fed?.exp} 返还=${okUnequip} 返还Lv${returnedInst?.level}`,
  );
}


// ============ 装备增强属性：归一防翻倍 + 全场景（用户要求） ============
// 场景1：裸旧统一 spellPower 只算一次火系（防 40→80 翻倍）
{
  const single = playerStatsAt("xian", 100, INITIAL_ATTRIBUTES, { spellPower: 40 });
  const doubled = playerStatsAt("xian", 100, INITIAL_ATTRIBUTES,
    { spellPower: 40, spellPowerBySchool: { fire: 40, water: 0, thunder: 0, wind: 0 } });
  assert(
    "强法归一：裸spellPower=40不翻倍，bySchool与裸字段同时存在也不叠加",
    single.spellPowerBySchool.fire === 40 && single.spellPower === 40
      && doubled.spellPowerBySchool.fire === 40,
    `裸=${single.spellPowerBySchool.fire} 混合=${doubled.spellPowerBySchool.fire}`,
  );
}
// 场景2：四系分系强法各自独立、互不串系
{
  const s = playerStatsAt("xian", 100, INITIAL_ATTRIBUTES,
    { spellPowerFire: 10, spellPowerWater: 20, spellPowerThunder: 30, spellPowerWind: 40 });
  assert(
    "四系强法独立结算：火10水20雷30风40不串系",
    s.spellPowerBySchool.fire === 10 && s.spellPowerBySchool.water === 20
      && s.spellPowerBySchool.thunder === 30 && s.spellPowerBySchool.wind === 40,
    JSON.stringify(s.spellPowerBySchool),
  );
}
// 场景3：穿上→脱下→再穿，火系强法 48→0→48，不残留（直接改 equipped 绕开佩戴属性要求）
{
  const fixture = createMockSession();
  const uid = ownedByTemplate(fixture, "zhuxian_14")?.instanceUid;
  fixture.equipment.equipped = { weapon: uid };
  const on = unitMaxStats(fixture, "xuanjiane").spellPowerBySchool.fire;
  fixture.equipment.equipped = {};
  const off = unitMaxStats(fixture, "xuanjiane").spellPowerBySchool.fire;
  fixture.equipment.equipped = { weapon: uid };
  const on2 = unitMaxStats(fixture, "xuanjiane").spellPowerBySchool.fire;
  assert("穿→脱→穿 火系强法 48→0→48 无残留", on === 48 && off === 0 && on2 === 48,
    `${on}→${off}→${on2}`);
}
// 场景4：人物穿装不影响宠物（宠物强法恒 0）
{
  const fixture = createMockSession();
  fixture.equipment.equipped = { weapon: ownedByTemplate(fixture, "zhuxian_14")?.instanceUid };
  const pet = unitMaxStats(fixture, "xuetuan");
  const hero = unitMaxStats(fixture, "xuanjiane");
  assert("人物穿诛仙不污染宠物强法", hero.spellPowerBySchool.fire === 48
    && pet.spellPowerBySchool.fire === 0 && pet.spellPower === 0,
    `人物${hero.spellPowerBySchool.fire} 宠${pet.spellPowerBySchool.fire}`);
}
// 场景5：spellPowerBySchoolOf 对各类 EquipBonus 形态归一一致
{
  const a = spellPowerBySchoolOf({ spellPower: 40 }).fire;
  const b = spellPowerBySchoolOf({ spellPowerFire: 40 }).fire;
  const c = spellPowerBySchoolOf({ spellPowerBySchool: { fire: 40, water: 0, thunder: 0, wind: 0 } }).fire;
  assert("强法三种表示（统一/分系/嵌套）归一同为40", a === 40 && b === 40 && c === 40,
    `${a}/${b}/${c}`);
}

if (failed > 0) {
  // 不引入 @types/node：通过 globalThis 设置退出码，使断言失败时 sim 返回非零
  (globalThis as { process?: { exitCode?: number } }).process!.exitCode = 1;
}
