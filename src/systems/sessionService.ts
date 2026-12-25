import { CHAPTERS } from "../data/chapters";
import {
  instanceRequirementError,
  templateById,
  type EquipSlot,
  type EquipInstance,
} from "../data/equipment";
import { addInstanceToBag, addToBag, emptyBag, itemById, removeFromBag, type Bag } from "../data/items";
import { ATTRIBUTE_KEYS, PLAYER_UNITS, type AttributeKey } from "../data/units";
import { MAX_PET_NEIDANS, neidanById, type NeidanInstance } from "../data/neidans";
import type { SpellMastery } from "../data/skills";
import {
  SessionProvider,
  cloneBag,
  sessionProvider,
  type GameSessionState,
  clampUnitVitals,
  unitMaxStats,
} from "../state/session";
import {
  applyVictory,
  consolationGold,
} from "./progression";

export interface BattleVitalSnapshot {
  unitId: string;
  hp: number;
  mp: number;
  preserveHp?: boolean;
}

export function battleVitalSnapshots(units: ReadonlyArray<{
  defId: string;
  classId?: string;
  side: string;
  hp: number;
  mp: number;
  alive: boolean;
}>): BattleVitalSnapshot[] {
  return units
    .filter((unit) => unit.side === "player")
    .map((unit) => ({
      unitId: unit.defId,
      hp: unit.hp,
      mp: unit.mp,
      preserveHp: !unit.alive && unit.classId === "chongwu",
    }));
}

export class SessionService {
  lastError: string | null = null;
  lastHealing: { itemName: string; amount: number } | null = null;

  constructor(private readonly provider: SessionProvider = sessionProvider) {}

  setChapter(chapterId: number): boolean {
    return this.mutate((session) => {
      if (!CHAPTERS.some((chapter) => chapter.id === chapterId)) return false;
      session.chapterId = chapterId;
      return true;
    });
  }

  /**
   * 穿戴/卸下指定装备实例。instance 为 null 表示卸下该部位。
   * 兼容：传入的 EquipInstance 用 instanceUid 定位；slot 从模板读取。
   */
  equip(slot: EquipSlot, instance: EquipInstance | null, unitId?: string): boolean {
    return this.mutate((session) => {
      const unit = this.heroForSession(session, unitId);
      if (!unit) return false;
      if (instance) {
        const owned = session.equipment.owned.find((entry) => entry.instanceUid === instance.instanceUid);
        const template = owned ? templateById(owned.templateId) : undefined;
        if (!owned || !template || template.slot !== slot) return false;
        const requirementError = instanceRequirementError(
          owned.instanceUid, session.equipment.owned, unit, PLAYER_UNITS[unit.unitId]?.gender,
        );
        if (requirementError) {
          this.lastError = requirementError;
          return false;
        }
        if (session.bag.slots.some((entry) => entry?.instanceUid === owned.instanceUid)) return false;
        const previousUid = session.equipment.equipped[slot];
        if (previousUid && previousUid !== owned.instanceUid
          && !this.returnEquippedToBag(session, previousUid)) {
          this.lastError = "背包已满，无法回收已穿戴装备";
          return false;
        }
        session.equipment.equipped[slot] = owned.instanceUid;
      } else {
        const equippedUid = session.equipment.equipped[slot];
        if (!equippedUid) return false;
        if (!this.returnEquippedToBag(session, equippedUid)) {
          this.lastError = "背包已满，无法卸下装备";
          return false;
        }
        delete session.equipment.equipped[slot];
      }
      return true;
    });
  }

  /** 从背包格穿戴装备（按格内的 instanceUid 定位实例） */
  equipFromBag(index: number, unitId?: string): boolean {
    return this.mutate((session) => {
      const unit = this.heroForSession(session, unitId);
      const slot = session.bag.slots[index];
      const def = slot ? itemById(slot.itemId) : undefined;
      const uid = slot?.instanceUid;
      const item = uid
        ? session.equipment.owned.find((entry) => entry.instanceUid === uid)
        : undefined;
      const template = item ? templateById(item.templateId) : undefined;
      if (!unit || !def || def.kind !== "equipment" || !item || !template
        || slot?.count !== 1) return false;
      const requirementError = instanceRequirementError(
        uid!, session.equipment.owned, unit, PLAYER_UNITS[unit.unitId]?.gender,
      );
      if (requirementError) {
        this.lastError = requirementError;
        return false;
      }
      const previousUid = session.equipment.equipped[template.slot];
      if (previousUid === uid) return false;
      if (!removeFromBag(session.bag.slots, index, 1)) return false;
      if (previousUid && !this.returnEquippedToBag(session, previousUid)) return false;
      session.equipment.equipped[template.slot] = uid!;
      return true;
    });
  }

