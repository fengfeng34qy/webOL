/**
 * 装备实例查询 —— 数据来自运行时配置容器。
 */

import { getConfig } from "../configStore";
import type { EquipInstance } from "./types";

/** 兼容导出：当前配置中的实例列表 */
export const MOCK_INSTANCES: ReadonlyArray<EquipInstance> = getConfig().equipInstances;

export function getStarterEquipmentUids(): ReadonlyArray<string> {
  return getConfig().starterEquipmentUids;
}

/** 兼容导出（静态快照） */
export const STARTER_EQUIPMENT_UIDS: ReadonlyArray<string> = getStarterEquipmentUids();

export function instanceByUid(
  instances: ReadonlyArray<EquipInstance>,
  uid: string | undefined,
): EquipInstance | undefined {
  if (!uid) return undefined;
  return instances.find((entry) => entry.instanceUid === uid);
}
