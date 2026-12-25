/** 职业与单位静态数据 —— 策划案 5.2 */

import { spellPowerBySchoolOf, type EquipBonus } from "./equipment";
import type { SpellPowerBySchool } from "./equip/types";

export type ClassId = "ren" | "mo" | "xian" | "chongwu";
export type HeroRace = "human" | "mo" | "xian";
/** 五行属性 */
export type Element = "metal" | "wood" | "water" | "fire" | "earth";
/** 种族：人 / 魔 / 仙 / 妖 / 兽 */
export type Race = "human" | "mo" | "xian" | "yao" | "beast";

/** 五行相克：金克木、木克土、土克水、水克火、火克金 */
export const ELEMENT_COUNTER: Record<Element, Element> = {
  metal: "wood",
  wood: "earth",
  earth: "water",
  water: "fire",
  fire: "metal",
};
export const ELEMENT_CN: Record<Element, string> = {
  metal: "金", wood: "木", water: "水", fire: "火", earth: "土",
};

export interface ClassDef {
  id: ClassId;
  name: string;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  hpGrowth: number;
  atkGrowth: number;
  defGrowth: number;
  color: number; // 程序化小人主色
  skillId: string;
  /** 布阵默认列：0=前排(左) 1=中排 2=后排(右) */
  preferredCol: 0 | 1 | 2;
  /** 被动属性（0..1 概率）：基础值 + 每级成长 */
  baseCrit: number;
  critGrowth: number;
  baseDodge: number;
  dodgeGrowth: number;
  baseHit: number;
  hitGrowth: number;
  /** 五行与种族 */
  element: Element;
  race: Race;
  /** 法力上限与每级成长 */
  baseMp: number;
  mpGrowth: number;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  ren: {
    id: "ren",
    name: "人族",
    baseHp: 180,
    baseAtk: 40,
    baseDef: 10,
    hpGrowth: 24,
    atkGrowth: 6.5,
    defGrowth: 1.2,
    color: 0xd9c58d,
    skillId: "shixinkuangluan",
    preferredCol: 2,
    baseCrit: 0.1, critGrowth: 0.004,
    baseDodge: 0.05, dodgeGrowth: 0.005,
    baseHit: 0.94, hitGrowth: 0.002,
    element: "metal", race: "human", baseMp: 50, mpGrowth: 4,
  },
  mo: {
    id: "mo",
    name: "魔族",
    baseHp: 220,
    baseAtk: 48,
    baseDef: 12,
    hpGrowth: 28,
    atkGrowth: 7.4,
    defGrowth: 1.4,
    color: 0xb67ad9,
    skillId: "yanluozhuiming",
    preferredCol: 1,
    baseCrit: 0.1, critGrowth: 0.004,
    baseDodge: 0.05, dodgeGrowth: 0.005,
    baseHit: 0.94, hitGrowth: 0.002,
    element: "earth", race: "mo", baseMp: 50, mpGrowth: 4,
  },
  xian: {
    id: "xian",
    name: "仙族",
    baseHp: 200,
    baseAtk: 44,
    baseDef: 12,
    hpGrowth: 26,
    atkGrowth: 6.8,
    defGrowth: 1.3,
    color: 0x7fc8f0,
    skillId: "longjuanyuji",
    preferredCol: 2,
    baseCrit: 0.1, critGrowth: 0.004,
    baseDodge: 0.05, dodgeGrowth: 0.005,
    baseHit: 0.95, hitGrowth: 0.002,
    element: "water", race: "xian", baseMp: 100, mpGrowth: 6,
  },
  // 召唤兽 · 雪团：Q版灵狐，速度快先出手、血薄攻中，水系
  chongwu: {
    id: "chongwu",
    name: "召唤兽",
    baseHp: 140,
    baseAtk: 38,
    baseDef: 8,
    hpGrowth: 18,
    atkGrowth: 5.2,
    defGrowth: 0.9,
    color: 0xa8d8f0,
    skillId: "attack",
    preferredCol: 2,
    baseCrit: 0.08, critGrowth: 0.003,
    baseDodge: 0.08, dodgeGrowth: 0.006,
    baseHit: 0.92, hitGrowth: 0.002,
    element: "water", race: "beast", baseMp: 80, mpGrowth: 5,
  },
};