  /** 把已穿戴装备实例退回背包 */
  private returnEquippedToBag(session: GameSessionState, uid: string): boolean {
    const instance = session.equipment.owned.find((entry) => entry.instanceUid === uid);
    if (!instance) return false;
    return addInstanceToBag(session.bag.slots, instance.templateId, uid);
  }


  /**
   * 从背包按缺口补满血/蓝：低级优先、连续消耗、不足补多少是多少。
   * 返回实际恢复量；不直接修改 target（由调用方钳制）。
   */
  private healFromBag(
    session: GameSessionState,
    target: { hp: number; mp: number; kind: string },
    max: { hp: number; mp: number },
    wantHp: boolean,
    wantMp: boolean,
  ): { healedHp: number; healedMp: number } {
    const candidates = session.bag.slots
      .map((s, idx) => ({ slot: s, idx, def: s ? itemById(s.itemId) : undefined }))
      .filter((e): e is { slot: NonNullable<typeof e.slot>; idx: number; def: NonNullable<typeof e.def> } =>
        Boolean(e.slot && e.def && e.def.kind === "consumable" && e.def.use &&
          ((wantHp && (e.def.use.hp ?? 0) > 0) || (wantMp && (e.def.use.mp ?? 0) > 0)) &&
          (target.kind === "pet" || e.def.id !== "pet_food")))
      .map((e) => ({
        ...e,
        hp: (e.def.use?.hp ?? 0) * (wantHp ? 1 : 0),
        mp: (e.def.use?.mp ?? 0) * (wantMp ? 1 : 0),
      }))
      .sort((a, b) => (a.hp + a.mp) - (b.hp + b.mp));
    let healedHp = 0;
    let healedMp = 0;
    for (const cand of candidates) {
      if (wantHp && target.hp + healedHp >= max.hp && (!wantMp || target.mp + healedMp >= max.mp)) break;
      const usesHp = wantHp && cand.hp > 0 && target.hp + healedHp < max.hp;
      const usesMp = wantMp && cand.mp > 0 && target.mp + healedMp < max.mp;
      if (!usesHp && !usesMp) continue;
      // 固定初始数量：removeFromBag 会递减 cand.slot.count（同一对象引用），
      // 若循环条件直接读 count，n 递增与 count 递减会提前相遇，导致只消耗约一半药品。
      const total = cand.slot.count;
      for (let n = 0; n < total; n++) {
        let used = false;
        if (usesHp && target.hp + healedHp < max.hp) { healedHp += cand.hp; used = true; }
        if (usesMp && target.mp + healedMp < max.mp) { healedMp += cand.mp; used = true; }
        if (!used) break;
        if (!removeFromBag(session.bag.slots, cand.idx, 1)) break;
        if (target.hp + healedHp >= max.hp && (!wantMp || target.mp + healedMp >= max.mp)) break;
      }
    }
    return { healedHp, healedMp };
  }

  /**
   * 使用背包道具。官方规则：右键药品一次补满当前血/蓝，按缺口自动消耗多个药品；
   * 药品不足则补多少是多少；同类药品优先使用低级（恢复量小）的。
   */
  useBagItem(index: number, unitId?: string): boolean {
    const current = this.provider.getCurrent();
    const slot = current?.bag.slots[index];
    const def = slot ? itemById(slot.itemId) : undefined;
    if (def?.kind === "equipment") return this.equipFromBag(index, unitId);
    return this.mutate((session) => {
      const bagSlot = session.bag.slots[index];
      const item = bagSlot ? itemById(bagSlot.itemId) : undefined;
      if (!item || item.kind !== "consumable" || !item.use) return false;
      const hero = this.heroForSession(session, unitId);
      const target = item.id === "pet_food"
        ? session.units.find((entry) => entry.unitId === "xuetuan")
        : hero;
      if (!target || (item.id === "pet_food" && target.kind !== "pet")) return false;
      const hpAmount = item.use.hp ?? 0;
      const mpAmount = item.use.mp ?? 0;
      if (hpAmount <= 0 && mpAmount <= 0) return false;

      const max = unitMaxStats(session, target.unitId);
      // 按被点击药品决定补哪个属性；补血与补法可同时补（若药品两者都提供）
      const wantHp = hpAmount > 0;
      const wantMp = mpAmount > 0;
      if (wantHp && target.hp >= max.hp && !wantMp) return false;
      if (wantMp && target.mp >= max.mp && !wantHp) return false;

      const { healedHp, healedMp } = this.healFromBag(session, target, max, wantHp, wantMp);
      if (healedHp <= 0 && healedMp <= 0) return false;
      target.hp = Math.min(max.hp, target.hp + healedHp);
      target.mp = Math.min(max.mp, target.mp + healedMp);
      return true;
    });
  }

