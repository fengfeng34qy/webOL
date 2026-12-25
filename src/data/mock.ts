/**
 * Mock 数据适配层 —— 纯类型桥接，无任何逻辑。
 *
 * 所有数据都在同目录的 mock.json（纯数据文件，可直接编辑）。
 * 本文件只做一件事：把 JSON 断言成对应类型后导出，让下游拿到严格类型。
 * 新增/修改道具、装备、词条等，只改 mock.json。
 */

import raw from "./mock.json";
import type {
  EquipInstance,
  EquipTemplate,
  SourceDef,
} from "./equip/types";
import type { ItemDef } from "./items";

export const SOURCE_DATA = raw.sources as SourceDef[];
export const EQUIP_TEMPLATE_DATA = raw.equipTemplates as EquipTemplate[];
export const EQUIP_INSTANCE_DATA = raw.equipInstances as EquipInstance[];
export const STARTER_EQUIPMENT_UIDS = raw.starterEquipmentUids as string[];
export const ITEM_DATA = raw.items as ItemDef[];

export const INITIAL_SESSION = {
  silver: raw.initialSession.silver,
  heroLevel: raw.initialSession.heroLevel,
  heroAttributes: raw.initialSession.heroAttributes,
  heroUnallocatedPoints: raw.initialSession.heroUnallocatedPoints,
  petLevel: raw.initialSession.petLevel,
  STARTER_BAG_ITEMS: raw.initialSession.starterBagItems as Array<{ itemId: string; count: number }>,
};
