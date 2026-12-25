/** 会话状态模块入口（对外导出保持原 state/session.ts 一致）。 */
export type { UnitKind, CurrencyCode, UnitProgress, CurrencyBalance, EquipmentState, BagState, GameSessionState } from "./types";
export { createMockSession, createInitialSession, MockSessionSource, type SessionFixtureSource } from "./fixture";
export { validateSession } from "./validate";
export { SessionProvider, sessionProvider } from "./provider";
export {
  sessionHero, silverAmount, cloneBag, equipmentLoadout, unitMaxStats, unitVitals,
  clampUnitVitals, liveSession, neidanBriefOfSlot, type UnitVitals,
} from "./helpers";
