/** 技能 = 效果列表（策划案 6.3，数据驱动） */
import { PLAYER_UNITS, type ClassId, type Element } from "./units";

export type HeroRace = "human" | "mo" | "xian";
export type SpellCategory = "fire" | "wind" | "thunder" | "water" | "chaos" | "sleep" | "seal" | "poison" | "haste" | "empower" | "weaken" | "drain";
export type ControlKind = "chaos" | "sleep" | "seal";
export type EffectType = "damage" | "buff" | "debuff";
export type SpellTier = 1 | 2 | 3 | 4 | 5;
export type SpellMastery = Record<string, number>;
export type EffectTarget =
  | "randomEnemy"
  | "allEnemies"
  | "frontRow"
  | "sameColumn"
  | "worstRow"
  | "worstColumn"
  | "allAllies"
  | "self";

export interface SkillEffect {
  type: EffectType;
  target: EffectTarget;
  /** damage: 倍率；debuff: 数值百分点（def 降低） */
  value: number;
  duration?: number;
  stat?: "atk" | "def" | "spd";
}

export interface SkillDef {
  id: string;
  name: string;
  effects: SkillEffect[];
  animKey: "melee" | "slash" | "arrow" | "wave";
  /** 绝技标记（保留兼容，已取消怒气，不再自动触发） */
  ultimate?: boolean;
  /** 五行属性：法术伤害按此属性计算克制；普攻取施法者自身属性 */
  element?: Element;
  /** 风法、毒法不套用金木水火土五行修正。 */
  usesFiveElements?: boolean;
  /** 伤害类型：缺省为直接物理伤害；法术不受防御与保护分摊 */
  damageType?: "physical" | "magic";
  /** 非玄剑娥技能的固定耗蓝；玄剑娥仙法按阶数与熟练度计算 */
  mpCost?: number;
  /** 非玄剑娥群体法术指定主目标时的目标上限 */
  maxTargets?: number;
  /** 玄剑娥仙法阶数 */
  spellTier?: SpellTier;
  classId?: ClassId;
  category?: SpellCategory;
  categoryLabel?: string;
  control?: ControlKind;
  controlMaxTurns?: number;
  targetRule?: "enemies" | "allAllies";
  /** 官方确认按当前气血/法力百分比削减；比例为待核实的本地暂行参数。 */
  drainRates?: { hp: number; mp: number };
  /** 官方描述中尚未确认的控制机制，不擅自转成硬控 */
  controlNote?: string;
  /** 需在技能详情明确披露的版本/公式待核实项 */
  verificationNote?: string;
  /** 技能定位说明 */
  role?: string;
}

