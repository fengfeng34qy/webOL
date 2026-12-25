import Phaser from "phaser";
/** 指令阶段交互：可选法术/道具列表、指令窗重建、选点、属性面板入口。 */
import type { BattleScene } from "../BattleScene";
import { FEET_Y, UnitView } from "./battleDefs";
import type { CommandMenuEntry } from "../../render/battleHud";
import type { HitRect } from "../../render/standee";
import { PLAYER_UNITS } from "../../data/units";
import type { PlayerAction, UnitRuntime } from "../../systems/battle";
import { getDbCastLayer } from "../../render/dbCastLayer";
import { itemById } from "../../data/items";
import { learnedSpellsForUnit, masteryCapForClass, petSpellsForLevel, spellMpCost, spellTargetCount } from "../../data/skills";
import { makeCommandBar } from "../../render/battleHud";
import { openCharacterPanelInk } from "../CharacterPanelInk";
import { standeeHitRect } from "../../render/standee";

export function livingPlayers(scene: BattleScene): UnitRuntime[] {
  return scene.battleState.units.filter((u) => u.side === "player" && u.alive);
}

export function selectedUnit(scene: BattleScene): UnitRuntime | null {
  return scene.battleState.units.find((u) => u.uid === scene.selectedUnitUid && u.alive) ?? null;
}

export function spellsForActor(_scene: BattleScene, actor: UnitRuntime) {
  return actor.classId === "chongwu" ? petSpellsForLevel(actor.level) : learnedSpellsForUnit(actor.defId);
}

export function masteryFor(_scene: BattleScene, actor: UnitRuntime, skillId: string): number {
  if (!actor.classId || actor.classId === "chongwu") return 1;
  return actor.spellMastery[skillId] ?? masteryCapForClass(actor.classId, actor.level);
}

export function spellEntries(scene: BattleScene, actor: UnitRuntime): CommandMenuEntry[] {
  if (actor.classId === "chongwu") {
    return petSpellsForLevel(actor.level).map((spell, index) => ({
      id: spell.id,
      label: spell.name,
      detail: `水系${["一", "二", "三", "四"][index]}阶 · 单体 · ${[10, 30, 50, 70][index]}级掌握 · 耗蓝${spell.mpCost}`,
      disabled: actor.mp < (spell.mpCost ?? 0),
      disabledReason: `法力不足：需要 ${spell.mpCost} 点，当前 ${actor.mp} 点`,
      element: spell.element ?? "water",
      category: "water",
      categoryLabel: "水",
    }));
  }
  return scene.spellsForActor(actor).map((spell) => {
    const mastery = scene.masteryFor(actor, spell.id);
    const cost = spellMpCost(spell, mastery);
    const sleeping = actor.statuses.some((status) => status.kind === "sleep");
    const targetCount = spellTargetCount(spell, mastery);
    const target = spell.targetRule === "allAllies" ? "友方" : targetCount > 1 ? `最多${targetCount}目标` : "单体";
    const duration = spell.controlMaxTurns ? ` · 最高${spell.controlMaxTurns}回合` : "";
    const tier = spell.spellTier ? `${spell.spellTier}阶` : spell.categoryLabel ?? "法术";
    const note = spell.verificationNote ? ` · ${spell.verificationNote}` : spell.controlNote ? ` · ${spell.controlNote}` : "";
    return {
      id: spell.id,
      label: spell.name,
      detail: `${tier} · ${target}${duration} · 熟练${mastery} · 耗蓝${cost}${note}`,
      disabled: sleeping || actor.mp < cost,
      disabledReason: sleeping
        ? "昏睡中不能施法，只能使用补血道具"
        : `法力不足：需要 ${cost} 点，当前 ${actor.mp} 点 · ${spell.verificationNote ?? ""}`,
      element: spell.element ?? (spell.category === "wind" ? "earth" : spell.category === "poison" ? "wood" : "water"),
      category: spell.category,
      categoryLabel: spell.categoryLabel,
    };
  });
}

export function itemEntries(scene: BattleScene, actor: UnitRuntime): Array<{ id: string; label: string; detail: string; disabled: boolean }> {
  const entries: Array<{ id: string; label: string; detail: string; disabled: boolean }> = [];
  const sleeping = actor.statuses.some((status) => status.kind === "sleep");
  entries.push({
    id: "potion",
    label: `蓝药（剩余 ${scene.battleState.potions}）`,
    detail: "占用一回合 · 恢复 40 点法力",
    disabled: sleeping || scene.battleState.potions <= 0 || actor.mp >= actor.maxMp,
  });
  const counts = new Map<string, number>();
  for (const slot of scene.battleState.bag) {
    if (slot) counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.count);
  }
  for (const [itemId, count] of counts) {
    const item = itemById(itemId);
    if (!item?.use) continue;
    const usable = scene.livingPlayers().some((unit) =>
      (!sleeping || (item.use?.hp ?? 0) > 0)
      && (item.id !== "pet_food" || unit.race === "beast")
      && ((item.use?.hp ?? 0) > 0 && unit.hp < unit.maxHp
        || (item.use?.mp ?? 0) > 0 && unit.mp < unit.maxMp),
    );
    entries.push({
      id: item.id,
      label: `${item.name}（${count}）`,
      detail: `${item.desc} · 占用一回合${item.id === "pet_food" ? " · 仅召唤兽" : ""}`,
      disabled: !usable,
    });
  }
  return entries;
}