export interface UnitDef {
  id: string;
  name: string;
  /** player 用 classId 计算成长；enemy 直接给固定属性 */
  side: "player" | "enemy";
  classId?: ClassId;
  /** 敌方固定属性（1 级基准） */
  stats?: { hp: number; atk: number; def: number; spd: number };
  /** 敌方普攻附带技能（可选） */
  attackSkillId?: string;
  /** 敌方绝技（怒气满） */
  ultimateSkillId?: string;
  /** 妖族（旧克制标记，保留兼容） */
  isYaoguai?: boolean;
  heroRace?: HeroRace;
  gender?: "female" | "male";
  /** 五行与种族 */
  element?: Element;
  race?: Race;
  /** 敌方固定法力（1 级基准） */
  mp?: number;
}

export const PLAYER_UNITS: Record<string, UnitDef> = {
  jianxiake: { id: "jianxiake", name: "飞剑侠", side: "player", classId: "ren", heroRace: "human", gender: "male" },
  feijiannv: { id: "feijiannv", name: "飞剑女", side: "player", classId: "ren", heroRace: "human", gender: "female" },
  hutouguai: { id: "hutouguai", name: "虎头怪", side: "player", classId: "mo", heroRace: "mo", gender: "male" },
  humeiren: { id: "humeiren", name: "狐美人", side: "player", classId: "mo", heroRace: "mo", gender: "female" },
  shentianbing: { id: "shentianbing", name: "神天兵", side: "player", classId: "xian", heroRace: "xian", gender: "male" },
  xuanjiane: { id: "xuanjiane", name: "玄剑娥", side: "player", classId: "xian", heroRace: "xian", gender: "female" },
  xuetuan: { id: "xuetuan", name: "雪团", side: "player", classId: "chongwu" },
};

export const HERO_UNITS_BY_RACE: Record<HeroRace, readonly string[]> = {
  human: ["jianxiake", "feijiannv"],
  mo: ["hutouguai", "humeiren"],
  xian: ["shentianbing", "xuanjiane"],
};

export const HERO_RACE_UNITS: Record<HeroRace, string> = {
  human: "jianxiake",
  mo: "hutouguai",
  xian: "xuanjiane",
};

export function heroUnitForRace(race: HeroRace): UnitDef {
  return PLAYER_UNITS[HERO_RACE_UNITS[race]];
}

export function heroUnitsForRace(race: HeroRace): UnitDef[] {
  return HERO_UNITS_BY_RACE[race].map((id) => PLAYER_UNITS[id]);
}

export function heroUnitById(unitId: string): UnitDef | undefined {
  return PLAYER_UNITS[unitId];
}

export function unitDisplayName(unit: { unitId: string; name?: string }): string {
  return unit.name?.trim() || PLAYER_UNITS[unit.unitId]?.name || unit.unitId;
}

export function heroRaceOf(session: { units: Array<{ unitId: string; kind: string }> }): HeroRace {
  const hero = session.units.find((unit) => unit.kind === "hero");
  return PLAYER_UNITS[hero?.unitId ?? "xuanjiane"]?.heroRace ?? "xian";
}

const clamp01 = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 玩家单位属性计算结果（含官方四属性点/五行/抗性） */
export interface PlayerStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  dodge: number;
  hit: number;
  mp: number;
  /** 旧统一强法点数（兼容字段，语义等同火系） */
  spellPower: number;
  /** 分系强法：加强火/水/雷/风的百分比点数 */
  spellPowerBySchool: SpellPowerBySchool;
  /** 分系忽视：仙法火/水/雷/风 + 人法混/冰/睡/毒 */
  spellIgnoreBySchool: SpellPowerBySchool & { chaos: number; ice: number; sleep: number; poison: number };
  /** 四属性点 */
  attributes: AttributePoints;
  /** 五行分布 */
  elements: ElementDistribution;
  /** 抗性（目前仅物理） */
  resistances: Resistances;
}

