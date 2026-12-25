/**
 * 召唤兽内丹：类型定义与纯函数。
 *
 * 配置数据来自 DB（cfg_neidan_template → GameConfig.neidanTemplates），
 * 本文件只放类型、枚举、以及 NB_SEED（API 不可用时的构建期降级副本）。
 * 官方公式与数值口径见 .workbuddy/plans/stellar-aurora-einstein.md。
 */

import { getConfig } from "./configStore";

/** 四界 */
export type Realm = "tian" | "mo" | "ren" | "xiuluo";
export const REALM_CN: Record<Realm, string> = {
  tian: "天界", mo: "魔界", ren: "人界", xiuluo: "修罗",
};
/** 本项目接入战斗的 5 种技能；其余模板 skillType='none' 仅展示 */
export type NeidanSkillType =
  | "none"
  | "manaFeedback"      // 浩然正气：物攻命中→法力反噬伤敌
  | "counter"           // 借力打力：受物击→反击
  | "dodge"             // 凌波微步：躲闪
  | "ignoreDodgeCounter"// 暗度陈仓：忽视躲闪/反击
  | "splash";           // 隔山打牛：溅射

export interface NeidanValueParams {
  /** 触发率基准（Lv100 对齐官方，如 0.3247） */
  rateBase: number;
  /** 每级触发率增量 = rateBase / 100 */
  ratePerLevel: number;
  /** 效果系数基准（Lv100，如 0.4554） */
  powerBase: number;
  /** 每级效果增量 = powerBase / 100 */
  powerPerLevel: number;
  /** 属性加成基准（百分比或点数） */
  attrBase: number;
  attrPerLevel: number;
}

export interface NeidanTemplate {
  neidanId: string;
  name: string;
  realm: Realm;
  category: string;
  attrType: string;
  skillType: NeidanSkillType;
  valueParams: NeidanValueParams;
  description: string;
  maxLevel: number;
}

/** 角色背包/已服内丹的实例（道具表里只有一种「召唤兽内丹」，类型由实例承载） */
export interface NeidanInstance {
  instanceUid: string;
  templateId: string;
  level: number;
  exp: number;
  source?: string;
  bound?: boolean;
}

/** 内丹实例（挂在召唤兽 UnitProgress.neidans 上） */
export interface PetNeidan {
  neidanId: string;
  level: number;
  exp: number;
  /** 服用时保留的实例 uid，卸下时原样返还背包 */
  instanceUid?: string;
}

/** 存档内丹上限（官方最多3个生效） */
export const MAX_PET_NEIDANS = 3;

/** Lv100 官方基准：触发率 32.47%、效果 45.54%；线性缩放到 Lv1≈基准/100 */
const mkParams = (opts: Partial<NeidanValueParams> = {}): NeidanValueParams => {
  const rateBase = opts.rateBase ?? 0;
  const powerBase = opts.powerBase ?? 0;
  return {
    rateBase, ratePerLevel: rateBase / 100,
    powerBase, powerPerLevel: powerBase / 100,
    attrBase: opts.attrBase ?? 0, attrPerLevel: (opts.attrPerLevel ?? (opts.attrBase ?? 0) / 100),
  };
};

/**
 * 构建期降级副本：17 种端游四界内丹（API 不可用时使用）。
 * 正常情况下由 DB cfg_neidan_template 覆盖。
 */
