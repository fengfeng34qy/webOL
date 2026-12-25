/** 来源查询 —— 数据来自运行时配置容器。 */

import { getConfig } from "../configStore";
import type { SourceDef, SourceType } from "./types";

export function sourceDef(key: SourceType): SourceDef {
  const found = getConfig().sources.find((entry) => entry.key === key);
  if (found) return found;
  return { key, name: String(key), boundByDefault: false };
}

/** 兼容导出：当前来源映射（静态快照） */
export const SOURCE_DEFS: Readonly<Record<string, SourceDef>> = Object.fromEntries(
  getConfig().sources.map((entry) => [entry.key, entry]),
);
