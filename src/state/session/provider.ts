/** 会话 Provider：内存单例、订阅通知、换族/重置逻辑。 */
import { validateSession } from "./validate";
import { MockSessionSource, SessionFixtureSource, createMockSession } from "./fixture";
import { GameSessionState } from "./types";
import type { HeroRace } from "../../data/units";
import { heroUnitById, heroUnitForRace } from "../../data/units";
const LEGACY_SAVE_KEYS = ["xiantu.save.v1", "xiantu.save.v1.bak"] as const;

export class SessionProvider {
  private current: GameSessionState | null = null;
  private listeners = new Set<() => void>();
  private legacyStorageCleared = false;

  constructor(private readonly source: SessionFixtureSource = new MockSessionSource()) {}

  start(scenarioId = "new-game"): GameSessionState {
    if (this.current) return this.current;
    this.clearLegacyStorageOnce();
    this.current = this.createSession(scenarioId);
    this.persistCurrent();
    this.notifyChanged();
    return this.current;
  }

  reset(scenarioId = "new-game"): GameSessionState {
    this.clearLegacyStorageOnce();
    this.current = this.createSession(scenarioId);
    this.persistCurrent();
    this.notifyChanged();
    return this.current;
  }

  selectHero(race: HeroRace, unitId = heroUnitForRace(race).id, name?: string): GameSessionState {
    const current = this.current ?? this.start();
    const definition = heroUnitById(unitId);
    if (!definition || definition.heroRace !== race || definition.classId === "chongwu") {
      throw new Error(`所选角色与职业不符: ${race}/${unitId}`);
    }
    const currentHero = current.units.find((unit) => unit.kind === "hero");
    const selectedName = name?.trim()
      || (currentHero?.unitId === unitId ? currentHero.name : undefined)
      || definition.name;
    if (currentHero?.unitId === unitId && currentHero.name === selectedName) return current;
    const next = createMockSession(current.scenarioId, race, unitId, selectedName);
    const errors = validateSession(next);
    if (errors.length > 0) throw new Error(`切换主角失败: ${errors.join("; ")}`);
    this.clearLegacyStorageOnce();
    this.current = next;
    this.persistCurrent();
    this.notifyChanged();
    return next;
  }

  /**
   * 注入一个已存在的用户会话（从数据库加载）。必须在 start() 之前调用。
   * 用于按 userId 隔离的用户数据：注入后 start() 直接返回这份会话。
   */
  adoptSession(session: GameSessionState): void {
    const errors = validateSession(session);
    if (errors.length > 0) throw new Error(`注入会话无效: ${errors.join("; ")}`);
    this.current = session;
  }

  /** 会话提交钩子：每次 commit 成功后调用，用于把数据写回数据库 */
  private commitHook: ((session: GameSessionState) => void) | null = null;
  setCommitHook(hook: ((session: GameSessionState) => void) | null): void {
    this.commitHook = hook;
  }

  commit(next: GameSessionState): boolean {
    if (!this.current || validateSession(next).length > 0) return false;
    Object.assign(this.current, next);
    this.persistCurrent();
    return true;
  }

  /** 当前会话有变更时触发写回钩子 */
  private persistCurrent(): void {
    if (this.current) this.commitHook?.(this.current);
  }

  private createSession(scenarioId: string): GameSessionState {
    const session = this.source.create(scenarioId);
    const errors = validateSession(session);
    if (errors.length > 0) throw new Error(`会话数据无效: ${errors.join("; ")}`);
    return session;
  }

  getCurrent(): GameSessionState | null {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notifyChanged(): void {
    for (const listener of this.listeners) listener();
  }

  private clearLegacyStorageOnce(): void {
    if (this.legacyStorageCleared) return;
    this.legacyStorageCleared = true;
    try {
      for (const key of LEGACY_SAVE_KEYS) localStorage.removeItem(key);
    } catch {
      return;
    }
  }
}

export const sessionProvider = new SessionProvider();
