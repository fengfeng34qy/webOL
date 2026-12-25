/** 会话校验：结构、数值守恒、装备/内丹/法术熟练度合法性。 */
import { unitMaxStats } from "./helpers";
import { GameSessionState } from "./types";
import { BAG_SIZE, itemById } from "../../data/items";
import { instanceRequirementError, templateById } from "../../data/equipment";
import { ATTRIBUTE_KEYS, PLAYER_UNITS, expToNext } from "../../data/units";
import { isSpellForUnit, masteryCapForClass } from "../../data/skills";
import { MAX_PET_NEIDANS, allNeidans, neidanExpToNext } from "../../data/neidans";
import { CHAPTERS } from "../../data/chapters";
const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

export function validateSession(session: GameSessionState): string[] {
  const errors: string[] = [];
  if (!session || typeof session !== "object") return ["会话结构无效"];
  if (!CHAPTERS.some((item) => item.id === session.chapterId)) errors.push("chapterId 无效");
  if (!session.sessionId || !session.scenarioId || !session.userId) errors.push("会话元数据不完整");

  const silver = session.currencies?.silver;
  if (!silver || silver.code !== "silver" || silver.precision !== 0 || !isInteger(silver.amount)) {
    errors.push("银两余额无效");
  }

  const unitIds = new Set<string>();
  const units = Array.isArray(session.units) ? session.units : [];
  if (!Array.isArray(session.units)) errors.push("单位列表无效");
  for (const unit of units) {
    if (!unit || typeof unit !== "object") {
      errors.push("单位数据无效");
      continue;
    }
    const def = PLAYER_UNITS[unit.unitId];
    if (!def) errors.push(`未知单位 ${unit.unitId}`);
    if (unitIds.has(unit.unitId)) errors.push(`重复单位 ${unit.unitId}`);
    unitIds.add(unit.unitId);
    const expectedKind = def?.classId === "chongwu" ? "pet" : "hero";
    if (unit.kind !== expectedKind) errors.push(`单位类型错误 ${unit.unitId}`);
    if (unit.name !== undefined && (typeof unit.name !== "string" || unit.name.length > 12
      || !/^[\p{L}·]+$/u.test(unit.name))) {
      errors.push(`角色名无效 ${unit.unitId}`);
    }
    if (!isInteger(unit.level) || !isInteger(unit.exp) || unit.exp >= expToNext(unit.level)) {
      errors.push(`等级或经验无效 ${unit.unitId}`);
    }
    const attrs = unit.attributes;
    if (!attrs || Object.keys(attrs).length !== ATTRIBUTE_KEYS.length
      || !ATTRIBUTE_KEYS.every((key) => isInteger(attrs[key]))) {
      errors.push(`属性点无效 ${unit.unitId}`);
    } else if (isInteger(unit.level) && isInteger(unit.unallocatedPoints)) {
      const autoGrowthValid = ATTRIBUTE_KEYS.every((key) => attrs[key] >= unit.level);
      const totalValid = ATTRIBUTE_KEYS.reduce(
        (sum, key) => sum + attrs[key], unit.unallocatedPoints,
      ) === unit.level * 8;
      if (!autoGrowthValid || !totalValid) errors.push(`属性点不守恒 ${unit.unitId}`);
    }
    if (!isInteger(unit.unallocatedPoints)) {
      errors.push(`可分配属性点无效 ${unit.unitId}`);
    }
    const mastery = unit.spellMastery;
    if (!mastery || typeof mastery !== "object" || Array.isArray(mastery)) {
      errors.push(`法术熟练度无效 ${unit.unitId}`);
    } else {
      const classId = def?.classId;
      if (classId === "chongwu") {
        if (Object.keys(mastery).length > 0) {
          errors.push(`召唤兽法术熟练度必须为空 ${unit.unitId}`);
        }
      } else if (classId && unit.kind === "hero") {
        const masteryCap = isInteger(unit.level) ? masteryCapForClass(classId, unit.level) : undefined;
        for (const [skillId, value] of Object.entries(mastery)) {
          if (!isSpellForUnit(skillId, unit.unitId) || !isInteger(value) || value < 1
            || (masteryCap !== undefined && value > masteryCap)) {
            errors.push(`法术熟练度无效 ${unit.unitId}:${skillId}`);
          }
        }
      }
    }
    // 召唤兽内丹：仅 pet 可带、≤3、模板合法、等级/经验合法、同宠不重复
    const neidans = unit.neidans;
    if (neidans !== undefined) {
      if (unit.kind !== "pet") {
        errors.push(`主角不可携带内丹 ${unit.unitId}`);
      } else if (!Array.isArray(neidans)) {
        errors.push(`内丹数据无效 ${unit.unitId}`);
      } else {
        if (neidans.length > MAX_PET_NEIDANS) errors.push(`内丹超过 ${MAX_PET_NEIDANS} 个 ${unit.unitId}`);
        const seen = new Set<string>();
        const templates = allNeidans();
        for (const nd of neidans) {
          if (!nd || typeof nd.neidanId !== "string" || seen.has(nd.neidanId)) {
            errors.push(`内丹重复或无效 ${unit.unitId}`);
            continue;
          }
          seen.add(nd.neidanId);
          const tpl = templates.find((t) => t.neidanId === nd.neidanId);
          if (!tpl) { errors.push(`未知内丹 ${nd.neidanId}`); continue; }
          if (!isInteger(nd.level) || nd.level < 1 || nd.level > tpl.maxLevel) {
            errors.push(`内丹等级无效 ${unit.unitId}:${nd.neidanId}`);
          }
          if (!isInteger(nd.exp) || nd.exp < 0 || nd.exp >= neidanExpToNext(nd.level)) {
            errors.push(`内丹经验无效 ${unit.unitId}:${nd.neidanId}`);
          }
        }
      }
    }
    if (def?.classId) {
      const max = unitMaxStats(session, unit.unitId);
      if (!isInteger(unit.hp) || unit.hp < 0 || unit.hp > max.hp) {
        errors.push(`当前气血无效 ${unit.unitId}`);
      }
      if (!isInteger(unit.mp) || unit.mp < 0 || unit.mp > max.mp) {
        errors.push(`当前法力无效 ${unit.unitId}`);
      }
    }
  }

  const owned = Array.isArray(session.equipment?.owned) ? session.equipment.owned : [];
  if (!Array.isArray(session.equipment?.owned)) errors.push("装备实例池无效");
  const ownedUids = new Set<string>();
  for (const instance of owned) {
    if (!instance || typeof instance !== "object" || !instance.instanceUid) {
      errors.push("装备实例数据无效");
      continue;
    }
    if (ownedUids.has(instance.instanceUid)) errors.push(`重复装备实例 ${instance.instanceUid}`);
    ownedUids.add(instance.instanceUid);
    const template = templateById(instance.templateId);
    if (!template) {
      errors.push(`装备模板无效 ${instance.templateId}`);
      continue;
    }
    if (!template.sourceAllow.includes(instance.source)) {
      errors.push(`装备来源无效 ${instance.instanceUid}`);
    }
    // 属性全部存在实例 bonuses 上（官方装备不固定），仅做基础合法性校验
    if (!instance.bonuses || typeof instance.bonuses !== "object") {
      errors.push(`装备属性无效 ${instance.instanceUid}`);
    } else {
      for (const [key, value] of Object.entries(instance.bonuses)) {
        if (typeof value === "number") {
          if (!Number.isFinite(value)) errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}`);
        } else if (value && typeof value === "object") {
          for (const [sub, v] of Object.entries(value)) {
            if (typeof v !== "number" || !Number.isFinite(v)) {
              errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}.${sub}`);
            }
          }
        } else {
          errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}`);
        }
      }
    }
  }
  const heroes = units.filter((unit) => unit.kind === "hero");
  if (heroes.length !== 1) errors.push("会话必须且只能包含一个主角");
  const hero = heroes[0];
  for (const [slot, instanceUid] of Object.entries(session.equipment?.equipped ?? {})) {
    const instance = instanceUid ? owned.find((entry) => entry.instanceUid === instanceUid) : undefined;
    const template = instance ? templateById(instance.templateId) : undefined;
    if (!instance || !template || template.slot !== slot) {
      errors.push(`穿戴装备实例无效 ${slot}`);
    } else if (hero) {
      const requirementError = instanceRequirementError(
        instanceUid!, owned, hero, PLAYER_UNITS[hero.unitId]?.gender,
      );
      if (requirementError) errors.push(`${template.name}不满足佩戴要求：${requirementError}`);
    }
  }
  const slots = Array.isArray(session.bag?.slots) ? session.bag.slots : [];
  if (session.bag?.capacity !== BAG_SIZE || !Array.isArray(session.bag?.slots) || slots.length !== BAG_SIZE) {
    errors.push("背包容量无效");
  }
  const bagEquipmentUids = new Set<string>();
  for (const slot of slots) {
    if (!slot) continue;
    if (typeof slot !== "object") {
      errors.push("背包槽位无效");
      continue;
    }
    const def = itemById(slot.itemId);
    if (!def || !isInteger(slot.count) || slot.count < 1 || slot.count > def.stack) {
      errors.push(`背包道具无效 ${slot.itemId}`);
      continue;
    }
    if (def.kind === "equipment") {
      const uid = slot.instanceUid;
      const instance = uid ? owned.find((entry) => entry.instanceUid === uid) : undefined;
      const template = instance ? templateById(instance.templateId) : undefined;
      if (!uid || !instance || !template || template.templateId !== slot.itemId
        || slot.count !== 1) {
        errors.push(`背包装备实例无效 ${slot.itemId}`);
      } else if (bagEquipmentUids.has(uid)) {
        errors.push(`背包装备实例重复 ${uid}`);
      } else {
        bagEquipmentUids.add(uid);
      }
    } else if (slot.itemId === "pet_neidan") {
      const uid = slot.instanceUid;
      const pool = Array.isArray(session.neidanInstances) ? session.neidanInstances : [];
      const instance = uid ? pool.find((entry) => entry.instanceUid === uid) : undefined;
      if (!uid || !instance || slot.count !== 1) {
        errors.push(`背包内丹实例无效 ${uid ?? "(无uid)"}`);
      } else if (bagEquipmentUids.has(uid)) {
        errors.push(`内丹实例 uid 重复 ${uid}`);
      } else {
        bagEquipmentUids.add(uid);
      }
    }
  }
  for (const instanceUid of Object.values(session.equipment?.equipped ?? {})) {
    if (instanceUid && bagEquipmentUids.has(instanceUid)) {
      errors.push(`装备同时出现在背包和穿戴栏 ${instanceUid}`);
    }
  }

  const validLevelIds = new Set(CHAPTERS.flatMap((item) => item.levels.map((level) => level.id)));
  const cleared = Array.isArray(session.clearedLevelIds) ? session.clearedLevelIds : [];
  if (!Array.isArray(session.clearedLevelIds)) errors.push("通关记录无效");
  if (new Set(cleared).size !== cleared.length) errors.push("通关记录重复");
  for (const levelId of cleared) {
    if (!validLevelIds.has(levelId)) errors.push(`未知通关关卡 ${levelId}`);
  }
  for (const [levelId, stars] of Object.entries(session.levelStars ?? {})) {
    if (!validLevelIds.has(levelId) || !isInteger(stars) || stars > 3) {
      errors.push(`星级无效 ${levelId}`);
    }
  }

  return errors;
}