/**
 * 统一属性计算入口（游戏等级从 0 开始，与官方公式等级一致）：
 * - 召唤兽(chongwu) → 官方召唤兽公式 petStatsAt
 * - 主角(人/仙/…) → 官方人物公式 heroStatsAt
 * - 装备加成在同一入口结算，保证战斗与面板一致（官方无强化等级）
 * def/crit/dodge/hit 官方本次未涉及，沿用既有设计值。
 */
export function playerStatsAt(
  classId: ClassId, level: number, attributes?: AttributePoints,
  equipment?: EquipBonus,
): PlayerStats {
  const c = CLASSES[classId];
  const gameLevel = Math.max(0, Math.floor(level));
  const officialLevel = gameLevel;
  const lv = officialLevel;
  const isPet = classId === "chongwu";
  const attrs = attributes ?? attributesAt(c.race, gameLevel);
  const bonus = equipment ?? {};
  const effectiveAttrs: AttributePoints = { ...attrs };
  for (const key of ATTRIBUTE_KEYS) effectiveAttrs[key] += bonus.attributes?.[key] ?? 0;

  const core = isPet
    ? petStatsAt(PET_INITIAL, officialLevel, effectiveAttrs)
    : heroStatsAt(c.race, officialLevel, effectiveAttrs, bonus);
  const baseHp = core.hp + (isPet ? bonus.hp ?? 0 : 0);
  const baseMp = core.mp + (isPet ? bonus.mp ?? 0 : 0);
  const baseResistances = isPet ? PET_INITIAL.resistances : heroResistancesAt(c.race, officialLevel);
  const resistances = { ...baseResistances };
  for (const key of Object.keys(resistances) as Array<keyof Resistances>) {
    resistances[key] += bonus.resistances?.[key] ?? 0;
  }

  // 强法按归一口径只解析一次，避免各字段分别调用造成重复计算
  const bySchool = spellPowerBySchoolOf(bonus);
  return {
    hp: Math.floor(baseHp * (1 + (bonus.hpPct ?? 0) / 100)),
    atk: core.ap + (isPet ? bonus.atk ?? 0 : 0),
    def: Math.round(c.baseDef + c.defGrowth * lv) + (bonus.def ?? 0),
    spd: core.sp + (isPet ? bonus.spd ?? 0 : 0),
    crit: clamp01(c.baseCrit + c.critGrowth * lv, 0.05, 0.6),
    dodge: clamp01(c.baseDodge + c.dodgeGrowth * lv, 0.02, 0.6),
    hit: clamp01(c.baseHit + c.hitGrowth * lv - (bonus.hitPenalty ?? 0) / 100, 0.5, 0.98),
    mp: Math.floor(baseMp * (1 + (bonus.mpPct ?? 0) / 100)),
    spellPower: bySchool.fire,
    spellPowerBySchool: bySchool,
    spellIgnoreBySchool: {
      fire: bonus.spellIgnoreFire ?? 0, water: bonus.spellIgnoreWater ?? 0,
      thunder: bonus.spellIgnoreThunder ?? 0, wind: bonus.spellIgnoreWind ?? 0,
      chaos: bonus.spellIgnoreChaos ?? 0, ice: bonus.spellIgnoreIce ?? 0,
      sleep: bonus.spellIgnoreSleep ?? 0, poison: bonus.spellIgnorePoison ?? 0,
    },
    attributes: attrs,
    elements: isPet ? { ...PET_INITIAL.elements } : { ...HERO_ELEMENTS },
    resistances,
  };
}

export function expToNext(level: number): number {
  return Math.floor(50 * Math.pow(Math.max(0, level) + 1, 1.3));
}

/* ==================== 大话2 官方属性系统 ====================
 * 数据源：xy2.baike.163.com/ziliao/406.html（人物属性/成长属性表）、
 *        xy2.163.com/guide/ku/2013/5/14/10081_372307.html（种族属性成长）、
 *        xy2.163.com/intro/skills/2005/05/14-43-20050519195037.html（召唤兽公式）。
 * 详见根目录 README.md「属性计算规则」章节。
 */

/** 四大先天属性点：根骨(HP) / 灵性(MP) / 力量(AP) / 敏捷(SP) */
export interface AttributePoints {
  /** 根骨 → HP */
  constitution: number;
  /** 灵性 → MP */
  spirit: number;
  /** 力量 → AP */
  strength: number;
  /** 敏捷 → SP */
  agility: number;
}