export const NEIDAN_SEED: NeidanTemplate[] = [
  // 天界 4（加强法术攻击）
  { neidanId: "hongyan_baifa", name: "红颜白发", realm: "tian", category: "magic", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "仙法攻击有几率狂暴，伤害增加（技能未开放）", maxLevel: 100 },
  { neidanId: "meihua_sannong", name: "梅花三弄", realm: "tian", category: "magic", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "仙法攻击有几率法术连击（技能未开放）", maxLevel: 100 },
  { neidanId: "kaitian_pidi", name: "开天辟地", realm: "tian", category: "magic", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "仙法攻击有几率忽视对方法术抗性（技能未开放）", maxLevel: 100 },
  { neidanId: "wanfo_chaozong", name: "万佛朝宗", realm: "tian", category: "hp", attrType: "hpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "受伤害时有几率反震（技能未开放）", maxLevel: 100 },
  // 魔界 4（先伤己再伤人）
  { neidanId: "tianmo_jieti", name: "天魔解体", realm: "mo", category: "attack", attrType: "atkPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "牺牲自身HP对对手造成HP伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "fenguang_huaying", name: "分光化影", realm: "mo", category: "attack", attrType: "atkPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "牺牲自身HP对对手造成MP伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "qingmian_liaoya", name: "青面獠牙", realm: "mo", category: "attack", attrType: "atkPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "牺牲自身MP对对手造成HP伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "xiaolou_yeku", name: "小楼夜哭", realm: "mo", category: "attack", attrType: "atkPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "牺牲自身MP对对手造成MP伤害（技能未开放）", maxLevel: 100 },
  // 人界 5（✅ 本方案实现技能）
  { neidanId: "haoran_zhengqi", name: "浩然正气", realm: "ren", category: "attack", attrType: "atkPct", skillType: "manaFeedback", valueParams: mkParams({ rateBase: 0.3247, powerBase: 0.4554, attrBase: 0.1 }), description: "物理攻击命中时，有概率触发法力反噬，按自身法力上限的百分比给对方造成气血伤害（对方法力不损耗）", maxLevel: 100 },
  { neidanId: "andu_chencang", name: "暗度陈仓", realm: "ren", category: "attack", attrType: "hitPct", skillType: "ignoreDodgeCounter", valueParams: mkParams({ rateBase: 0.3247, powerBase: 0.3247, attrBase: 0.1 }), description: "物理攻击时忽视对手一定躲闪和反击", maxLevel: 100 },
  { neidanId: "jieli_dali", name: "借力打力", realm: "ren", category: "attack", attrType: "atkPct", skillType: "counter", valueParams: mkParams({ rateBase: 0.6494, powerBase: 0.5, attrBase: 0.1 }), description: "受到物理攻击时，有概率释放幻影反击（本项目每回合最多1次）", maxLevel: 100 },
  { neidanId: "lingbo_weibu", name: "凌波微步", realm: "ren", category: "agility", attrType: "dodge", skillType: "dodge", valueParams: mkParams({ rateBase: 0.6494, powerBase: 0, attrBase: 0.05 }), description: "提高召唤兽躲闪率", maxLevel: 100 },
  { neidanId: "geshan_daniu", name: "隔山打牛", realm: "ren", category: "attack", attrType: "atkPct", skillType: "splash", valueParams: mkParams({ rateBase: 0.3247, powerBase: 0.4554, attrBase: 0.1 }), description: "物理攻击时有概率对目标周围另一单位造成溅射伤害", maxLevel: 100 },
  // 修罗 4（物理附加仙法伤害，受仙族法抗减免）
  { neidanId: "chengfeng_polang", name: "乘风破浪", realm: "xiuluo", category: "attack", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "物理攻击时有概率附加风系仙法伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "pili_liuxing", name: "霹雳流星", realm: "xiuluo", category: "attack", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "物理攻击时有概率附加雷系仙法伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "dahai_wuliang", name: "大海无量", realm: "xiuluo", category: "attack", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "物理攻击时有概率附加水系仙法伤害（技能未开放）", maxLevel: 100 },
  { neidanId: "zhurong_quhuo", name: "祝融取火", realm: "xiuluo", category: "attack", attrType: "mpPct", skillType: "none", valueParams: mkParams({ attrBase: 0.1 }), description: "物理攻击时有概率附加火系仙法伤害（技能未开放）", maxLevel: 100 },
];

/** 从运行时配置取内丹模板 */
export function allNeidans(): NeidanTemplate[] {
  const list = getConfig().neidanTemplates;
  return Array.isArray(list) && list.length ? list : NEIDAN_SEED;
}
export function neidanById(id: string): NeidanTemplate | undefined {
  return allNeidans().find((n) => n.neidanId === id);
}
export function neidanName(id: string): string {
  return neidanById(id)?.name ?? id;
}

/** 内丹经验升级曲线（本项目简化，与召唤兽 expToNext 分开） */
export function neidanExpToNext(level: number): number {
  return Math.floor(30 * Math.pow(Math.max(1, level) + 1, 1.25));
}

/** 技能触发率（随等级线性缩放，Lv100 对齐官方基准） */
export function neidanRate(tpl: NeidanTemplate, level: number): number {
  const p = tpl.valueParams;
  return Math.max(0, Math.min(1, p.rateBase + p.ratePerLevel * (level - 100)));
}
/** 技能效果系数（随等级缩放） */
export function neidanPower(tpl: NeidanTemplate, level: number): number {
  const p = tpl.valueParams;
  return Math.max(0, p.powerBase + p.powerPerLevel * (level - 100));
}
/** 属性加成（随等级缩放） */
export function neidanAttr(tpl: NeidanTemplate, level: number): number {
  const p = tpl.valueParams;
  return p.attrBase + p.attrPerLevel * (level - 100);
}

/** 内丹聚合结果：属性加成 + 5种技能 + 界别列表（战斗与面板共用） */
export interface NeidanAggregate {
  /** 各属性百分比加成（0.1 表示 +10%） */
  atkPct: number; mpPct: number; hpPct: number; dodgePct: number; hitPct: number;
  /** 5种技能（触发率/效果系数） */
  skills: Partial<Record<NeidanSkillType, { rate: number; power: number }>>;
  /** 界别列表（按槽位序，用于战斗法阵轮换） */
  realms: Realm[];
}

/** 聚合一只召唤兽的内丹效果（面板与战斗共用，保证一致） */
export function aggregateNeidans(neidans: PetNeidan[] | undefined): NeidanAggregate {
  const out: NeidanAggregate = {
    atkPct: 0, mpPct: 0, hpPct: 0, dodgePct: 0, hitPct: 0,
    skills: {}, realms: [],
  };
  if (!neidans?.length) return out;
  for (const nd of neidans) {
    const tpl = neidanById(nd.neidanId);
    if (!tpl) continue;
    out.realms.push(tpl.realm);
    const attr = neidanAttr(tpl, nd.level);
    switch (tpl.attrType) {
      case "atkPct": out.atkPct += attr; break;
      case "mpPct": out.mpPct += attr; break;
      case "hpPct": out.hpPct += attr; break;
      case "dodge": out.dodgePct += attr; break;
      case "hitPct": out.hitPct += attr; break;
    }
    if (tpl.skillType !== "none") {
      out.skills[tpl.skillType] = { rate: neidanRate(tpl, nd.level), power: neidanPower(tpl, nd.level) };
    }
  }
  return out;
}

/** 把内丹属性加成套到基础数值上（hp/mp/atk 按百分比放大，dodge/hit 按概率点加）。不修改入参。 */
export function applyNeidanToStats<T extends {
  hp: number; mp: number; atk: number; spd: number; dodge: number; hit: number;
}>(base: T, agg: NeidanAggregate): T {
  if (!agg.realms.length) return base;
  return {
    ...base,
    hp: Math.round(base.hp * (1 + agg.hpPct)),
    mp: Math.round(base.mp * (1 + agg.mpPct)),
    atk: Math.round(base.atk * (1 + agg.atkPct)),
    dodge: Math.min(1, base.dodge + agg.dodgePct),
    hit: Math.min(1, base.hit + agg.hitPct),
  };
}


// ============ 内丹道具展示（道具栏 tip 共用） ============

/** 官方技能描述模板：{p} 代入当前等级算出的百分比 */
const DESC_TPL: Record<string, string> = {
  andu_chencang: "在物理攻击的时候增加{p}%的命中和忽视反击。",
  haoran_zhengqi: "物理攻击对手让对手的气血按照自身法力的{p}%降低一定数值。",
  jieli_dali: "在受到物理攻击的一回合内有一定的几率产生反击效果。",
  lingbo_weibu: "提高召唤兽一定的躲闪率。",
  geshan_daniu: "物理攻击的时候有一定几率对攻击对象周围的某个目标造成伤害。",
  hongyan_baifa: "在使用仙法攻击的时候有一定几率出现狂暴，使伤害增加。",
  meihua_sannong: "在使用仙法攻击的时候有一定几率出现法术连击。",
  kaitian_pidi: "在使用仙法攻击的时候有一定几率忽视对方的法术抗性。",
  wanfo_chaozong: "有一定几率将伤害反震。",
  tianmo_jieti: "通过牺牲自己的HP给对手造成HP伤害。",
  fenguang_huaying: "通过牺牲自己的HP给对手造成MP伤害。",
  qingmian_liaoya: "通过牺牲自己的MP给对手造成HP伤害。",
  xiaolou_yeku: "通过牺牲自己的MP给对手造成MP伤害。",
  chengfeng_polang: "在物理攻击的时候有一定的几率产生风系法术伤害。",
  pili_liuxing: "在物理攻击的时候有一定的几率产生雷系法术伤害。",
  dahai_wuliang: "在物理攻击的时候有一定的几率产生水系法术伤害。",
  zhurong_quhuo: "在物理攻击的时候有一定的几率产生火系法术伤害。",
};

/** 官方技能描述（按等级代入动态百分比），道具 tip 与内丹详情弹窗共用 */
export function neidanSkillDescription(tpl: NeidanTemplate, level: number): string {
  const pct = (neidanAttr(tpl, level) * 100).toFixed(1);
  return (DESC_TPL[tpl.neidanId] ?? tpl.description).replace("{p}", pct);
}

/** 道具 id 是否为内丹道具（道具表里只有一种统一道具 pet_neidan） */
export function isNeidanItem(itemId: string): boolean {
  return itemId === "pet_neidan";
}

/** 内丹道具在道具栏显示的类型标签 */
export function neidanKindLabel(): string {
  return "召唤兽内丹";
}

/** 内丹道具 tip 的正文行（严格仿官方图：描述首句 + 内丹类型技能 + 技能等级） */
export function neidanTipLines(neidanId: string, level = 1): Array<{ text: string; color: string }> {
  const tpl = neidanById(neidanId);
  if (!tpl) return [];
  return [
    { text: "蕴藏强大灵气的召唤兽内丹，召唤兽吞服后可领会特殊技能。", color: "#d8d0bc" },
    { text: `${tpl.name}：${neidanSkillDescription(tpl, level)}`, color: "#8fe08a" },
    { text: `技能等级:0转${level}级`, color: "#f0cf72" },
  ];
}

/** 内丹道具 tip 的 footer */
export function neidanTipFooter(): string {
  return "禁止交易";
}
