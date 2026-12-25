import type { BattleRng } from "./types";

/** 可复现战斗随机数（带状态存取，供事务回滚）。 */
export function makeRng(seed: number): BattleRng {
  let a = seed >>> 0;
  const rng = (() => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as BattleRng;
  rng.getState = () => a >>> 0;
  rng.setState = (state: number) => { a = state >>> 0; };
  return rng;
}
