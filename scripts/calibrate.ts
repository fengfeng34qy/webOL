/** 每关敌方 HP/ATK 系数二分校准，使自然等级胜率进入目标区间 */
import { CHAPTERS, enemyForLevel, findLevel, type EnemyTemplateDef } from "../src/data/chapters";
import { simulateBattle, type EnemyCatalog } from "../src/systems/battle";
import { DEFAULT_FORMATION } from "../src/state/formation";
import { expToNext } from "../src/data/units";
import { rewardFor } from "../src/systems/progression";

function progressTo(levelIndex: number): number {
  let exp = 0, level = 0, idx = 0;
  for (const ch of CHAPTERS) {
    for (const lv of ch.levels) {
      idx += 1;
      if (idx > levelIndex) break;
      exp += rewardFor(lv.type).exp;
      while (exp >= expToNext(level)) { exp -= expToNext(level); level += 1; }
    }
    if (idx > levelIndex) break;
  }
  return level;
}

const targets: Record<string, [number, number]> = {
  "1-1": [0.9, 1.01],
};

function wrFor(levelId: string, playerLevel: number, hpScale: number, atkScale: number, trials = 40): number {
  let wins = 0;
  for (const ch of CHAPTERS) {
    const level = ch.levels.find((l) => l.id === levelId);
    if (!level) continue;
    for (let i = 0; i < trials; i++) {
      const players = DEFAULT_FORMATION.map((s) => ({
        unitId: s.unitId, level: playerLevel, row: s.row, col: s.col,
        equip: {},
      }));
      const enemies = level.enemies.map((e) => ({ unitId: e.unitId, row: e.row, col: e.col }));
      // 缩放敌方：包一层 catalog
      const lvDef = findLevel(levelId)!.level;
      const scaled: EnemyCatalog = {
        get: (id) => {
          const base = enemyForLevel(lvDef, id) as EnemyTemplateDef;
          if (!base) return undefined;
          return {
            ...base,
            stats: {
              hp: Math.round(base.stats.hp * hpScale),
              atk: Math.max(1, Math.round(base.stats.atk * atkScale)),
              def: base.stats.def,
              spd: base.stats.spd,
            },
          };
        },
      };
      const r = simulateBattle({ seed: 2000 + i * 104729, players, enemies }, scaled);
      if (r.winner === "player") wins += 1;
    }
    return wins / trials;
  }
  return -1;
}

let idx = 0;
const results: Array<{ id: string; hp: number; atk: number; wr: number }> = [];
for (const ch of CHAPTERS) {
  for (const lv of ch.levels) {
    idx += 1;
    const pl = progressTo(idx - 1);
    const [lo, hi] = targets[lv.id] ?? [0.6, 0.8];
    const mid = (lo + hi) / 2;

    // 先只搜 HP（atkScale=1）
    let hpLo = 0.4, hpHi = 4.0, hp = 1;
    for (let it = 0; it < 12; it++) {
      hp = (hpLo + hpHi) / 2;
      const w = wrFor(lv.id, pl, hp, 1);
      if (w > mid) hpLo = hp; else hpHi = hp; // HP↑ → 胜率↓
    }
    let wr = wrFor(lv.id, pl, hp, 1, 50);
    let atk = 1;
    // HP 拉不动时（太难：hp=0.4 仍太低）→ 降攻击
    if (wr < lo) {
      let aLo = 0.3, aHi = 1.0;
      atk = 0.6;
      for (let it = 0; it < 10; it++) {
        atk = (aLo + aHi) / 2;
        const w = wrFor(lv.id, pl, hp, atk);
        if (w < mid) aHi = atk; else aLo = atk; // atk↑ → 胜率↓
      }
      wr = wrFor(lv.id, pl, hp, atk, 50);
    }
    results.push({ id: lv.id, hp: +hp.toFixed(2), atk: +atk.toFixed(2), wr: +wr.toFixed(2) });
    console.log(`${lv.id} Lv${pl}  hp×${hp.toFixed(2)} atk×${atk.toFixed(2)}  → wr=${(wr*100).toFixed(0)}%  target=${(lo*100)}-${(hi*100)}%`);
  }
}
console.log("\nJSON:", JSON.stringify(results));
