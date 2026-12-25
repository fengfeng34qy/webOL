/**
 * 道具数据 —— 大话西游2 物品栏（24 格/车）简化道具库。
 * 图片依据：docs/reference_inventory_official.jpg（官方客户端物品栏截图）
 * 文字佐证：官网/网易大神提及「一车是24个格子」「点击道具即可出现操作提示，并可选择套装，查看存款等」。
 *
 * 说明：道具名称沿用大话2常见消耗品叫法；具体道具图标为程序化色块示意（非官方贴图），
 * 效果为本项目简化设定，README 已注明。
 */

import { equipmentById, equipmentDescription } from "./equipment";
import { getConfig } from "./configStore";

export type ItemKind = "consumable" | "material" | "quest" | "equipment";

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  /** 程序化图标颜色 */
  color: number;
  /** 使用后效果（仅 consumable） */
  use?: { hp?: number; mp?: number };
  /** 装备道具对应的装备实例。 */
  equipmentId?: string;
  desc: string;
  /** 单格堆叠上限（官方常见 99/20，本项目简化） */
  stack: number;
}

export function itemById(id: string): ItemDef | undefined {
  const item = getConfig().items.find((i) => i.id === id);
  if (item) return item;
  const equipment = equipmentById(id);
  if (!equipment) return undefined;
  return {
    id,
    name: equipment.name,
    kind: "equipment",
    equipmentId: equipment.id,
    color: 0xc9a860,
    desc: equipmentDescription(equipment),
    stack: 1,
  };
}

/**
 * 背包中的一格：道具 id + 数量；空格为 null。
 * 装备实例与召唤兽内丹实例携带 instanceUid 定位各自的实例池；消耗品无此字段。
 */
export type BagSlot = {
  itemId: string;
  count: number;
  displayName?: string;
  instanceUid?: string;
} | null;

/** 背包（24格/车） */
export type Bag = BagSlot[];

export const BAG_SIZE = 24;

export function emptyBag(): Bag {
  return Array.from({ length: BAG_SIZE }, () => null);
}

/** 向背包添加道具（优先堆叠到已有格，再放空格），返回是否成功 */
export function addToBag(bag: Bag, itemId: string, count = 1): boolean {
  const def = itemById(itemId);
  if (!def || count <= 0) return false;
  let left = count;
  for (const slot of bag) {
    if (slot && slot.itemId === itemId && slot.count < def.stack) {
      const add = Math.min(left, def.stack - slot.count);
      slot.count += add;
      left -= add;
      if (left <= 0) return true;
    }
  }
  for (let i = 0; i < bag.length && left > 0; i++) {
    if (!bag[i]) {
      const add = Math.min(left, def.stack);
      bag[i] = { itemId, count: add };
      left -= add;
    }
  }
  return left <= 0;
}

/**
 * 向背包添加一件装备/召唤兽内丹实例（不堆叠，独占一格）。
 * 返回是否成功；背包满时返回 false。
 */
export function addInstanceToBag(bag: Bag, itemId: string, instanceUid: string): boolean {
  const def = itemById(itemId);
  if (!def || (def.kind !== "equipment" && itemId !== "pet_neidan")) return false;
  const empty = bag.findIndex((slot) => slot === null);
  if (empty < 0) return false;
  bag[empty] = { itemId, count: 1, instanceUid };
  return true;
}

/** 从背包移除指定格的数量，返回是否移除成功 */
export function removeFromBag(bag: Bag, index: number, count = 1): boolean {
  const slot = bag[index];
  if (!slot || slot.count < count) return false;
  slot.count -= count;
  if (slot.count <= 0) bag[index] = null;
  return true;
}
