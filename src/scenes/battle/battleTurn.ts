/** 事件回放推进：playNext 按事件索引逐组播放。 */
import type { BattleScene } from "../BattleScene";
import { audio } from "../../audio/AudioManager";
import type { BattleEvent } from "../../systems/battle";
import { showRoundBanner, chineseNumber } from "../../render/battleHud";

export function playNext(scene: BattleScene): void {
  if (!scene.running) return;
  if (scene.eventIndex >= scene.battleEvents.length) {
    scene.syncBattleState();
    // 一回合回放完毕且未分出胜负 → 回到玩家选择阶段
    if (scene.phase === "play" && !scene.battleState.winner) scene.beginSelection();
    return;
  }

  // 按“回合”分组：turn .. 下一个 turn/end 之间的事件（skill 摘要在组尾，回放时先播）
  const ev = scene.battleEvents[scene.eventIndex];
  if (ev.t === "round") {
    // ev.round 是本回合结算后的序号（stepRound 已 +1），界面应显示"即将进行的下一回合"
    scene.roundText.setText(`第 ${chineseNumber(ev.round + 1)} 回合`);
    audio.play("round");
    scene.rotateNeidanArrays(ev.round);
    scene.eventIndex += 1;
    void showRoundBanner(scene, ev.round, scene.speed()).then(() => scene.playNext());
    return;
  }
  if (ev.t === "end") {
    scene.eventIndex += 1;
    scene.syncBattleState();
    void scene.finishBattle(ev.winner, ev.rounds);
    return;
  }
  if (ev.t === "turn") {
    // 收集本组
    const group: BattleEvent[] = [];
    let i = scene.eventIndex;
    while (i < scene.battleEvents.length) {
      const e = scene.battleEvents[i];
      if (e.t === "turn" || e.t === "round" || e.t === "end") {
        if (e.t !== "turn" || group.length > 0) break;
      }
      group.push(e);
      i += 1;
      if (e.t === "skill") break; // skill 为组尾
    }
    scene.eventIndex = i;
    void scene.playGroup(group).then(() => {
      scene.time.delayedCall(80 / scene.speed(), () => scene.playNext());
    });
    return;
  }
  // 散落事件：回合末回蓝的 mp 事件不隶属任何 turn 组，在这里直接消费
  if (ev.t === "mp") {
    const v = scene.views.get(ev.uid);
    if (v) {
      v.runtime.mp = ev.value;
      v.runtime.maxMp = ev.max;
      scene.drawBars(v);
    }
    scene.eventIndex += 1;
    scene.playNext();
    return;
  }
  // 散落事件：回合末控制状态递减/解除（不隶属任何 turn 组），直接同步 UI 回合数
  if (ev.t === "status") {
    scene.syncStatusEvent(ev);
    scene.eventIndex += 1;
    scene.playNext();
    return;
  }
  // 其余未消费事件直接跳过
  scene.eventIndex += 1;
  scene.playNext();
}
