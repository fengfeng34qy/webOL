/** 回合选择流程：提交指令、回放状态快照、倒计时、目标选择。 */
import type { BattleScene } from "../BattleScene";
import { TURN_TIMEOUT_SEC } from "./battleDefs";
import { SERIF } from "../../ui/theme";
import { SKILLS, spellMpCost, spellTargetCount } from "../../data/skills";
import { battleVitalSnapshots, sessionService } from "../../systems/sessionService";
import { chineseNumber } from "../../render/battleHud";
import { cloneBag } from "../../state/session";
import { itemById } from "../../data/items";
import { showToast } from "../../render/toast";
import { stepRound } from "../../systems/battle";

export function submitCommands(scene: BattleScene): void {
  if (scene.phase !== "select" || scene.quitting || scene.hasOpenCharacterPanel()) return;
  for (const unit of scene.livingPlayers()) {
    if (!scene.commands[unit.uid]) scene.commands[unit.uid] = { kind: "attack" };
  }
  scene.stopCountdown();
  scene.phase = "play";
  scene.selectedUnitUid = null;
  scene.commandBar?.destroy();
  scene.commandBar = null;
  scene.clearTargeting();
  scene.awaitingTarget = null;

  const bagBeforeRound = cloneBag(scene.battleState.bag);
  const roundBefore = scene.battleState.round;
  const potionsBefore = scene.battleState.potions;
  const rngStateBefore = scene.battleState.rng.getState?.();
  scene.capturePlaybackState();
  const events = stepRound(scene.battleState, scene.commands);
  const hero = scene.battleState.units.find((unit) => unit.side === "player" && unit.classId !== "chongwu");
  const vitals = battleVitalSnapshots(scene.battleState.units);
  if (!hero || !sessionService.syncBattleProgress(scene.battleState.bag, hero.spellMastery, vitals, hero.defId)) {
    scene.battleState.bag = bagBeforeRound;
    scene.battleState.round = roundBefore;
    scene.battleState.potions = potionsBefore;
    scene.battleState.winner = null;
    if (rngStateBefore !== undefined) scene.battleState.rng.setState?.(rngStateBefore);
    scene.battleState.units = [...scene.playbackUnits.values()].map((unit) => ({
      ...unit,
      buffs: unit.buffs.map((buff) => ({ ...buff })),
      statuses: unit.statuses.map((status) => ({ ...status })),
      spellMastery: { ...unit.spellMastery },
      spellCounter: { ...unit.spellCounter },
    }));
    scene.roundText.setText(`第 ${chineseNumber(Math.max(1, roundBefore))} 回合`);
    scene.syncBattleState();
    showToast(scene, "战斗进度同步失败，本回合已回滚", { color: "#e06a5a" });
    scene.beginSelection();
    return;
  }
  scene.allEvents.push(...events);
  scene.battleEvents = events;
  scene.eventIndex = 0;
  scene.applyPlaybackState();
  scene.running = true;
  scene.playNext();
}

export function capturePlaybackState(scene: BattleScene): void {
  scene.playbackUnits = new Map(scene.battleState.units.map((unit) => [unit.uid, {
    ...unit,
    buffs: unit.buffs.map((buff) => ({ ...buff })),
    statuses: unit.statuses.map((status) => ({ ...status })),
    spellMastery: { ...unit.spellMastery },
    spellCounter: { ...unit.spellCounter },
  }]));
}

export function applyPlaybackState(scene: BattleScene): void {
  for (const unit of scene.battleState.units) {
    const view = scene.views.get(unit.uid);
    if (view) view.runtime = scene.playbackUnits.get(unit.uid) ?? unit;
  }
}

export function syncBattleState(scene: BattleScene): void {
  for (const unit of scene.battleState.units) {
    const view = scene.views.get(unit.uid);
    if (!view) continue;
    // 回合结束的统一对齐点：重绑到引擎真值后必须重绘。
    // 状态回合数（混乱/昏睡/封印/buff）由回合驱动，不依赖零碎的 status 事件是否被回放消费——
    // 防御/保护等无 skill 事件的分组可能吞掉回合末 status 事件，这里无条件兜底重绘。
    view.runtime = unit;
    scene.drawBars(view);
  }
}

