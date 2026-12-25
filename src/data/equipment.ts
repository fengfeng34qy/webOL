/**
 * 装备数据门面 —— 对外保留旧 API，内部由 equip/ 配置驱动。
 *
 * 兼容策略：
 *  - 官方大话2装备属性由炼化产生、不固定，全部存在实例 bonuses（JSON）上；
 *  - equipped 值按实例 uid 解析实例属性；找不到实例时回退旧模板路径；
 *  - 模板仅保留部位/佩戴要求/展示信息，不再有基础属性。
 */

import { instanceByUid } from "./equip/instances";
import { EQUIP_SLOT_NAME } from "./equip/slots";
import { sourceDef } from "./equip/sources";
import { EQUIP_TEMPLATES, templateById } from "./equip/templates";
import type { AttributePoints, Resistances } from "./units";
import type {
  EquipBonus,
  EquipInstance,
  EquipLoadout,
  EquipSlot,
  EquipTotals,
  EquippedMap,
  EquipmentRequirements,
  SpellSchool,
} from "./equip/types";

/** 四系强法显示名与 stat_key 映射（官方口径：加强火/水/雷/风法） */
export const SPELL_SCHOOLS: Array<{ key: SpellSchool; statKey: string; label: string }> = [
  { key: "fire", statKey: "spellPowerFire", label: "加强火" },
  { key: "water", statKey: "spellPowerWater", label: "加强水" },
  { key: "thunder", statKey: "spellPowerThunder", label: "加强雷" },
  { key: "wind", statKey: "spellPowerWind", label: "加强风" },
];

/**
 * 强法归一：从 EquipBonus 解析各系加强值（单一口径，杜绝重复计数）。
 * 优先级：嵌套 bySchool > 分系扁平字段 spellPowerXxx > 旧统一 spellPower（仅火系）。
 * 同一来源的多种表示用 || 短路，不会叠加；缺字段返回 0。
 */
export function spellPowerBySchoolOf(bonus: EquipBonus): Record<SpellSchool, number> {
  const out = { fire: 0, water: 0, thunder: 0, wind: 0 } as Record<SpellSchool, number>;
  for (const school of SPELL_SCHOOLS) {
    const flat = bonus[school.statKey as keyof EquipBonus] as number | undefined;
    out[school.key] = bonus.spellPowerBySchool?.[school.key]
      || flat
      || (school.key === "fire" ? bonus.spellPower : 0)
      || 0;
  }
  return out;
}

// ---------- 类型重导出（下游 import 不变） ----------
export type {
  EquipBonus, EquipInstance, EquipLoadout, EquipSlot, EquipSlotDef,
  EquipTemplate, EquipTotals, EquippedMap, EquipmentRequirements,
  SourceDef, SourceType,
} from "./equip/types";
export { EQUIP_SLOTS, EQUIP_SLOT_NAME } from "./equip/slots";
export { SOURCE_DEFS, sourceDef } from "./equip/sources";
export { EQUIP_TEMPLATES, templateById } from "./equip/templates";
export { MOCK_INSTANCES, STARTER_EQUIPMENT_UIDS, instanceByUid } from "./equip/instances";

// ---------- 旧结构兼容视图 ----------
/** 旧 EquipmentItem：由模板派生，id 为 templateId */
export interface EquipmentItem {
  id: string;
  name: string;
  slot: EquipSlot;
  bonus: EquipBonus;
  level?: number;
  tier?: number;
  requirements?: EquipmentRequirements;
  source?: string;
}

const TIER_14_IDS = new Set(["zhuxian_14", "shenyu_14", "xuanhuo_14", "xingchen_14", "zhuiri_14"]);

function templateView(templateId: string): EquipmentItem | undefined {
  const t = templateById(templateId);
  if (!t) return undefined;
  return {
    id: t.templateId,
    name: t.name,
    slot: t.slot,
    bonus: {},
    level: t.requirements?.level,
    tier: TIER_14_IDS.has(t.templateId) ? 14 : undefined,
    requirements: t.requirements ? { ...t.requirements } : undefined,
    source: t.baseDesc,
  };
}

