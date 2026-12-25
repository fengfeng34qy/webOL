/** 战斗纯逻辑引擎对外入口（保持原 systems/battle 导出集合不变）。 */
export type {
  Side, UnitRuntime, Buff, BattleEvent, BattleSetup, PlayerSlot, EnemySlot, EnemyTemplate,
  BattleResult, EnemyCatalog, BattleRng, PlayerAction, BattleCommands, BattleState,
} from "./types";
export { makeRng } from "./rng";
export { buildUnits, spellMasteryValue, playerHeroUid, createBattleState } from "./units";
export {
  CLASS_SPELL_VERIFICATION, fiveElementMultiplier, strongCounterMultiplier,
  resolveMagicDamage, type MagicDamageInput,
} from "./formulas";
export { stepRound, simulateBattle } from "./round";
