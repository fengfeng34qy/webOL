/** 章节 / 关卡 / 对话数据 —— 策划案第七章 */
import { HERO_RESISTANCES, type Element, type Resistances } from "./units";

export interface DialogueLine {
  speaker: string;
  text: string;
  portrait?: string;
}

export function adaptHeroDialogue(
  lines: DialogueLine[] | undefined,
  hero: { id: string; name: string },
): DialogueLine[] | undefined {
  if (!lines) return undefined;
  return lines.map((line) => {
    if (line.speaker !== "玄剑娥" && !line.text.includes("玄剑娥")) return line;
    return {
      ...line,
      text: line.text.replaceAll("玄剑娥", hero.name),
      ...(line.speaker === "玄剑娥" ? { speaker: hero.name, portrait: hero.id } : {}),
    };
  });
}

export interface EnemySpawn {
  unitId: string;
  /** 布阵格 row 0..2, col 0..2（col: 0=前/左, 1=中, 2=后/右） */
  row: number;
  col: number;
}

export interface LevelDef {
  id: string; // "1-1"
  chapter: number;
  name: string;
  type: "normal" | "elite" | "boss";
  gold: number;
  /** 敌方 HP 缩放（数值校准层，见 scripts/calibrate.ts） */
  hpScale?: number;
  /** 敌方攻击缩放 */
  atkScale?: number;
  enemies: EnemySpawn[];
  preDialogue?: DialogueLine[];
  postDialogue?: DialogueLine[];
  /** 教学提示（显示在布阵界面） */
  hint?: string;
  /** 本关蓝药数量（默认 3，进入关卡时补满） */
  potions?: number;
}

export interface ChapterDef {
  id: number;
  title: string;
  subtitle: string;
  bgTint: number; // 场景主色调
  levels: LevelDef[];
}

/** 敌方模板（引擎 EnemyCatalog 数据源） */
export interface EnemyTemplateDef {
  unitId: string;
  name: string;
  side: "enemy";
  stats: { hp: number; atk: number; def: number; spd: number };
  attackSkillId?: string;
  ultimateSkillId?: string;
  isYaoguai?: boolean;
  /** 立绘体型倍率：普通 1、妖将 1.15、妖王 1.3，制造压迫感 */
  scale?: number;
  /** 被动属性（0..1 概率，按种类固定，不随等级成长） */
  crit?: number;
  dodge?: number;
  hit?: number;
  /** 五行属性（固定） */
  element?: Element;
  /** 敌方固定法力 */
  mp?: number;
  /** 官方 11 项抗性，数值单位为百分比点数 */
  resistances: Resistances;
}

function enemyResistances(values: Partial<Resistances>): Resistances {
  return { ...HERO_RESISTANCES, ...values };
}

