/** 战斗结算：toResult 写档并回地图提示，finishBattle 处理结束演出与收尾。 */
import type { BattleScene } from "../BattleScene";
import { findLevel } from "../../data/chapters";
import { calcStars, consolationGold, rewardFor } from "../../systems/progression";
import { sessionService } from "../../systems/sessionService";
import { getSpellSeqFx } from "../../render/spellSeqFx";

/** 构造结算数据并跳转结算场景 */
export function toResult(scene: BattleScene, winner: "player" | "enemy", rounds: number, playersAlive?: number): void {
  scene.running = false;
  scene.tweens.timeScale = 1;
  const playersTotal = scene.activePlayerCount;
  const alive =
    playersAlive ??
    [...scene.views.values()].filter((v) => v.runtime.side === "player" && v.runtime.alive).length;

  if (winner === "player") {
    // 胜利：不进结算页，通过会话服务结算后回地图提示
    const found = findLevel(scene.levelId);
    const type = found?.level.type ?? "normal";
    const stars = calcStars(winner, playersTotal, alive, rounds);
    const { gold, exp } = rewardFor(type);
    const goldAward = found?.level.gold ?? gold;
    sessionService.applyVictory(scene.levelId, type, stars, goldAward);
    // 召唤兽同样获得该关经验，toast 分别显示
    const petExp = exp;
    const resultData = { victoryToast: { gold: goldAward, exp, petExp } };
    // 战斗结束不再播战后对话，直接回地图显示奖励提示
    scene.scene.start("StageMap", resultData);
  } else {
    // 失败：发放安慰银两后回地图提示
    const found = findLevel(scene.levelId);
    const type = found?.level.type ?? "normal";
    const consolation = consolationGold(type, rounds);
    sessionService.applyDefeat(type, rounds);
    scene.scene.start("StageMap", {
      defeatToast: { gold: consolation },
    });
  }
}

export async function finishBattle(scene: BattleScene, winner: "player" | "enemy", rounds: number): Promise<void> {
  scene.phase = "end";
  scene.running = false;
  scene.closeCharacterPanels();
  scene.commandBar?.destroy();
  scene.commandBar = null;
  scene.clearTargeting();
  // 全屏法术特效未播完时留驻战场，等其自然结束后再切场景，避免被 shutdown 截断
  const remain = getSpellSeqFx().remainingMs;
  if (remain > 0) await scene.delay(remain + 60);
  // 战斗背包已在提交指令时回写，逃跑不额外发放奖励
  if (scene.fled) {
    // 逃跑成功：提示已在 flee 事件里播完，直接回世界地图（不进结算页、不给奖励）
    scene.scene.start("StageMap", {});
    return;
  }
  scene.toResult(winner, rounds);
}