export const ATTRIBUTE_KEYS = ["constitution", "spirit", "strength", "agility"] as const;
export type AttributeKey = typeof ATTRIBUTE_KEYS[number];
export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  constitution: "根骨",
  spirit: "灵性",
  strength: "力量",
  agility: "敏捷",
};

/** 0 级初始属性点：不预发属性点，升级后按官方规则自动成长。 */
export const INITIAL_ATTRIBUTES: Readonly<AttributePoints> = {
  constitution: 0, spirit: 0, strength: 0, agility: 0,
};

/** 五行分布（金木水火土各占点数） */
export type ElementDistribution = Record<Element, number>;

/**
 * 召唤兽抗性（百分比）。官方 11 项，全部列出。
 * 字段名为内部标识，官方中文叫法见 RESISTANCE_CN。
 */
export interface Resistances {
  /** 物理吸收（官方叫「物理吸收」） */
  physical: number;
  /** 抗火 */
  fire: number;
  /** 抗风 */
  wind: number;
  /** 抗水 */
  water: number;
  /** 抗雷 */
  thunder: number;
  /** 抗封印 */
  seal: number;
  /** 抗昏睡 */
  sleep: number;
  /** 抗混乱 */
  chaos: number;
  /** 抗中毒 */
  poison: number;
  /** 抗遗忘 */
  forget: number;
  /** 抗鬼火 */
  ghostFire: number;
}

/** 官方抗性中文叫法与内部字段的对应（顺序按官方客户端抗性版面） */
export const RESISTANCE_FIELDS: ReadonlyArray<{ key: keyof Resistances; label: string }> = [
  { key: "fire", label: "抗火" },
  { key: "wind", label: "抗风" },
  { key: "water", label: "抗水" },
  { key: "thunder", label: "抗雷" },
  { key: "seal", label: "抗封印" },
  { key: "sleep", label: "抗昏睡" },
  { key: "chaos", label: "抗混乱" },
  { key: "poison", label: "抗中毒" },
  { key: "ghostFire", label: "抗鬼火" },
  { key: "forget", label: "抗遗忘" },
  { key: "physical", label: "物理吸收" },
];

/**
 * 未转召唤兽抗性上限（官方 2025 规则，见 xy2.163.com/strategy/common/20251009/36395_1263787.html）：
 * 混冰睡忘 65%、物理/仙法/鬼火 45%、毒法 55%。
 */
export const RESISTANCE_CAP_UNREBORN: Readonly<Record<keyof Resistances, number>> = {
  fire: 45, wind: 45, water: 45, thunder: 45,
  seal: 65, sleep: 65, chaos: 65, forget: 65,
  poison: 55,
  ghostFire: 45,
  physical: 45,
};

/** 官方种族初值与四项成长率（0 级基准，来源：网易百科人物属性表）。 */
export interface RaceGrowth {
  initial: { hp: number; mp: number; ap: number; sp: number };
  growth: { hp: number; mp: number; ap: number; sp: number };
}

/** 人、魔、仙采用官网成长表；鬼、龙沿用同一公式数据。 */
export const RACE_GROWTH: Record<string, RaceGrowth> = {
  human: {
    initial: { hp: 360, mp: 300, ap: 70, sp: 8 },
    growth: { hp: 1.20, mp: 1.00, ap: 0.95, sp: 0.80 },
  },
  mo: {
    initial: { hp: 330, mp: 210, ap: 80, sp: 10 },
    growth: { hp: 1.10, mp: 0.60, ap: 1.30, sp: 1.00 },
  },
  yao: {
    initial: { hp: 330, mp: 210, ap: 80, sp: 10 },
    growth: { hp: 1.10, mp: 0.60, ap: 1.30, sp: 1.00 },
  },
  xian: {
    initial: { hp: 300, mp: 390, ap: 70, sp: 10 },
    growth: { hp: 1.00, mp: 1.40, ap: 0.70, sp: 1.00 },
  },
  ghost: {
    initial: { hp: 270, mp: 350, ap: 80, sp: 9 },
    growth: { hp: 0.90, mp: 1.15, ap: 1.10, sp: 0.85 },
  },
  dragon: {
    initial: { hp: 300, mp: 240, ap: 80, sp: 10 },
    growth: { hp: 1.00, mp: 0.80, ap: 1.30, sp: 1.00 },
  },
};