export const SKILLS: Record<string, SkillDef> = {
  attack: {
    id: "attack",
    name: "普攻",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.0 }],
    animKey: "melee",
  },
  guanyunjian: {
    id: "guanyunjian",
    name: "贯云箭",
    effects: [{ type: "damage", target: "sameColumn", value: 1.9 }],
    animKey: "arrow",
    ultimate: true,
  },
  yaozhua: {
    id: "yaozhua",
    name: "妖爪撕裂",
    effects: [
      { type: "damage", target: "randomEnemy", value: 1.0 },
      { type: "debuff", target: "randomEnemy", value: 15, duration: 2, stat: "def" },
    ],
    animKey: "melee",
  },
  bolan: {
    id: "bolan",
    name: "横贯扫击",
    effects: [{ type: "damage", target: "worstRow", value: 1.1 }],
    animKey: "slash",
  },
  lieci: {
    id: "lieci",
    name: "列刺突袭",
    effects: [{ type: "damage", target: "worstColumn", value: 1.15 }],
    animKey: "arrow",
  },
  shikuilei: {
    id: "shikuilei",
    name: "岩崩拳",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.2 }],
    animKey: "melee",
  },
  shilingbo: {
    id: "shilingbo",
    name: "噬灵波",
    effects: [{ type: "damage", target: "allEnemies", value: 1.4 }],
    animKey: "wave",
    damageType: "magic",
    ultimate: true,
  },
  yaojiang: {
    id: "yaojiang",
    name: "妖将斩",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.35 }],
    animKey: "slash",
  },
  shixinkuangluan: {
    id: "shixinkuangluan", name: "失心狂乱", classId: "ren",
    category: "chaos", categoryLabel: "混乱", control: "chaos", controlMaxTurns: 5,
    targetRule: "enemies", mpCost: 24,
    role: "人族控制 · 使目标失去指令，按官方规则自动行动",
    verificationNote: "命中/抗性公式、耗蓝与持续回合公式待核实；当前按免费版展示的5回合上限执行。官网说明混乱后随机攻击战场中的任何人；目标数与熟练度阈值映射待核实",
    effects: [{ type: "debuff", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", element: "metal",
  },
  bairimian: {
    id: "bairimian", name: "百日眠", classId: "ren",
    category: "sleep", categoryLabel: "昏睡", control: "sleep", controlMaxTurns: 8,
    targetRule: "enemies", mpCost: 20,
    role: "人族控制 · 睡眠目标不能攻击，受到非防御攻击会醒来",
    verificationNote: "命中/抗性公式、耗蓝、持续回合与目标数熟练度阈值映射待核实；当前按免费版展示的8回合上限执行，睡眠仅保留补血道具",
    effects: [{ type: "debuff", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", element: "wood",
  },
  simianchuge: {
    id: "simianchuge", name: "四面楚歌", classId: "ren",
    category: "seal", categoryLabel: "封印", control: "seal", controlMaxTurns: 8,
    targetRule: "enemies", mpCost: 28,
    role: "人族控制 · 封印目标不能行动且免疫伤害",
    verificationNote: "命中/抗性公式、耗蓝、持续回合与目标数熟练度阈值映射待核实；当前按免费版展示的8回合上限执行。封印目标不能行动且免疫伤害，攻击显示封印MISS",
    effects: [{ type: "debuff", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", element: "earth",
  },
  wandugongxin: {
    id: "wandugongxin", name: "万毒攻心", classId: "ren",
    category: "poison", categoryLabel: "毒", targetRule: "enemies", mpCost: 26,
    role: "人族女专属 · 使多个目标中毒并造成持续伤害",
    verificationNote: "免费版官网确认女族专属毒法与最多8回合持续伤害；毒伤公式、耗蓝与目标数阈值待核实，当前暂以等量单次法术伤害表现，不套用五行修正",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  qiankunjiesu: {
    id: "qiankunjiesu", name: "乾坤借速", classId: "mo",
    category: "haste", categoryLabel: "急速", targetRule: "allAllies", mpCost: 22,
    role: "魔族男专属 · 提升己方速度",
    verificationNote: "加速幅度、命中公式、耗蓝与目标数熟练度阈值映射待核实；最高8回合为免费版官方展示值",
    effects: [{ type: "buff", target: "allAllies", value: 20, duration: 8, stat: "spd" }],
    animKey: "wave", damageType: "magic", element: "earth",
  },
  hanqingmomo: {
    id: "hanqingmomo", name: "含情脉脉", classId: "mo",
    category: "weaken", categoryLabel: "盘丝", targetRule: "allAllies", mpCost: 24,
    role: "魔族女专属 · 提升本方物理吸收与法术抗性",
    verificationNote: "免费版官网确认女魔专属盘丝、最高8回合与7目标；抗性/吸收幅度和耗蓝待核实，当前暂以防御增益表现，不伪称官网数值",
    effects: [{ type: "buff", target: "allAllies", value: 18, duration: 8, stat: "def" }],
    animKey: "wave", damageType: "magic", element: "water",
  },
  moshenfushen: {
    id: "moshenfushen", name: "魔神附身", classId: "mo",
    category: "empower", categoryLabel: "强力", targetRule: "allAllies", mpCost: 26,
    role: "魔族辅助 · 提升己方物理攻击和命中",
    verificationNote: "加攻幅度、耗蓝与目标数熟练度阈值映射待核实；最高8回合为免费版官方展示值，命中增益暂以独立标记表现",
    effects: [{ type: "buff", target: "allAllies", value: 18, duration: 8, stat: "atk" }],
    animKey: "wave", damageType: "magic", element: "fire",
  },
  yanluozhuiming: {
    id: "yanluozhuiming", name: "阎罗追命", classId: "mo",
    category: "drain", categoryLabel: "震慑", targetRule: "enemies", mpCost: 30,
    role: "魔族攻击 · 按目标当前气血和法力百分比削减",
    verificationNote: "HP/MP比例、命中公式、耗蓝、取整规则与目标数熟练度阈值映射待核实；当前比例为本地暂行参数，非官网数值",
    drainRates: { hp: 0.1, mp: 0.1 },
    effects: [{ type: "damage", target: "allEnemies", value: 0 }],
    animKey: "wave", damageType: "magic", element: "earth",
  },
  feishazoushi: {
    id: "feishazoushi", name: "飞砂走石", spellTier: 1,
    role: "风系一阶 · 狂风卷着沙石袭击敌人，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  chengfengpolang: {
    id: "chengfengpolang", name: "乘风破浪", spellTier: 2,
    role: "风系二阶 · 斗志激起巨浪般气流，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  taiyishengfeng: {
    id: "taiyishengfeng", name: "太乙生风", spellTier: 3,
    role: "风系三阶 · 自然风力夹带有毒物质，熟练度决定目标数",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  fengleiyongdong: {
    id: "fengleiyongdong", name: "风雷涌动", spellTier: 4,
    role: "风系四阶 · 体内能量化作强烈毒风，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  xiuliqiankun: {
    id: "xiuliqiankun", name: "袖里乾坤", spellTier: 5,
    role: "风系五阶 · 镇元大仙绝技，风云变色，熟练度决定目标数",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", damageType: "magic", usesFiveElements: false,
  },
  diyuliehuo: {
    id: "diyuliehuo", name: "地狱烈火", spellTier: 1,
    role: "火系一阶 · 裂地喷火，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "fire", damageType: "magic",
  },
  tianleinuhuo: {
    id: "tianleinuhuo", name: "天雷怒火", spellTier: 2,
    role: "火系二阶 · 天降大火，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "fire", damageType: "magic",
  },
  sanweizhenhuo: {
    id: "sanweizhenhuo", name: "三味真火", spellTier: 3,
    role: "火系三阶 · 丹田元气化三味火，熟练度决定目标数",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "fire", damageType: "magic",
  },
  liehuojiaoyang: {
    id: "liehuojiaoyang", name: "烈火骄阳", spellTier: 4,
    role: "火系四阶 · 吸收太阳热力，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "fire", damageType: "magic",
  },
  jiuyinchunhuo: {
    id: "jiuyinchunhuo", name: "九阴纯火", spellTier: 5,
    role: "火系五阶 · 至柔至阴的阴火，熟练度决定目标数",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "fire", damageType: "magic",
  },
  leitingpili: {
    id: "leitingpili", name: "雷霆霹雳", spellTier: 1,
    role: "雷系一阶 · 召唤雷部神将，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "metal", damageType: "magic",
  },
  rizhaoguanghua: {
    id: "rizhaoguanghua", name: "日照光华", spellTier: 2,
    role: "雷系二阶 · 太阳神宝车强光雷声，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "metal", damageType: "magic",
  },
  leishennuji: {
    id: "leishennuji", name: "雷神怒击", spellTier: 3,
    role: "雷系三阶 · 天神引雷，熟练度决定目标数",
    controlNote: "官网描述含“恐惧”，概率与持续回合待核实，当前不施加控制",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "metal", damageType: "magic",
  },
  dianshanleiming: {
    id: "dianshanleiming", name: "电闪雷鸣", spellTier: 4,
    role: "雷系四阶 · 雷电神仙扰乱敌人，单体仙法",
    controlNote: "官网描述含“扰乱”，具体控制概率与回合待核实，当前不施加控制",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "metal", damageType: "magic",
  },
  tianzhudimie: {
    id: "tianzhudimie", name: "天诛地灭", spellTier: 5,
    role: "雷系五阶 · 天界雷力，熟练度决定目标数",
    controlNote: "“失去理智控制”的概率与回合待核实；五雷轰顶属天演策，不混入基础法术",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "metal", damageType: "magic",
  },
  longjuanyuji: {
    id: "longjuanyuji", name: "龙卷雨击", spellTier: 1,
    role: "水系一阶 · 卷海水化作大雨，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "water", damageType: "magic",
  },
  longtengshuijian: {
    id: "longtengshuijian", name: "龙腾水溅", spellTier: 2,
    role: "水系二阶 · 巨龙卷浪，单体仙法",
    controlNote: "官网描述含“冻僵”，概率与持续回合待核实，当前不施加控制",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "water", damageType: "magic",
  },
  longxiaojiusian: {
    id: "longxiaojiusian", name: "龙啸九天", spellTier: 3,
    role: "水系三阶 · 九天飞龙般巨浪，熟练度决定目标数",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "water", damageType: "magic",
  },
  jiaolongchuhai: {
    id: "jiaolongchuhai", name: "蛟龙出海", spellTier: 4,
    role: "水系四阶 · 蛟龙飞升时的大雨能量，单体仙法",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "water", damageType: "magic",
  },
  jiulongbingfeng: {
    id: "jiulongbingfeng", name: "九龙冰封", spellTier: 5,
    role: "水系五阶 · 水流化冰，熟练度决定目标数",
    controlNote: "官网描述含“冰封”，概率与持续回合待核实，当前不施加控制",
    effects: [{ type: "damage", target: "allEnemies", value: 1 }],
    animKey: "wave", element: "water", damageType: "magic",
  },
  pet_water_1: {
    id: "pet_water_1",
    name: "水法一阶",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.35 }],
    animKey: "wave",
    element: "water",
    damageType: "magic",
    mpCost: 12,
  },
  pet_water_2: {
    id: "pet_water_2",
    name: "水法二阶",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.65 }],
    animKey: "wave",
    element: "water",
    damageType: "magic",
    mpCost: 18,
  },
  pet_water_3: {
    id: "pet_water_3",
    name: "水法三阶",
    effects: [{ type: "damage", target: "randomEnemy", value: 1.95 }],
    animKey: "wave",
    element: "water",
    damageType: "magic",
    mpCost: 26,
  },
  pet_water_4: {
    id: "pet_water_4",
    name: "水法四阶",
    effects: [{ type: "damage", target: "randomEnemy", value: 2.25 }],
    animKey: "wave",
    element: "water",
    damageType: "magic",
    mpCost: 36,
  },
};

export const MALE_WIND_SPELL_IDS = [
  "feishazoushi", "chengfengpolang", "taiyishengfeng", "fengleiyongdong", "xiuliqiankun",
] as const;

export const MALE_XIAN_SPELL_IDS = [
  ...MALE_WIND_SPELL_IDS,
  "leitingpili", "rizhaoguanghua", "leishennuji", "dianshanleiming", "tianzhudimie",
  "longjuanyuji", "longtengshuijian", "longxiaojiusian", "jiaolongchuhai", "jiulongbingfeng",
] as const;

export const XUANJIANE_SPELL_IDS = [
  "diyuliehuo", "tianleinuhuo", "sanweizhenhuo", "liehuojiaoyang", "jiuyinchunhuo",
  "leitingpili", "rizhaoguanghua", "leishennuji", "dianshanleiming", "tianzhudimie",
  "longjuanyuji", "longtengshuijian", "longxiaojiusian", "jiaolongchuhai", "jiulongbingfeng",
] as const;

export const HUMAN_MALE_SPELL_IDS = ["shixinkuangluan", "bairimian", "simianchuge"] as const;
export const HUMAN_FEMALE_SPELL_IDS = ["wandugongxin", "bairimian", "simianchuge"] as const;
export const MO_MALE_SPELL_IDS = ["qiankunjiesu", "moshenfushen", "yanluozhuiming"] as const;
export const MO_FEMALE_SPELL_IDS = ["hanqingmomo", "moshenfushen", "yanluozhuiming"] as const;
export const HUMAN_SPELL_IDS = HUMAN_MALE_SPELL_IDS;
export const MO_SPELL_IDS = MO_MALE_SPELL_IDS;

const XIAN_CATEGORY: Record<SpellCategory, string> = {
  fire: "火", wind: "风", thunder: "雷", water: "水", chaos: "混乱", sleep: "昏睡", seal: "封印",
  poison: "毒", haste: "急速", empower: "强力", weaken: "盘丝", drain: "震慑",
};

for (const id of [...MALE_XIAN_SPELL_IDS, ...XUANJIANE_SPELL_IDS]) {
  const spell = SKILLS[id];
  spell.classId = "xian";
  spell.category = (MALE_WIND_SPELL_IDS as readonly string[]).includes(id)
    ? "wind"
    : spell.element === "fire" ? "fire" : spell.element === "metal" ? "thunder" : "water";
  spell.categoryLabel = XIAN_CATEGORY[spell.category];
}

export function spellsForUnit(unitId: string): SkillDef[] {
  const unit = PLAYER_UNITS[unitId];
  if (!unit?.classId || unit.classId === "chongwu") return [];
  if (unit.classId === "ren") {
    return (unit.gender === "female" ? HUMAN_FEMALE_SPELL_IDS : HUMAN_MALE_SPELL_IDS).map((id) => SKILLS[id]);
  }
  if (unit.classId === "mo") {
    return (unit.gender === "female" ? MO_FEMALE_SPELL_IDS : MO_MALE_SPELL_IDS).map((id) => SKILLS[id]);
  }
  return (unit.gender === "female" ? XUANJIANE_SPELL_IDS : MALE_XIAN_SPELL_IDS).map((id) => SKILLS[id]);
}

export function spellsForClass(classId: ClassId): SkillDef[] {
  if (classId === "ren") return HUMAN_MALE_SPELL_IDS.map((id) => SKILLS[id]);
  if (classId === "mo") return MO_MALE_SPELL_IDS.map((id) => SKILLS[id]);
  if (classId === "xian") return xuanjianeSpells();
  return [];
}

export function learnedSpellsForUnit(unitId: string): SkillDef[] {
  return spellsForUnit(unitId);
}

export function learnedSpellsForClass(classId: ClassId): SkillDef[] {
  return spellsForClass(classId);
}

export function isSpellForUnit(id: string, unitId: string): boolean {
  return spellsForUnit(unitId).some((spell) => spell.id === id);
}

export function isSpellForClass(id: string, classId: ClassId): boolean {
  return spellsForClass(classId).some((spell) => spell.id === id);
}

export function spellCategorySummary(unitId: string): string {
  return [...new Set(spellsForUnit(unitId).map((spell) => spell.categoryLabel ?? "法术"))].join("·");
}

export function xuanjianeSpells(): SkillDef[] {
  return XUANJIANE_SPELL_IDS.map((id) => SKILLS[id]);
}

export function isXuanjianeSpell(id: string): boolean {
  return (XUANJIANE_SPELL_IDS as readonly string[]).includes(id);
}

export function xuanjianeMasteryCap(level: number): number {
  if (level < 102) return 10000;
  if (level < 122) return 15000;
  if (level < 142) return 20000;
  return 25000;
}

export function masteryCapForClass(classId: ClassId, level: number): number {
  return classId === "chongwu" ? 0 : xuanjianeMasteryCap(level);
}

export function initialXuanjianeMastery(level = 0): SpellMastery {
  const mastery = xuanjianeMasteryCap(level);
  return Object.fromEntries(xuanjianeSpells().map((spell) => [spell.id, mastery]));
}

export function initialSpellMasteryForUnit(unitId: string, level = 0): SpellMastery {
  const classId = PLAYER_UNITS[unitId]?.classId;
  const mastery = classId === "xian" ? masteryCapForClass(classId, level) : 1;
  return Object.fromEntries(spellsForUnit(unitId).map((spell) => [spell.id, mastery]));
}

export function initialSpellMastery(classId: ClassId, level = 0): SpellMastery {
  const mastery = classId === "xian" ? masteryCapForClass(classId, level) : 1;
  return Object.fromEntries(spellsForClass(classId).map((spell) => [spell.id, mastery]));
}

export function learnedXuanjianeSpells(): SkillDef[] {
  return xuanjianeSpells();
}

export function spellTargetCount(spell: SkillDef, masteryValue: number): number {
  const mastery = Math.max(1, masteryValue);
  if (spell.classId === "ren") {
    if (spell.category === "chaos") {
      if (mastery >= 7047) return 5;
      if (mastery >= 973) return 4;
      return 3;
    }
    if (mastery >= 11864) return 7;
    if (mastery >= 5215) return 6;
    if (mastery >= 1638) return 5;
    if (mastery >= 226) return 4;
    return 3;
  }
  if (spell.classId === "mo") {
    const thresholds = spell.category === "haste" || spell.category === "empower" || spell.category === "weaken"
      ? [117, 1174, 4533, 11826]
      : [226, 1638, 5215, 11864];
    for (let index = thresholds.length - 1; index >= 0; index -= 1) {
      if (mastery >= thresholds[index]) return index + 4;
    }
    return 3;
  }
  if (spell.spellTier === 1 || spell.spellTier === 2 || spell.spellTier === 4) return 1;
  if (spell.spellTier === 3) {
    if (mastery >= 16610) return 5;
    if (mastery >= 5215) return 4;
    if (mastery >= 720) return 3;
    return 2;
  }
  if (spell.spellTier === 5) {
    if (mastery >= 5621) return 5;
    if (mastery >= 558) return 4;
    return 3;
  }
  return 1;
}

const CLASSIC_XIAN_INITIAL_MP = [0, 200, 600, 1800, 2700, 7200] as const;

/** 经典版叶子猪历史计算器公式；不是官网现行公式，版本差异见研究文档。 */
export function spellMpCost(spell: SkillDef, masteryValue: number): number {
  if (!spell.spellTier) return spell.mpCost ?? 0;
  const mastery = Math.max(1, masteryValue);
  return Math.floor(CLASSIC_XIAN_INITIAL_MP[spell.spellTier] * (1 + 0.05 * Math.pow(mastery, 0.3))) + 1;
}

const PET_SPELL_LEVELS = [10, 30, 50, 70] as const;

/** 官方召唤兽通用规则：10/30/50/70 级自动掌握一至四阶法术。 */
export function petSpellsForLevel(level: number): SkillDef[] {
  const count = PET_SPELL_LEVELS.filter((required) => level >= required).length;
  return SKILLS_LIST.slice(0, count);
}

export function petSpellForLevel(level: number): SkillDef | undefined {
  return petSpellsForLevel(level).at(-1);
}

const SKILLS_LIST: SkillDef[] = [
  SKILLS.pet_water_1,
  SKILLS.pet_water_2,
  SKILLS.pet_water_3,
  SKILLS.pet_water_4,
];