  autoUseHealingItem(unitId: string, stat: "hp" | "mp"): boolean {
    this.lastHealing = null;
    let used: { itemName: string; amount: number } | null = null;
    const success = this.mutate((session) => {
      const target = session.units.find((entry) => entry.unitId === unitId);
      if (!target) return false;
      if (target.hp <= 0) {
        this.lastError = "倒地状态不能使用药品";
        return false;
      }
      const max = unitMaxStats(session, unitId);
      if (target[stat] >= max[stat]) {
        this.lastError = stat === "hp" ? "气血已满" : "法力已满";
        return false;
      }
      const wantHp = stat === "hp";
      const wantMp = stat === "mp";
      const before = target[stat];
      const { healedHp, healedMp } = this.healFromBag(session, target, max, wantHp, wantMp);
      const healed = wantHp ? healedHp : healedMp;
      if (healed <= 0) {
        this.lastError = stat === "hp" ? "背包中没有可用血药" : "背包中没有可用法药";
        return false;
      }
      target.hp = Math.min(max.hp, target.hp + healedHp);
      target.mp = Math.min(max.mp, target.mp + healedMp);
      used = { itemName: stat === "hp" ? "血药" : "法药", amount: target[stat] - before };
      return true;
    });
    if (success) this.lastHealing = used;
    return success;
  }