/** 启动回合倒计时：真实 30 秒，超时为所有未下令单位补普攻。 */
export function startCountdown(scene: BattleScene, remainingMs = TURN_TIMEOUT_SEC * 1000): void {
  if (scene.hasOpenCharacterPanel() || !scene.scene.isActive()) return;
  scene.stopCountdown();
  scene.countdownText = scene.add
    .text(480, 48, "", {
      fontFamily: SERIF,
      fontSize: "15px",
      color: "#e8d9a0",
      backgroundColor: "#0a111bcc",
      padding: { x: 12, y: 0 },
    })
    .setOrigin(0.5)
    .setDepth(70);
  scene.countdownDeadline = Date.now() + remainingMs;
  scene.countdownText.setText(`⏱ ${scene.selectedUnit()?.name ?? "我方"} · 倒计时 ${TURN_TIMEOUT_SEC}s`);
  scene.countdownTimer = window.setInterval(() => {
    if (scene.phase !== "select" || scene.quitting) { scene.stopCountdown(); return; }
    const left = Math.max(0, Math.ceil((scene.countdownDeadline - Date.now()) / 1000));
    if (left <= 0) {
      scene.stopCountdown();
      scene.submitCommands();
    } else {
      scene.countdownText?.setText(`⏱ ${scene.selectedUnit()?.name ?? "我方"} · 倒计时 ${left}s`);
      if (left <= 5) scene.countdownText?.setColor("#ff9a7a");
    }
  }, 200);
}

export function stopCountdown(scene: BattleScene): void {
  if (scene.countdownTimer !== null) {
    clearInterval(scene.countdownTimer);
    scene.countdownTimer = null;
  }
  scene.countdownText?.destroy();
  scene.countdownText = null;
}

export function beginSelection(scene: BattleScene): void {
  if (scene.phase === "end" || scene.quitting) return;
  scene.closeCharacterPanels();
  scene.phase = "select";
  scene.running = false;
  scene.awaitingTarget = null;
  scene.commands = {};
  scene.selectedUnitUid = null;
  scene.stopCountdown();
  scene.clearTargeting();
  for (const unit of scene.livingPlayers()) {
    if (unit.statuses.some((status) => status.kind === "seal" || status.kind === "chaos")) {
      scene.commands[unit.uid] = { kind: "defend" };
    }
  }
  const first = scene.livingPlayers().find((unit) => !scene.commands[unit.uid]);
  if (!first) {
    scene.time.delayedCall(200 / scene.speed(), () => scene.submitCommands());
    return;
  }
  scene.selectUnit(first.uid);
  scene.startCountdown();
}

export function onCommandPick(scene: BattleScene, id: string): void {
  if (scene.phase !== "select" || scene.quitting) return;
  const actor = scene.selectedUnit();
  if (!actor) return;
  const sleeping = actor.statuses.some((status) => status.kind === "sleep");
  if (sleeping && !(itemById(id)?.use?.hp ?? 0)) {
    showToast(scene, "昏睡中只能使用补血道具", { duration: 1200 });
    return;
  }
  if (id === "defend") {
    scene.commitUnitAction({ kind: "defend" });
    return;
  }
  if (id === "protect") {
    if (!scene.livingPlayers().some((unit) => unit.uid !== actor.uid)) {
      showToast(scene, "没有可保护的友方单位", { duration: 1000 });
      return;
    }
    scene.beginTargeting("protect", "player");
    return;
  }
  if (id === "potion") {
    if (scene.battleState.potions > 0 && actor.mp < actor.maxMp) {
      scene.commitUnitAction({ kind: "potion" });
    }
    return;
  }
  const item = itemById(id);
  if (item?.use) {
    scene.beginTargeting(id, "player");
    return;
  }
  if (id === "attack") {
    scene.beginTargeting("attack", "enemy");
    return;
  }
  if (id === "flee") {
    scene.commitUnitAction({ kind: "flee" });
    return;
  }
  const spell = SKILLS[id];
  const learned = scene.spellsForActor(actor).map((entry) => entry.id);
  if (!spell || !learned.includes(id)) {
    showToast(scene, actor.classId === "chongwu" && actor.level < 10 ? "召唤兽10级掌握一阶法术" : "尚未掌握该法术", { duration: 1200 });
    return;
  }
  const cost = spellMpCost(spell, scene.masteryFor(actor, id));
  if (actor.mp < cost) {
    showToast(scene, "法力不足，无法释放", { duration: 1000 });
    return;
  }
  scene.lastSpellByUnit[actor.uid] = id;
  scene.beginTargeting(id, spell.targetRule === "allAllies" ? "player" : "enemy");
}