/** 旧 EQUIPMENT_CATALOG：由模板表派生（兼容导出，构建期快照） */
export const EQUIPMENT_CATALOG: ReadonlyArray<EquipmentItem> = EQUIP_TEMPLATES
  .map((t) => templateView(t.templateId))
  .filter((v): v is EquipmentItem => Boolean(v));

/** 兼容查询：接受 templateId 或 instanceUid（含 #），均返回模板视图（惰性读当前配置） */
export function equipmentById(id: string): EquipmentItem | undefined {
  const baseId = id.includes("#") ? id.slice(0, id.indexOf("#")) : id;
  return templateView(baseId);
}

// ---------- 佩戴要求 ----------
export function equipmentRequirementError(
  item: { requirements?: EquipmentRequirements },
  unit: { level: number; attributes: Partial<AttributePoints> },
  gender?: EquipmentRequirements["gender"],
): string | null {
  const req = item.requirements;
  if (!req) return null;
  if (req.gender && req.gender !== gender) {
    return `仅限${req.gender === "female" ? "女性" : "男性"}角色佩戴`;
  }
  if (unit.level < req.level) return `需要 ${req.level} 级才能佩戴`;
  const labels: Record<keyof AttributePoints, string> = {
    constitution: "根骨", spirit: "灵性", strength: "力量", agility: "敏捷",
  };
  for (const [key, value] of Object.entries(req.attributes ?? {})) {
    const attr = key as keyof AttributePoints;
    if ((unit.attributes[attr] ?? 0) < (value ?? 0)) return `需要${labels[attr]} ${value}`;
  }
  return null;
}

/** 实例的佩戴要求校验（等级/性别来自模板，属性要求来自实例） */
export function instanceRequirementError(
  uid: string,
  instances: ReadonlyArray<EquipInstance>,
  unit: { level: number; attributes: Partial<AttributePoints> },
  gender?: EquipmentRequirements["gender"],
): string | null {
  const instance = instanceByUid(instances, uid);
  if (!instance) return "装备实例无效";
  const template = templateById(instance.templateId);
  if (!template) return "装备模板无效";
  // 模板只提供等级/性别，属性要求（如灵性400）存于实例
  const merged: EquipmentRequirements = {
    level: template.requirements?.level ?? 0,
    ...(template.requirements?.gender ? { gender: template.requirements.gender } : {}),
    ...(instance.requirements ? { attributes: instance.requirements } : {}),
  };
  return equipmentRequirementError({ requirements: merged }, unit, gender);
}

// ---------- 描述 ----------
const RESISTANCE_LABEL: Record<keyof Resistances, string> = {
  physical: "物理吸收", fire: "抗火", wind: "抗风", water: "抗水", thunder: "抗雷",
  seal: "抗封印", sleep: "抗昏睡", chaos: "抗混乱", poison: "抗中毒",
  forget: "抗遗忘", ghostFire: "抗鬼火",
};

