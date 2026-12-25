/**
 * 12 个装备部位定义 —— 按大话西游2官方客户端装备栏顺序（行优先）。
 * 左：披风/头盔、武器/衣服、挂件/鞋子；右：面具/项链、左戒指/右戒指、腰带/护身符。
 */

import type { EquipSlot, EquipSlotDef } from "./types";

export const EQUIP_SLOTS: ReadonlyArray<EquipSlotDef> = [
  { slot: "cloak", name: "披风", side: "left", row: 0 },
  { slot: "helm", name: "头盔", side: "left", row: 0 },
  { slot: "weapon", name: "武器", side: "left", row: 1 },
  { slot: "armor", name: "衣服", side: "left", row: 1 },
  { slot: "trinket", name: "挂件", side: "left", row: 2 },
  { slot: "shoes", name: "鞋子", side: "left", row: 2 },
  { slot: "mask", name: "面具", side: "right", row: 0 },
  { slot: "necklace", name: "项链", side: "right", row: 0 },
  { slot: "lring", name: "左戒指", side: "right", row: 1 },
  { slot: "rring", name: "右戒指", side: "right", row: 1 },
  { slot: "belt", name: "腰带", side: "right", row: 2 },
  { slot: "amulet", name: "护身符", side: "right", row: 2 },
];

export const EQUIP_SLOT_NAME: Record<EquipSlot, string> = Object.fromEntries(
  EQUIP_SLOTS.map((s) => [s.slot, s.name]),
) as Record<EquipSlot, string>;