  restorePetHp(unitId: string): boolean {
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || PLAYER_UNITS[unitId]?.classId !== "chongwu") return false;
      unit.hp = unitMaxStats(session, unitId).hp;
      return true;
    });
  }

  setPetIdle(unitId: string, idle: boolean): boolean {
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || PLAYER_UNITS[unitId]?.classId !== "chongwu") return false;
      unit.idle = idle;
      return true;
    });
  }

  /**
   * 给召唤兽服用内丹道具（官方：ALT+O 召唤兽栏→物品→右键内丹）。
   * 消耗背包指定格的内丹道具实例，把实例身份/等级/经验一并转到召唤兽内丹槽。
   */
  feedNeidanFromBag(unitId: string, bagIndex: number): boolean {
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || unit.kind !== "pet") { this.lastError = "只有召唤兽可以服用内丹"; return false; }
      const slot = session.bag.slots[bagIndex];
      if (!slot || slot.itemId !== "pet_neidan" || !slot.instanceUid) {
        this.lastError = "该道具不是召唤兽内丹"; return false;
      }
      const inst = (session.neidanInstances ?? []).find((e) => e.instanceUid === slot.instanceUid);
      if (!inst) { this.lastError = "内丹实例不存在"; return false; }
      if (!neidanById(inst.templateId)) { this.lastError = "内丹模板不存在"; return false; }
      const list = unit.neidans ?? (unit.neidans = []);
      if (list.length >= MAX_PET_NEIDANS) { this.lastError = `内丹槽已满（最多${MAX_PET_NEIDANS}个）`; return false; }
      if (list.some((n) => n.neidanId === inst.templateId)) { this.lastError = "该内丹已服用"; return false; }
      list.push({
        neidanId: inst.templateId,
        level: Math.max(1, Math.floor(inst.level)),
        exp: Math.max(0, Math.floor(inst.exp)),
        instanceUid: inst.instanceUid,
      });
      // 消耗道具格（内丹独占一格，实例 uid 随内丹转移到宠，不从实例池删除）
      if (!removeFromBag(session.bag.slots, bagIndex, 1)) { this.lastError = "扣除内丹道具失败"; return false; }
      return true;
    });
  }

  /** 卸下内丹：从召唤兽移除并把内丹实例（含 uid/等级/经验）原样返还背包 */
  unequipNeidan(unitId: string, neidanId: string): boolean {
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || unit.kind !== "pet" || !unit.neidans) { this.lastError = "该召唤兽未镶嵌内丹"; return false; }
      const idx = unit.neidans.findIndex((n) => n.neidanId === neidanId);
      if (idx < 0) { this.lastError = "未镶嵌该内丹"; return false; }
      const nd = unit.neidans[idx];
      const empty = session.bag.slots.findIndex((s) => s === null);
      if (empty < 0) { this.lastError = "背包已满，无法卸下内丹"; return false; }
      session.bag.slots[empty] = {
        itemId: "pet_neidan",
        count: 1,
        instanceUid: nd.instanceUid,
      };
      unit.neidans.splice(idx, 1);
      return true;
    });
  }

  /** 新建一枚召唤兽内丹实例（用于发放/奖励） */
  createNeidanInstance(templateId: string, level = 1, exp = 0): NeidanInstance | null {
    if (!neidanById(templateId)) return null;
    const instanceUid = `neidan_${templateId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const inst: NeidanInstance = { instanceUid, templateId, level, exp, source: "drop" };
    this.mutate((session) => {
      (session.neidanInstances ?? (session.neidanInstances = [])).push(inst);
      return true;
    });
    return inst;
  }

  spendAttributePoint(unitId: string, key: AttributeKey): boolean {
    if (!ATTRIBUTE_KEYS.includes(key)) return false;
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || unit.unallocatedPoints < 1) return false;
      unit.attributes[key] += 1;
      unit.unallocatedPoints -= 1;
      return true;
    });
  }

  refundAttributePoint(unitId: string, key: AttributeKey): boolean {
    if (!ATTRIBUTE_KEYS.includes(key)) return false;
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || unit.attributes[key] <= unit.level) return false;
      unit.attributes[key] -= 1;
      unit.unallocatedPoints += 1;
      return true;
    });
  }

  sortBag(): boolean {
    return this.mutate((session) => {
      const totals = new Map<string, number>();
      const equipment: Array<{ itemId: string; instanceUid: string }> = [];
      for (const slot of session.bag.slots) {
        if (!slot) continue;
        if (slot.instanceUid) equipment.push({ itemId: slot.itemId, instanceUid: slot.instanceUid });
        else totals.set(slot.itemId, (totals.get(slot.itemId) ?? 0) + slot.count);
      }
      const sorted = emptyBag();
      for (const [itemId, count] of totals) {
        if (!itemById(itemId) || !addToBag(sorted, itemId, count)) return false;
      }
      for (const entry of equipment) {
        if (!addInstanceToBag(sorted, entry.itemId, entry.instanceUid)) return false;
      }
      session.bag.slots = sorted;
      return true;
    });
  }

  syncBattleBag(bag: Bag): boolean {
    return this.mutate((session) => {
      if (bag.length !== session.bag.capacity) return false;
      session.bag.slots = cloneBag(bag);
      return true;
    });
  }

  syncBattleProgress(
    bag: Bag,
    mastery: SpellMastery,
    vitals?: BattleVitalSnapshot[],
    unitId?: string,
  ): boolean {
    return this.mutate((session) => {
      if (bag.length !== session.bag.capacity) return false;
      const battleUnitId = unitId?.startsWith("p_") ? unitId.slice(2) : unitId;
      const unit = battleUnitId
        ? session.units.find((entry) => entry.unitId === battleUnitId && entry.kind === "hero")
        : this.heroForSession(session);
      if (!unit) return false;
      if (vitals) {
        const seen = new Set<string>();
        for (const vital of vitals) {
          const target = session.units.find((entry) => entry.unitId === vital.unitId);
          if (!target || seen.has(vital.unitId) || (vital.preserveHp && target.kind !== "pet")) return false;
          const max = unitMaxStats(session, vital.unitId);
          if (!Number.isInteger(vital.hp) || !Number.isInteger(vital.mp)
            || vital.hp < 0 || vital.mp < 0 || vital.hp > max.hp || vital.mp > max.mp) return false;
          seen.add(vital.unitId);
        }
        for (const vital of vitals) {
          const target = session.units.find((entry) => entry.unitId === vital.unitId)!;
          if (!vital.preserveHp) target.hp = vital.hp;
          target.mp = vital.mp;
        }
      }
      session.bag.slots = cloneBag(bag);
      unit.spellMastery = { ...mastery };
      return true;
    });
  }

  syncSpellMastery(unitId: string, mastery: SpellMastery): boolean {
    return this.mutate((session) => {
      const unit = session.units.find((entry) => entry.unitId === unitId);
      if (!unit || unit.kind !== "hero") return false;
      unit.spellMastery = { ...mastery };
      return true;
    });
  }

  applyVictory(
    levelId: string,
    type: "normal" | "elite" | "boss",
    stars: number,
    goldOverride?: number,
  ): boolean {
    return this.mutate((session) => {
      applyVictory(session, levelId, type, stars, goldOverride);
      return true;
    });
  }

  applyDefeat(type: "normal" | "elite" | "boss", rounds: number): boolean {
    return this.mutate((session) => {
      session.currencies.silver.amount += consolationGold(type, rounds);
      return true;
    });
  }

  private heroForSession(session: GameSessionState, unitId?: string) {
    const targetId = unitId ?? session.units.find((entry) => entry.kind === "hero")?.unitId;
    return session.units.find((entry) => entry.unitId === targetId && entry.kind === "hero");
  }

  private mutate(operation: (session: GameSessionState) => boolean): boolean {
    this.lastError = null;
    const current = this.provider.getCurrent();
    if (!current) return false;
    const draft = structuredClone(current);
    if (!operation(draft)) return false;
    clampUnitVitals(draft);
    if (!this.provider.commit(draft)) return false;
    this.provider.notifyChanged();
    return true;
  }
}

export const sessionService = new SessionService();