export function beginTargeting(scene: BattleScene, id: string, side: "enemy" | "player"): void {
  const actor = scene.selectedUnit();
  if (!actor) return;
  scene.clearTargeting();
  scene.awaitingTarget = { id, side };
  scene.commandBar?.setVisible(false);
  const item = itemById(id);
  scene.targetFilter = (view) => {
    if (view.runtime.side !== side || !view.runtime.alive) return false;
    if (id === "protect" && view.runtime.uid === actor.uid) return false;
    if (item?.id === "pet_food" && view.runtime.race !== "beast") return false;
    if (item?.use && !((item.use.hp ?? 0) > 0 && view.runtime.hp < view.runtime.maxHp
      || (item.use.mp ?? 0) > 0 && view.runtime.mp < view.runtime.maxMp)) return false;
    return true;
  };
  const targetSpell = SKILLS[id];
  const targetCount = targetSpell ? spellTargetCount(targetSpell, scene.masteryFor(actor, id)) : 1;
  const prompt = side === "player"
    ? id === "protect" ? "点击友方单位进行保护 · Esc 取消"
      : item?.use ? "点击友方单位使用道具 · Esc 取消"
        : targetCount > 1
          ? `点击主目标施放友方群法（最多${targetCount}个）· Esc 取消`
          : "点击友方目标施法 · Esc 取消"
    : id === "attack" ? "点击攻击目标 · Esc 取消"
      : targetCount > 1
        ? `点击主目标施放群法（其余按速度优先，最多${targetCount}个）· Esc 取消`
        : "点击目标施法 · Esc 取消";
  showToast(scene, prompt, { duration: 1400 });
  scene.targetEscHandler = (event: KeyboardEvent) => {
    if (event.key === "Escape" && scene.awaitingTarget) scene.cancelTargeting();
  };
  scene.input.keyboard?.on("keydown-ESC", scene.targetEscHandler);
}

/** 提交选中的目标；延迟一帧下发指令，避免与当前点击链重入 */
export function commitTarget(scene: BattleScene, picked: string): void {
  const id = scene.awaitingTarget?.id;
  if (!id) return;
  const item = itemById(id);
  scene.clearTargeting();
  scene.awaitingTarget = null;
  const generation = scene.targetGeneration;
  scene.time.delayedCall(0, () => {
    if (generation !== scene.targetGeneration) return;
    if (id === "attack") scene.commitUnitAction({ kind: "attack", targetUid: picked });
    else if (id === "protect") scene.commitUnitAction({ kind: "protect", targetUid: picked });
    else if (item?.use) scene.commitUnitAction({ kind: "item", itemId: id, targetUid: picked });
    else scene.commitUnitAction({ kind: "skill", skillId: id, targetUid: picked });
  });
}

export function cancelTargeting(scene: BattleScene): void {
  scene.awaitingTarget = null;
  scene.clearTargeting();
  scene.commandBar?.setVisible(true);
}

export function clearTargeting(scene: BattleScene): void {
  scene.targetGeneration += 1;
  scene.targetFilter = null;
  if (scene.targetEscHandler) scene.input.keyboard?.off("keydown-ESC", scene.targetEscHandler);
  scene.targetEscHandler = null;
}