function bonusToParts(bonus: EquipBonus): string[] {
  const parts: string[] = [];
  if (bonus.hp) parts.push(`气血+${bonus.hp}`);
  if (bonus.mp) parts.push(`法力+${bonus.mp}`);
  if (bonus.hpPct) parts.push(`气血+${bonus.hpPct}%`);
  if (bonus.mpPct) parts.push(`法力+${bonus.mpPct}%`);
  if (bonus.atk) parts.push(`攻击+${bonus.atk}`);
  if (bonus.def) parts.push(`防御+${bonus.def}`);
  if (bonus.spd) parts.push(`速度+${bonus.spd}`);
  // 官方口径：强法按系分别加强，仅对应系法术生效；用归一口径避免重复计数
  const bySchool = spellPowerBySchoolOf(bonus);
  for (const school of SPELL_SCHOOLS) {
    const value = bySchool[school.key];
    if (value) parts.push(`${school.label} +${value}%`);
  }
  if (bonus.hitPenalty) parts.push(`命中-${bonus.hitPenalty}`);
  // 官方忽视与强力克属性
  const IGNORE_LABEL: Record<string,string> = {
    spellIgnoreChaos:"忽视混", spellIgnoreIce:"忽视冰", spellIgnoreSleep:"忽视睡", spellIgnorePoison:"忽视毒",
    spellIgnoreFire:"忽视抗火", spellIgnoreWater:"忽视抗水", spellIgnoreThunder:"忽视抗雷", spellIgnoreWind:"忽视抗风",
  };
  for (const [k,label] of Object.entries(IGNORE_LABEL)) {
    const v = bonus[k as keyof EquipBonus] as number | undefined;
    if (v) parts.push(`${label} +${v}%`);
  }
  const COUNTER_LABEL: Record<string,string> = {
    counterMetal:"强力克金", counterWood:"强力克木", counterWater:"强力克水", counterFire:"强力克火", counterEarth:"强力克土",
  };
  for (const [k,label] of Object.entries(COUNTER_LABEL)) {
    const v = bonus[k as keyof EquipBonus] as number | undefined;
    if (v) parts.push(`${label} +${v}%`);
  }
  const labels: Record<keyof AttributePoints, string> = {
    constitution: "根骨", spirit: "灵性", strength: "力量", agility: "敏捷",
  };
  for (const [key, value] of Object.entries(bonus.attributes ?? {})) {
    if (value) parts.push(`${labels[key as keyof AttributePoints]}+${value}`);
  }
  for (const [key, value] of Object.entries(bonus.resistances ?? {})) {
    if (value) parts.push(`${RESISTANCE_LABEL[key as keyof Resistances]}+${value}%`);
  }
  return parts;
}

export function equipmentDescription(item: EquipmentItem): string {
  const template = templateById(item.id);
  const parts = bonusToParts(item.bonus);
  const req: string[] = [];
  if (item.requirements?.level) req.push(`${item.requirements.level}级`);
  if (item.requirements?.gender === "female") req.push("女性");
  if (item.requirements?.gender === "male") req.push("男性");
  for (const [key, value] of Object.entries(item.requirements?.attributes ?? {})) {
    const labels: Record<keyof AttributePoints, string> = {
      constitution: "根骨", spirit: "灵性", strength: "力量", agility: "敏捷",
    };
    if (value) req.push(`${labels[key as keyof AttributePoints]}${value}`);
  }
  return [
    `${item.name} · ${EQUIP_SLOT_NAME[item.slot]}`,
    parts.join("\n"),
    req.length ? `佩戴要求：${req.join(" / ")}` : "",
    template?.baseDesc ?? item.source ?? "",
  ].filter(Boolean).join("\n");
}

/** 实例展示名：[词条前缀·]基础名 */
export function instanceDisplayName(instance: EquipInstance): string {
  return instance.displayName || templateById(instance.templateId)?.name || instance.instanceUid;
}

/** 实例等价签名：templateId|排序后属性|来源|绑定 */
export function instanceSignature(instance: EquipInstance): string {
  const attrs = Object.entries(instance.bonuses ?? {})
    .filter(([, v]) => typeof v === "number" && v !== 0)
    .map(([k, v]) => `${k}:${v}`).sort().join(",");
  return [instance.templateId, attrs, instance.source, instance.bound ? 1 : 0].join("|");
}