/** 敌方怪属性 */
export const ENEMY_DEFS: Record<string, EnemyTemplateDef> = {
  yaojun: {
    unitId: "yaojun",
    name: "妖兵",
    side: "enemy" as const,
    stats: { hp: 113, atk: 32, def: 10, spd: 85 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.05, dodge: 0.03, hit: 0.88, element: "wood",
    resistances: enemyResistances({ physical: 5, fire: 5, wind: 5, water: 5, thunder: 5, seal: 5 }),
  },
  langyao: {
    unitId: "langyao",
    name: "狼妖",
    side: "enemy" as const,
    stats: { hp: 170, atk: 40, def: 12, spd: 105 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.1, dodge: 0.08, hit: 0.92, element: "wood",
    resistances: enemyResistances({ physical: 8, water: 5, poison: 5 }),
  },
  shituo: {
    unitId: "shituo",
    name: "石傀",
    side: "enemy" as const,
    stats: { hp: 320, atk: 42, def: 26, spd: 60 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.05, dodge: 0.02, hit: 0.85, element: "earth",
    resistances: enemyResistances({ physical: 25, fire: 5, wind: 5, water: 5, thunder: 5, seal: 5 }),
  },
  hengpai: {
    unitId: "hengpai",
    name: "横贯妖",
    side: "enemy" as const,
    stats: { hp: 210, atk: 46, def: 14, spd: 95 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.08, dodge: 0.05, hit: 0.9, element: "metal",
    resistances: enemyResistances({ physical: 10, thunder: 5, chaos: 5 }),
  },
  lieguan: {
    unitId: "lieguan",
    name: "列刺妖",
    side: "enemy" as const,
    stats: { hp: 185, atk: 48, def: 12, spd: 100 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.08, dodge: 0.05, hit: 0.9, element: "metal",
    resistances: enemyResistances({ physical: 12, wind: 5, sleep: 5 }),
  },
  diasha: {
    unitId: "diasha",
    name: "暗杀妖",
    side: "enemy" as const,
    stats: { hp: 160, atk: 50, def: 10, spd: 120 },
    attackSkillId: "attack",
    isYaoguai: true,
    crit: 0.15, dodge: 0.1, hit: 0.93, element: "wood",
    resistances: enemyResistances({ physical: 8, water: 5, forget: 5 }),
  },
  yaojiang: {
    unitId: "yaojiang",
    name: "妖将·赤炎",
    side: "enemy",
    stats: { hp: 556, atk: 48, def: 20, spd: 100 },
    attackSkillId: "attack",
    isYaoguai: true,
    scale: 1.15,
    crit: 0.1, dodge: 0.06, hit: 0.92, element: "fire",
    resistances: enemyResistances({
      physical: 15, fire: 25, wind: 5, water: 5, thunder: 5, chaos: 10, seal: 10,
    }),
  },
  yaojiang2: {
    unitId: "yaojiang2",
    name: "妖将·铁壁",
    side: "enemy",
    stats: { hp: 520, atk: 38, def: 26, spd: 80 },
    attackSkillId: "attack",
    isYaoguai: true,
    scale: 1.15,
    crit: 0.06, dodge: 0.03, hit: 0.88, element: "earth",
    resistances: enemyResistances({
      physical: 30, fire: 10, wind: 10, water: 10, thunder: 10, seal: 15, sleep: 15,
    }),
  },
  shiwang: {
    unitId: "shiwang",
    name: "噬灵妖王",
    side: "enemy",
    stats: { hp: 850, atk: 40, def: 20, spd: 115 },
    attackSkillId: "attack",
    isYaoguai: true,
    scale: 1.3,
    crit: 0.12, dodge: 0.07, hit: 0.93, element: "fire",
    resistances: enemyResistances({
      physical: 25, fire: 35, wind: 10, water: 10, thunder: 10,
      seal: 20, sleep: 20, chaos: 20, poison: 15, forget: 15, ghostFire: 10,
    }),
  },
};

const e = (unitId: string, row: number, col: number): EnemySpawn => ({
  unitId,
  row,
  col,
});

/** 关卡 */
export const CHAPTERS: ChapterDef[] = [
  {
    id: 1,
    title: "第一章 · 青云初试",
    subtitle: "山门试炼",
    bgTint: 0x1a2a3a,
    levels: [
      {
        id: "1-1",
        chapter: 1,
        name: "山门晨雾",
        type: "normal",
        gold: 120,
        hpScale: 1.1,
        atkScale: 0.5,
        enemies: [
          e("yaojun", 1, 3), e("yaojun", 0, 2), 
          e("langyao", 2, 1),e("diasha", 1, 0)
        ],
        hint: "0级仙法基础伤害为0：开局优先普攻，法术必中但耗蓝；升级后再用仙法输出。",
        preDialogue: [
          { speaker: "无妄子", text: "玄剑娥，今日山门外有妖兵游荡，你且去清剿。" },
          { speaker: "玄剑娥", text: "弟子明白。既然术已凝成，就没有收回的道理。" },
          { speaker: "玄剑娥", text: "一个人也没关系……先稳住脚步，再寻敌破绽。" },
        ],
        postDialogue: [
          { speaker: "无妄子", text: "不错。记住：妖物凶险，先布阵，再出剑。" },
          { speaker: "旁白", text: "（试炼关 · 打磨战斗手感）" },
        ],
      },
      {
        id: "1-2",
        chapter: 1,
        name: "竹径听涛",
        type: "normal",
        gold: 160,
        hpScale: 1.2,
        atkScale: 0.6,
        enemies: [e("langyao", 1, 1), e("yaojun", 0, 2), e("diasha", 2, 0)],
        hint: "暗杀妖身法极快，脆皮站后排更安全；留意五行相克与法术耗蓝。",
        preDialogue: [
          { speaker: "旁白", text: "竹林深处水声潺潺，却藏着更凶险的妖气。" },
          { speaker: "玄剑娥", text: "这回的妖物脚步轻得很……得小心偷袭。" },
          { speaker: "玄剑娥", text: "先凝神，再出手，莫要给它们可乘之机。" },
        ],
        postDialogue: [
          { speaker: "无妄子", text: "能胜此阵，已窥门径。前路还有妖将把守。" },
        ],
      },
      {
        id: "1-3",
        chapter: 1,
        name: "赤炎当关",
        type: "boss",
        gold: 260,
        hpScale: 1.35,
        atkScale: 0.6,
        enemies: [e("yaojiang", 1, 1), e("yaojun", 0, 0), e("yaojun", 2, 2)],
        hint: "妖将气血深厚；普攻稳定输出，法术耗蓝且0转无法达到满目标熟练度。",
        preDialogue: [
          { speaker: "妖将·赤炎", text: "区区几个山门弟子，也敢闯我地界？" },
          { speaker: "玄剑娥", text: "妖将又如何……先斩赤炎，再清余孽。" },
        ],
        postDialogue: [
          { speaker: "无妄子", text: "赤炎既伏，第一章试炼已毕。好自为之。" },
          { speaker: "旁白", text: "（第一章 · 通关）" },
        ],
      },
    ],
  },
];

/** 关卡缩放后的敌方模板（布阵预览与战斗引擎共用） */
export function enemyForLevel(
  level: LevelDef,
  unitId: string,
): EnemyTemplateDef | undefined {
  const base = ENEMY_DEFS[unitId];
  if (!base) return undefined;
  const hpS = level.hpScale ?? 1;
  const atkS = level.atkScale ?? 1;
  return {
    ...base,
    stats: {
      hp: Math.max(1, Math.round(base.stats.hp * hpS)),
      atk: Math.max(1, Math.round(base.stats.atk * atkS)),
      def: base.stats.def,
      spd: base.stats.spd,
    },
  };
}

export function findLevel(levelId: string): { chapter: ChapterDef; level: LevelDef } | null {
  for (const chapter of CHAPTERS) {
    const level = chapter.levels.find((l) => l.id === levelId);
    if (level) return { chapter, level };
  }
  return null;
}

/** 关卡是否解锁：1-1 恒解锁；其余需前一关已通关 */
export function isLevelUnlocked(levelId: string, cleared: string[]): boolean {
  const found = findLevel(levelId);
  if (!found) return false;
  const { chapter, level } = found;
  const index = chapter.levels.indexOf(level);
  if (index === 0) {
    if (chapter.id === 1) return true;
    const prevChapter = CHAPTERS.find((c) => c.id === chapter.id - 1);
    if (!prevChapter) return true;
    const lastPrev = prevChapter.levels[prevChapter.levels.length - 1];
    return cleared.includes(lastPrev.id);
  }
  const prev = chapter.levels[index - 1];
  return cleared.includes(prev.id);
}