/** 召唤兽初始数据（雪团） */
export interface PetInitial {
  /** 初血 */
  hp: number;
  /** 初法 */
  mp: number;
  /** 初攻 */
  ap: number;
  /** 初敏因数（= 初速 / 成长率），速度计算用 */
  spFactor: number;
  /** 成长率 */
  growth: number;
  /** 五行分布 */
  elements: ElementDistribution;
  /** 抗性 */
  resistances: Resistances;
}

/** 雪团：初血144 / 初法0 / 初攻20 / 初敏因数51 / 成长率1.275；五行金木水火土各20；抗物理30 */
export const PET_INITIAL: PetInitial = {
  hp: 144,
  mp: 0,
  ap: 20,
  spFactor: 51,
  growth: 1.275,
  elements: { metal: 20, wood: 20, water: 20, fire: 20, earth: 20 },
  resistances: {
    physical: 30,
    fire: 0, wind: 0, water: 0, thunder: 0,
    seal: 0, sleep: 0, chaos: 0, poison: 0, forget: 0, ghostFire: 0,
  },
};

/** 主角裸装五行/物理抗性均为 0 */
export const HERO_ELEMENTS: ElementDistribution = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
export const HERO_RESISTANCES: Resistances = {
  physical: 0,
  fire: 0, wind: 0, water: 0, thunder: 0,
  seal: 0, sleep: 0, chaos: 0, poison: 0, forget: 0, ghostFire: 0,
};

/**
 * 官方种族升级抗性（xy2.baike.163.com/ziliao/1734.html），162级后不再增加。
 * 人族：每4级 人法(混/冰封/睡/毒)+1
 * 仙族：每4级 仙法(风/火/雷/水)+1
 * 魔族：每8级 人法+1、物理+1；每12级 仙法+1
 * 鬼族：每6级 人法/鬼火/遗忘+1；每8级 仙法-1
 * 龙族：每6级 物理/混/封/睡/毒/忘 +1
 * 注：命中/躲闪/三尸虫等不在 Resistances 字段内，本项目未纳入。
 */
export function heroResistancesAt(race: string, level: number): Resistances {
  const r: Resistances = { ...HERO_RESISTANCES };
  const lv = Math.min(Math.max(0, level), 162); // 162级后停止增长
  const spell = (v: number): void => { r.wind += v; r.fire += v; r.water += v; r.thunder += v; };
  const human = (v: number): void => { r.chaos += v; r.seal += v; r.sleep += v; r.poison += v; };
  switch (race) {
    case "human":
      human(Math.floor(lv / 4));
      break;
    case "xian":
      spell(Math.floor(lv / 4));
      break;
    case "mo":
    case "yao":
      human(Math.floor(lv / 8));
      r.physical += Math.floor(lv / 8);
      spell(Math.floor(lv / 12));
      break;
    case "ghost":
      human(Math.floor(lv / 6));
      r.ghostFire += Math.floor(lv / 6);
      r.forget += Math.floor(lv / 6);
      spell(-Math.floor(lv / 8)); // 鬼族每8级仙法抗性 -1
      break;
    case "dragon":
      r.physical += Math.floor(lv / 6);
      r.chaos += Math.floor(lv / 6);
      r.seal += Math.floor(lv / 6);
      r.sleep += Math.floor(lv / 6);
      r.poison += Math.floor(lv / 6);
      r.forget += Math.floor(lv / 6);
      break;
    default:
      break;
  }
  return r;
}

/** 每级自动成长：根骨、灵性、力量、敏捷各 +1。 */
export function addLevelAttributes(
  attributes: AttributePoints, levels = 1,
): AttributePoints {
  const n = Math.max(0, Math.floor(levels));
  return {
    constitution: attributes.constitution + n,
    spirit: attributes.spirit + n,
    strength: attributes.strength + n,
    agility: attributes.agility + n,
  };
}

/** 按游戏等级计算自动成长后的四属性点：0 级全 0，之后每项每级 +1。 */
export function attributesAt(_race: string, level: number): AttributePoints {
  const gameLevel = Math.max(0, Math.floor(level));
  return addLevelAttributes(INITIAL_ATTRIBUTES, gameLevel);
}