/** 实例 tooltip 描述 */
export function instanceDescription(instance: EquipInstance): string {
  const template = templateById(instance.templateId);
  if (!template) return instance.instanceUid;
  const lines: string[] = [
    `${instanceDisplayName(instance)} · ${EQUIP_SLOT_NAME[template.slot]}`,
    `来源：${sourceDef(instance.source).name} · ${instance.obtainedFrom}`,
  ];
  const parts = bonusToParts(instance.bonuses ?? {});
  if (parts.length) lines.push(...parts);
  // 佩戴要求：等级/性别来自模板 requirementText，属性要求（灵性等）来自实例
  const reqText = template.requirementText ?? "";
  const attrLabels: Record<keyof AttributePoints, string> = {
    constitution: "根骨", spirit: "灵性", strength: "力量", agility: "敏捷",
  };
  const attrReqs = Object.entries(instance.requirements ?? {})
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${attrLabels[k as keyof AttributePoints]}${v}`);
  const reqParts = [reqText, ...attrReqs].filter(Boolean);
  if (reqParts.length) lines.push(`佩戴要求：${reqParts.join(" / ")}`);
  if (instance.bound) lines.push("已绑定 · 不可交易");
  return lines.join("\n");
}

// ---------- 属性合成 ----------
function emptyTotals(): EquipTotals {
  return {
    hp: 0, mp: 0, atk: 0, def: 0, spd: 0,
    hpPct: 0, mpPct: 0, spellPower: 0, hitPenalty: 0,
    spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
    spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
    counterMetal: 0, counterWood: 0, counterWater: 0, counterFire: 0, counterEarth: 0,
    attributes: { constitution: 0, spirit: 0, strength: 0, agility: 0 },
    resistances: {
      physical: 0, fire: 0, wind: 0, water: 0, thunder: 0,
      seal: 0, sleep: 0, chaos: 0, poison: 0, forget: 0, ghostFire: 0,
    },
  };
}

const NUMERIC_BONUS_KEYS = ["hp", "mp", "atk", "def", "spd", "spellPower", "hitPenalty"] as const;
/** 官方炼化属性扁平键（DB 实例 JSON），汇总到专门的分组字段 */
const EXTRA_FLAT_KEYS = [
  "spellPowerFire", "spellPowerWater", "spellPowerThunder", "spellPowerWind",
  "spellIgnoreChaos", "spellIgnoreIce", "spellIgnoreSleep", "spellIgnorePoison",
  "spellIgnoreFire", "spellIgnoreWater", "spellIgnoreThunder", "spellIgnoreWind",
  "counterMetal", "counterWood", "counterWater", "counterFire", "counterEarth",
] as const;

/** 模板基础属性直接累加，不做倍率放大（大话2无稀有度倍率） */
function addTemplateBonus(target: EquipBonus, base: EquipBonus): void {
  // DB JSON 里可能存在点号键（resistances.fire / attributes.spirit），先还原成嵌套结构
  for (const [key, v] of Object.entries(base)) {
    if (key.includes(".") && typeof v === "number" && v) {
      const [parent, child] = key.split(".");
      const bucket = (target as Record<string, unknown>)[parent] as Record<string, number> | undefined;
      if (bucket && typeof bucket === "object") bucket[child] = (bucket[child] ?? 0) + v;
    }
  }
  for (const key of NUMERIC_BONUS_KEYS) {
    if (base[key]) target[key] = (target[key] ?? 0) + base[key]!;
  }
  if (base.hpPct) target.hpPct = (target.hpPct ?? 0) + base.hpPct;
  if (base.mpPct) target.mpPct = (target.mpPct ?? 0) + base.mpPct;
  for (const key of EXTRA_FLAT_KEYS) {
    const v = base[key] as number | undefined;
    if (v) (target as Record<string, unknown>)[key] = (((target as Record<string, unknown>)[key] as number) ?? 0) + v;
  }
  // 归一口径解析每件装备的强法（多件之间累加；单件内部多表示不叠加）
  const bySchool = spellPowerBySchoolOf(base);
  for (const school of SPELL_SCHOOLS) {
    const v = bySchool[school.key];
    if (v) {
      target.spellPowerBySchool = target.spellPowerBySchool ?? {};
      target.spellPowerBySchool[school.key] = (target.spellPowerBySchool[school.key] ?? 0) + v;
    }
  }
  for (const key of Object.keys(base.attributes ?? {}) as Array<keyof AttributePoints>) {
    if (base.attributes?.[key]) {
      target.attributes = target.attributes ?? {};
      target.attributes[key] = (target.attributes[key] ?? 0) + base.attributes[key]!;
    }
  }
  for (const key of Object.keys(base.resistances ?? {}) as Array<keyof Resistances>) {
    if (base.resistances?.[key]) {
      target.resistances = target.resistances ?? {};
      target.resistances[key] = (target.resistances[key] ?? 0) + base.resistances[key]!;
    }
  }
}

function bonusToTotals(bonus: EquipBonus, total: EquipTotals): void {
  for (const key of NUMERIC_BONUS_KEYS) total[key] += bonus[key] ?? 0;
  total.hpPct += bonus.hpPct ?? 0;
  total.mpPct += bonus.mpPct ?? 0;
  // 归一口径：多件装备之间累加，单件内部多表示不叠加（根治 fire 翻倍）
  const bySchool = spellPowerBySchoolOf(bonus);
  for (const school of SPELL_SCHOOLS) {
    total.spellPowerBySchool[school.key] += bySchool[school.key];
  }
  // 兼容字段：spellPower 等价于火系归总值（供旧断言/旧调用读取）
  total.spellPower = bySchool.fire;
  // 分系忽视与强力克
  for (const k of ["fire","water","thunder","wind","chaos","ice","sleep","poison"] as const) {
    const key = `spellIgnore${k.charAt(0).toUpperCase()}${k.slice(1)}` as keyof EquipBonus;
    const v = bonus[key] as number | undefined;
    if (v) total.spellIgnoreBySchool[k as keyof typeof total.spellIgnoreBySchool] += v;
  }
  total.counterMetal += bonus.counterMetal ?? 0;
  total.counterWood += bonus.counterWood ?? 0;
  total.counterWater += bonus.counterWater ?? 0;
  total.counterFire += bonus.counterFire ?? 0;
  total.counterEarth += bonus.counterEarth ?? 0;
  for (const key of Object.keys(bonus.attributes ?? {}) as Array<keyof AttributePoints>) {
    total.attributes[key] += bonus.attributes?.[key] ?? 0;
  }
  for (const key of Object.keys(bonus.resistances ?? {}) as Array<keyof Resistances>) {
    total.resistances[key] += bonus.resistances?.[key] ?? 0;
  }
}

/**
 * 计算已穿戴装备总加成。
 * @param equipped slot → instanceUid（新）或 templateId（旧）
 * @param instances 实例池；仅当 equipped 使用 uid 时需要
 */
export function equipBonuses(equipped: EquippedMap, instances?: ReadonlyArray<EquipInstance>): EquipTotals {
  const total = emptyTotals();
  for (const [slot, value] of Object.entries(equipped) as Array<[EquipSlot, string | undefined]>) {
    if (!value) continue;
    const bonus: EquipBonus = {};
    // 先按实例 UID 查（不再依赖 '#' 约定，兼容 DB 直接写入的任意 UID 格式）；
    // 查不到再回退旧模板 ID。实例池为空时走旧路径。
    const instance = instances ? instanceByUid(instances, value) : undefined;
    if (instance) {
      const template = templateById(instance.templateId);
      if (!template || template.slot !== slot) continue;
      addTemplateBonus(bonus, instance.bonuses ?? {});
    } else {
      const item = equipmentById(value);
      if (!item || item.slot !== slot) continue;
      addTemplateBonus(bonus, item.bonus);
    }
    bonusToTotals(bonus, total);
  }
  return total;
}

/** 已穿戴装备加成（官方无强化等级，仅模板基础 + 词条） */
export function loadoutBonuses(equipment: EquipLoadout): EquipTotals {
  return equipBonuses(equipment.equipped ?? {}, equipment.instances);
}