export function rebuildCommandBar(scene: BattleScene): void {
  const actor = scene.selectedUnit();
  scene.commandBar?.destroy();
  scene.commandBar = null;
  if (!actor) return;
  const isPet = actor.classId === "chongwu";
  scene.commandBar = makeCommandBar(
    scene,
    {
      spell: () => scene.spellEntries(actor),
      item: () => scene.itemEntries(actor),
      spellEmpty: () => actor.classId === "chongwu" && actor.level < 10
        ? "召唤兽10级掌握一阶法术"
        : "暂无已掌握法术",
    },
    (id) => scene.onCommandPick(id),
    55,
  );
  scene.commandBar.setUnitKind(isPet);
  const itemCount = scene.itemEntries(actor).reduce((sum, entry) => {
    if (entry.id === "potion") return sum + scene.battleState.potions;
    return sum + scene.battleState.bag.reduce((count, slot) => count + (slot?.itemId === entry.id ? slot.count : 0), 0);
  }, 0);
  scene.commandBar.setState(itemCount);
  scene.refreshTeamPlates(actor.uid);
}

/** 单位形象区域命中矩形：玄剑娥用骨骼包围盒，其余用立绘 alpha 紧致包围盒 */
export function hitRectOf(_scene: BattleScene, view: UnitView): HitRect {
  const db = view.rig?.usesDbCast ? getDbCastLayer().hitRect() : null;
  if (db) return db;
  return standeeHitRect(view.root.x, view.root.y, FEET_Y, view.standee, view.runtime.defId);
}

/** 按单位形象区域判定指针命中的单位；重叠时取归一化距离最近者 */
export function viewAtPointer(scene: BattleScene, pointer: Phaser.Input.Pointer, filter?: (view: UnitView) => boolean): UnitView | null {
  let nearest: UnitView | null = null;
  let nearestScore = Number.POSITIVE_INFINITY;
  for (const view of scene.views.values()) {
    if (!view.runtime.alive || (filter && !filter(view))) continue;
    const rect = scene.hitRectOf(view);
    const dx = (pointer.worldX - rect.centerX) / rect.halfWidth;
    const dy = (pointer.worldY - rect.centerY) / rect.halfHeight;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
    const score = dx * dx + dy * dy;
    if (score < nearestScore) {
      nearest = view;
      nearestScore = score;
    }
  }
  return nearest;
}

export function openCharacterPanel(scene: BattleScene, unitId: string): void {
  if (scene.phase === "play" || scene.phase === "end" || scene.quitting) return;
  const existing = scene.characterPanels.get(unitId);
  if (existing) {
    existing.bringToFront();
    return;
  }
  if (!PLAYER_UNITS[unitId]) return;
  scene.clearTargeting();
  scene.awaitingTarget = null;
  scene.commandBar?.setVisible(true);
  if (scene.characterPanels.size === 0 && scene.countdownTimer !== null) {
    scene.pausedCountdownRemainingMs = Math.max(0, scene.countdownDeadline - Date.now());
    scene.stopCountdown();
  }
  const panel = openCharacterPanelInk(scene, scene.session, unitId, () => {
    scene.characterPanels.delete(unitId);
    if (scene.characterPanels.size === 0) {
      scene.game.canvas.style.cursor = "default";
      const remainingMs = scene.pausedCountdownRemainingMs;
      scene.pausedCountdownRemainingMs = null;
      if (remainingMs !== null && scene.phase === "select" && !scene.quitting) scene.startCountdown(remainingMs);
    }
  }, true);
  scene.characterPanels.set(unitId, panel);
}

export function hasOpenCharacterPanel(scene: BattleScene): boolean {
  return scene.characterPanels.size > 0;
}

export function closeCharacterPanels(scene: BattleScene): void {
  const panels = [...scene.characterPanels.values()];
  scene.characterPanels.clear();
  scene.pausedCountdownRemainingMs = null;
  panels.forEach((panel) => panel.destroy());
}

export function selectUnit(scene: BattleScene, uid: string): void {
  if (scene.phase !== "select" || scene.quitting || scene.awaitingTarget) return;
  const actor = scene.battleState.units.find((u) => u.uid === uid && u.alive && u.side === "player");
  if (!actor) return;
  scene.selectedUnitUid = uid;
  scene.rebuildCommandBar();
}

export function commitUnitAction(scene: BattleScene, action: PlayerAction): void {
  if (scene.phase !== "select" || scene.quitting || scene.hasOpenCharacterPanel()) return;
  const actor = scene.selectedUnit();
  if (!actor) return;
  scene.commands[actor.uid] = action;
  scene.clearTargeting();
  scene.awaitingTarget = null;
  const next = scene.livingPlayers().find((unit) => !scene.commands[unit.uid]);
  if (next) scene.selectUnit(next.uid);
  else scene.submitCommands();
}