/**
 * 主角官方属性公式（level 为官方 0 级起的等级）：
 *   E = int((100 - level) / 5)
 *   HP = int((int((level + E) × 根骨 × G_hp + 初血) + 装备气血) × 修正)
 *   MP = int((int((level + E) × 灵性 × G_mp + 初法) + 装备法力) × 修正)
 *   AP = int((level + E) × 力量 × G_ap / 5 + 初攻 + 装备攻击)
 *   SP = int((int((10 + 敏捷) × G_sp) + 装备速度) × 修正)
 * 本项目暂无修正类装备/技能，修正取 1。
 */
export function heroStatsAt(
  race: string, level: number, attributes?: AttributePoints, equipment?: EquipBonus,
): {
  hp: number; mp: number; ap: number; sp: number;
  attributes: AttributePoints;
} {
  const g = RACE_GROWTH[race] ?? RACE_GROWTH.human;
  const a = attributes ?? attributesAt(race, level);
  const lv = Math.max(0, Math.floor(level));
  const e = Math.floor((100 - lv) / 5);
  const growthLevel = lv + e;
  const bonus = equipment ?? {};
  const hpRate = Math.round(g.growth.hp * 100);
  const mpRate = Math.round(g.growth.mp * 100);
  const apRate = Math.round(g.growth.ap * 100);
  const spRate = Math.round(g.growth.sp * 100);
  return {
    hp: Math.floor(Math.floor((growthLevel * a.constitution * hpRate + g.initial.hp * 100) / 100) + (bonus.hp ?? 0)),
    mp: Math.floor(Math.floor((growthLevel * a.spirit * mpRate + g.initial.mp * 100) / 100) + (bonus.mp ?? 0)),
    ap: Math.floor((growthLevel * a.strength * apRate) / 500 + g.initial.ap + (bonus.atk ?? 0)),
    sp: Math.floor(Math.floor(((10 + a.agility) * spRate) / 100) + (bonus.spd ?? 0)),
    attributes: a,
  };
}

/**
 * 经典版叶子猪历史计算器的仙法原始伤害系数（一至五阶）。
 * 官网确认基础伤害受人物等级、法术阶数、熟练度影响，但未公开完整算法；
 * 此处保留可复算的历史参考公式，不声称是官网现行公式。
 */
export const CLASSIC_XIAN_SPELL_COEFFICIENTS = [
  [35.9842, 1.0387],
  [49.994, 1.44271],
  [47.4885, 1.37058],
  [64.98918, 2.03432],
  [59.99673, 1.73062],
] as const;

export function classicReferenceSpellBaseDamage(
  level: number,
  tier: 1 | 2 | 3 | 4 | 5,
  mastery: number,
): number {
  const [base, growth] = CLASSIC_XIAN_SPELL_COEFFICIENTS[tier - 1];
  const gameLevel = Math.max(0, Math.floor(level));
  const spellMastery = Math.max(1, mastery);
  return Math.floor(gameLevel * (base + growth * Math.pow(spellMastery, 0.4)));
}

/**
 * 召唤兽属性（官方公式）：
 *   HP = (初血×0.7 + 根骨点) × 成长率 × 等级 + 初血
 *   MP = (初法×0.7 + 灵性点) × 成长率 × 等级 + 初法
 *   AP = (初攻×0.7 + 力量点) × 成长率 × 等级 / 5 + 初攻
 *   SP = (初敏因数 + 敏捷点) × 成长率
 */
export function petStatsAt(
  initial: PetInitial, level: number, attributes: AttributePoints,
): { hp: number; mp: number; ap: number; sp: number } {
  const { hp: h0, mp: m0, ap: a0, spFactor, growth: gr } = initial;
  return {
    hp: Math.round((h0 * 0.7 + attributes.constitution) * gr * level + h0),
    mp: Math.round((m0 * 0.7 + attributes.spirit) * gr * level + m0),
    ap: Math.round((a0 * 0.7 + attributes.strength) * gr * level / 5 + a0),
    sp: Math.round((spFactor + attributes.agility) * gr),
  };
}
