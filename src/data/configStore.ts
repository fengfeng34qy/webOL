/**
 * 运行时配置容器 —— 游戏配置的唯一内存来源。
 *
 * 所有游戏内容（装备模板/词条/来源/道具/装备种子）都从数据库经 /api/game 加载，
 * 由 main.ts 调 applyConfig() 注入。mock.json 仅作构建期降级副本（API 不可用时），
 * 正常运行时不生效。所有查询函数从这里同步读取，接口签名不变。
 */

import raw from "./mock.json";
import type { EquipInstance, EquipTemplate, SourceDef } from "./equip/types";
import type { ItemDef } from "./items";
import type { NeidanTemplate } from "./neidans";

const USER_ID_KEY = "xiantu.user.id";

/** 当前用户标识：本地生成并持久化，同一浏览器稳定；接账号系统时换成登录用户 id */
function resolveLocalUserId(): string {
  try {
    const saved = localStorage.getItem(USER_ID_KEY);
    if (saved) return saved;
    const id = `device-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    localStorage.setItem(USER_ID_KEY, id);
    return id;
  } catch {
    return "device-local-seed";
  }
}

export const currentUserId = resolveLocalUserId();
export function getUserId(): string {
  return currentUserId;
}

export interface GameConfig {
  sources: SourceDef[];
  equipTemplates: EquipTemplate[];
  equipInstances: EquipInstance[];
  starterEquipmentUids: string[];
  items: ItemDef[];
  /** 内丹模板（DB cfg_neidan_template；降级时用 NEIDAN_SEED） */
  neidanTemplates: NeidanTemplate[];
  initialSession: {
    silver: number;
    heroLevel: number;
    heroAttributes: { constitution: number; spirit: number; strength: number; agility: number };
    heroUnallocatedPoints: number;
    petLevel: number;
    starterBagItems: Array<{ itemId: string; count: number }>;
  };
}

/** 构建期降级副本（仅 API 不可用时生效） */
const SEED_CONFIG: GameConfig = {
  sources: raw.sources as SourceDef[],
  equipTemplates: raw.equipTemplates as EquipTemplate[],
  equipInstances: raw.equipInstances as EquipInstance[],
  starterEquipmentUids: raw.starterEquipmentUids as string[],
  items: raw.items as ItemDef[],
  neidanTemplates: (raw as { neidanTemplates?: NeidanTemplate[] }).neidanTemplates ?? [],
  initialSession: {
    silver: raw.initialSession.silver,
    heroLevel: raw.initialSession.heroLevel,
    heroAttributes: raw.initialSession.heroAttributes,
    heroUnallocatedPoints: raw.initialSession.heroUnallocatedPoints,
    petLevel: raw.initialSession.petLevel,
    starterBagItems: raw.initialSession.starterBagItems as Array<{ itemId: string; count: number }>,
  },
};

/** 当前配置：默认降级副本，DB 加载后由 applyConfig 覆盖 */
let current: GameConfig = SEED_CONFIG;

/** 用数据库返回的配置替换内存数据（由 main.ts 启动时调用） */
export function applyConfig(data: GameConfig): void {
  current = data;
}

/** 同步读取当前配置（供所有查询函数使用） */
export function getConfig(): GameConfig {
  return current;
}

/** 恢复为构建期降级副本（测试用） */
export function resetToSeed(): void {
  current = SEED_CONFIG;
}
