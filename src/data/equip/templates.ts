/**
 * 装备模板查询 —— 数据来自运行时配置容器（MySQL → Node API → configStore）。
 * 保留导出 EQUIP_TEMPLATES 兼容旧引用，查询走惰性查找以支持运行时切换数据源。
 */

import { getConfig } from "../configStore";
import type { EquipTemplate } from "./types";

/** 兼容导出：当前配置中的模板列表 */
export function getTemplates(): ReadonlyArray<EquipTemplate> {
  return getConfig().equipTemplates;
}

// 兼容旧 import（静态快照，运行时切换后请以 templateById 为准）
export const EQUIP_TEMPLATES: ReadonlyArray<EquipTemplate> = getTemplates();

export function templateById(id: string): EquipTemplate | undefined {
  return getConfig().equipTemplates.find((t) => t.templateId === id);
}
