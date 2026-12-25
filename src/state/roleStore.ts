/**
 * 角色存档管理 —— 账号与角色分离。
 *
 * 账号 id 即设备 id（device-xxx），持久化在 localStorage。
 * 每个角色是一份独立存档，存档 id = 账号 id（首个角色）或 账号id:r2、:r3…
 * 这样无需改数据库表结构：每个存档仍是 user 表里的一行，现有数据天然兼容。
 */
import { getUserId } from "../data/configStore";

const ROLE_ID_KEY = "xiantu.role.id";

/** 账号 id：与设备绑定，稳定不变 */
export function getAccountId(): string {
  return getUserId();
}

/** 当前角色存档 id；未设置时返回 null，由调用方决定默认角色 */
export function getCurrentRoleId(): string | null {
  try {
    return localStorage.getItem(ROLE_ID_KEY);
  } catch {
    return null;
  }
}

/** 设置当前角色存档 id，下次启动继续该角色 */
export function setCurrentRoleId(roleId: string): void {
  try {
    localStorage.setItem(ROLE_ID_KEY, roleId);
  } catch {
    // 隐私模式下 localStorage 可能不可用，仅影响"记住上次角色"
  }
}

/** 首个角色用账号 id 本身；后续角色用 账号id:r2、:r3… 递增 */
export function nextRoleId(accountId: string, existingRoleIds: string[]): string {
  const used = new Set(existingRoleIds);
  if (!used.has(accountId)) return accountId;
  for (let n = 2; ; n += 1) {
    const candidate = `${accountId}:r${n}`;
    if (!used.has(candidate)) return candidate;
  }
}
