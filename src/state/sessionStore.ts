/**
 * 角色数据存取 —— 所有数据都来自数据库。
 *
 * GET  /api/roles?accountId=  → 账号下的角色列表
 * POST /api/game  {characterId} → { config, session }
 * PUT  /api/session {characterId, accountId, session} → 保存；accountId 仅建档时传
 */

import type { GameConfig } from "../data/configStore";
import type { GameSessionState } from "./session";

export interface GameData {
  config: GameConfig;
  session: GameSessionState | null;
}

/** 账号下的一条角色摘要（roleId 即 character_id） */
export interface RoleSummary {
  roleId: string;
  heroUnitId: string | null;
  /** 主角模板名称快照（如 剑侠客/玄剑娥） */
  unitName?: string;
  heroName: string;
  level: number;
  chapterId: number;
  updatedAt: string;
}

/** 列出账号下的所有角色（含同种族多角色） */
export async function listRoles(
  accountId: string,
  url = "/api/roles",
): Promise<RoleSummary[]> {
  const res = await fetch(`${url}?accountId=${encodeURIComponent(accountId)}`);
  if (!res.ok) throw new Error(`角色列表接口返回 ${res.status}`);
  const data = (await res.json()) as { roles: RoleSummary[] };
  if (!Array.isArray(data.roles)) throw new Error("角色列表接口结构不合法");
  return data.roles;
}

/** 一次请求拿到全局配置 + 该角色的游戏数据 */
export async function loadGameData(
  characterId: string,
  url = "/api/game",
): Promise<GameData> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characterId }),
  });
  if (!res.ok) throw new Error(`游戏数据接口返回 ${res.status}`);
  const data = (await res.json()) as GameData;
  if (!("session" in data) || !Array.isArray(data.config?.equipTemplates)) {
    throw new Error("游戏数据接口结构不合法");
  }
  return data;
}

/**
 * 保存角色会话。accountId 只在新建角色/账号首档时传，用于确保 user 账号行存在。
 */
export async function saveUserSession(
  characterId: string,
  session: GameSessionState,
  accountId?: string,
  url = "/api/session",
): Promise<void> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characterId, accountId, session }),
  });
  if (!res.ok) throw new Error(`保存会话失败 ${res.status}`);
}
