/** 战斗场景初始化：引擎入参构建、双方视图装配、输入绑定、HUD 与开场演出。 */
import Phaser from "phaser";
import type { BattleScene } from "../BattleScene";
import { unitAvatarKey, unitPortraitKey } from "../../render/standee";
import { CLASSES, HERO_ELEMENTS, HERO_RESISTANCES, PLAYER_UNITS, expToNext } from "../../data/units";
import type { UnitRuntime } from "../../systems/battle";
import { showToast } from "../../render/toast";
import { preloadSpellCastSounds } from "../../audio/spellSounds";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../../render/quality";
import { addHudBands, makeChapterTag, makeCombatantHud, makeRoundMedallion } from "../../render/battleHud";
import { equipmentLoadout } from "../../state/session";
import { enemyForLevel } from "../../data/chapters";
import { aggregateNeidans } from "../../data/neidans";
import { createBattleState } from "../../systems/battle";
import { ENEMY_ORIGIN, PLAYER_ORIGIN, gridPosition } from "./battleDefs";
import type { LevelDef } from "../../data/chapters";
import type { FormationSlot } from "../../state/formation";
import type { EnemyCatalog, PlayerSlot } from "../../systems/battle";

export function buildBattleEngine(scene: BattleScene, level: LevelDef): { activeFormation: FormationSlot[]; players: PlayerSlot[]; enemies: Array<{ unitId: string; row: number; col: number }>; catalog: EnemyCatalog; seed: number } {
  // ---- 构建引擎入参 ----
  const equip = equipmentLoadout(scene.session);
  // 待机召唤兽不参与战斗
  const activeFormation = scene.formation.filter((slot) => {
    const def = PLAYER_UNITS[slot.unitId];
    if (def?.classId === "chongwu") {
      return scene.session.units.find((u) => u.unitId === slot.unitId)?.idle !== true;
    }
    return true;
  });
  scene.activePlayerCount = activeFormation.length;
  const players = activeFormation.map((slot) => {
    const progress = scene.session.units.find((u) => u.unitId === slot.unitId);
    return {
      unitId: slot.unitId,
      name: progress?.name,
      level: progress?.level ?? 0,
      attributes: progress?.attributes,
      spellMastery: progress?.spellMastery,
      hp: progress?.hp,
      mp: progress?.mp,
      row: slot.row,
      col: slot.col,
      equip,
      neidans: progress?.neidans,
    };
  });
  const enemies = level.enemies.map((e) => ({
    unitId: e.unitId,
    row: e.row,
    col: e.col,
  }));

  const catalog: EnemyCatalog = {
    get: (id) => enemyForLevel(level, id),
  };

  const seed = (Date.now() ^ (level.id.charCodeAt(2) << 16)) >>> 0;
  // 每关蓝药补满 3，战斗道具使用会话背包的独立快照
  scene.battleState = createBattleState({ seed, players, enemies, bag: scene.session.bag.slots, potions: 3 }, catalog);
  scene.battleEvents = [];
  scene.allEvents = [];
  return { activeFormation, players, enemies, catalog, seed };
}

export function spawnPlayerViews(scene: BattleScene, activeFormation: FormationSlot[]): void {
  // ---- 渲染单位（大话2 两列斜阵） ----
  // 人物与召唤兽各自按上阵顺序编号，同一编号占相同 slot → 两列并排一一对应
  const heroList = activeFormation.filter((s) => PLAYER_UNITS[s.unitId]?.classId !== "chongwu");
  const petList = activeFormation.filter((s) => PLAYER_UNITS[s.unitId]?.classId === "chongwu");
  for (const [pi, slot] of activeFormation.entries()) {
    const def = PLAYER_UNITS[slot.unitId];
    const progress = scene.session.units.find((unit) => unit.unitId === slot.unitId);
    const cls = CLASSES[def.classId!];
    const isPet = def.classId === "chongwu";
    const idxInGroup = isPet ? petList.indexOf(slot) : heroList.indexOf(slot);
    // slot 铺开顺序：先中间(2)，再前(3)、后(1)、最前(4)、最后(0)
    const slotOrder = [2, 3, 1, 4, 0];
    const gridSlot = slotOrder[Math.min(idxInGroup, 4)];
    // 内丹汇总为纯函数：一次算完供技能与法阵两处使用
    const ndAgg = aggregateNeidans(progress?.neidans);
    const rt: UnitRuntime = {
      uid: `p_${slot.unitId}`,
      defId: slot.unitId,
      name: progress?.name?.trim() || def.name,
      side: "player",
      classId: def.classId,
      level: 0,
      row: slot.row,
      col: slot.col,
      hp: 1,
      maxHp: 1,
      atk: 0,
      def: 0,
      spd: 0,
      crit: 0,
      dodge: 0,
      hit: 0,
      mp: 0,
      maxMp: 0,
      element: cls.element,
      race: cls.race,
      elements: { ...HERO_ELEMENTS },
      spellMastery: {},
      spellIgnore: 0,
      spellPower: 0,
      spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
      spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...HERO_RESISTANCES },
      rage: 0,
      attackSkillId: "attack",
      buffs: [],
      statuses: [],
      empowerHitTurns: 0,
      alive: true,
      neidanSkills: isPet ? ndAgg.skills : {},
      neidanRealms: isPet ? ndAgg.realms : [],
    };
    // HP 等显示值由 syncInitialStats 从引擎 buildUnits 同步
    scene.views.set(rt.uid, scene.createView(rt, cls.color, PLAYER_ORIGIN, slot.row, slot.col, false, 1, pi, activeFormation.length, gridPosition(false, isPet, gridSlot)));
  }
}

export function spawnEnemyViews(scene: BattleScene, level: LevelDef): void {
  for (const [ei, spawn] of level.enemies.entries()) {
    const def = enemyForLevel(level, spawn.unitId)!;
    const rt: UnitRuntime = {
      uid: `e_${spawn.unitId}_${spawn.row}${spawn.col}`,
      defId: spawn.unitId,
      name: def.name,
      side: "enemy",
      level: 0,
      row: spawn.row,
      col: spawn.col,
      hp: def.stats.hp,
      maxHp: def.stats.hp,
      atk: def.stats.atk,
      def: def.stats.def,
      spd: def.stats.spd,
      crit: def.crit ?? 0.05,
      dodge: def.dodge ?? 0.03,
      hit: def.hit ?? 0.9,
      mp: def.mp ?? 60,
      maxMp: def.mp ?? 60,
      element: def.element ?? "wood",
      race: "yao",
      elements: { metal: 0, wood: 0, water: 0, fire: 0, earth: 0, [def.element ?? "wood"]: 100 },
      spellMastery: {},
      spellIgnore: 0,
      spellPower: 0,
      spellPowerBySchool: { fire: 0, water: 0, thunder: 0, wind: 0 },
      spellIgnoreBySchool: { fire: 0, water: 0, thunder: 0, wind: 0, chaos: 0, ice: 0, sleep: 0, poison: 0 },
      spellDamage: 0,
      spellDefense: 0,
      spellCounter: {},
      spellFrenzy: 0,
      spellFrenzyDegree: 0.5,
      resistances: { ...def.resistances },
      rage: 0,
      isYaoguai: true,
      attackSkillId: def.attackSkillId ?? "attack",
      ultimateSkillId: def.ultimateSkillId,
      buffs: [],
      statuses: [],
      empowerHitTurns: 0,
      alive: true,
      neidanSkills: {},
      neidanRealms: [],
    };
    // 敌方两列：前 5 个在人物列(靠左)，第 6~10 个在第二列(靠中央)；各列按 30° 斜排
    const secondColumn = ei >= 5;
    const idxInCol = secondColumn ? ei - 5 : ei;
    const enemySlot = [2, 3, 1, 4, 0][Math.min(idxInCol, 4)];
    scene.views.set(
      rt.uid,
      scene.createView(rt, 0xb04a4a, ENEMY_ORIGIN, spawn.row, spawn.col, true, def.scale ?? 1, ei, level.enemies.length, gridPosition(true, secondColumn, enemySlot)),
    );
  }
}

export function bindBattlePointer(scene: BattleScene): void {
  const battlefieldClickZone = scene.add
    .zone(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
    .setOrigin(0)
    .setInteractive()
    .setDepth(54);
  battlefieldClickZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    if (pointer.rightButtonDown() || scene.phase !== "select" || scene.quitting
      || scene.hasOpenCharacterPanel()) return;
    // 选目标阶段与快捷普攻共用形象区域判定，避免固定大矩形提前命中
    if (scene.awaitingTarget) {
      const picked = scene.viewAtPointer(pointer, scene.targetFilter ?? undefined);
      if (picked) scene.commitTarget(picked.runtime.uid);
      return;
    }
    const view = scene.viewAtPointer(pointer);
    if (!view || view.runtime.uid === scene.selectedUnitUid) return;
    const actor = scene.selectedUnit();
    if (!actor) return;
    const control = actor.statuses.find((status) => status.duration > 0);
    if (control?.kind === "sleep") {
      showToast(scene, "昏睡中只能使用补血道具", { duration: 1200 });
      return;
    }
    if (control) {
      showToast(scene, control.kind === "chaos" ? "混乱中无法接受指令，将随机攻击其他单位" : "封印中无法行动", { duration: 1200 });
      return;
    }
    scene.commitUnitAction({ kind: "attack", targetUid: view.runtime.uid });
  });
  battlefieldClickZone.on("pointermove", (pointer: Phaser.Input.Pointer) => {
    const filter = scene.awaitingTarget ? (scene.targetFilter ?? undefined) : undefined;
    const clickable = scene.phase === "select" && !scene.quitting && !scene.hasOpenCharacterPanel()
      && scene.viewAtPointer(pointer, filter);
    scene.game.canvas.style.cursor = clickable ? "pointer" : "default";
  });
  battlefieldClickZone.on("pointerout", () => {
    scene.game.canvas.style.cursor = "default";
  });
}

export function setupBattleHud(scene: BattleScene, chapter: { title: string }, level: LevelDef, activeFormation: FormationSlot[]): void {
  // ---- HUD：左侧召唤兽、右侧主角、中央题签与召唤兽下方回合数 ----
  addHudBands(scene);
  makeChapterTag(scene, chapter.title, level.name).setX(388);
  const medallion = makeRoundMedallion(scene, 40, 94);
  scene.roundText = medallion.text;
  scene.roundText.setText("第 一 回合");

  const heroId = activeFormation.find((slot) => PLAYER_UNITS[slot.unitId]?.classId !== "chongwu")?.unitId;
  const petId = activeFormation.find((slot) => PLAYER_UNITS[slot.unitId]?.classId === "chongwu")?.unitId;
  for (const [side, unitId] of [["left", petId], ["right", heroId]] as const) {
    if (!unitId) continue;
    const def = PLAYER_UNITS[unitId];
    const progress = scene.session.units.find((unit) => unit.unitId === unitId);
    const hud = makeCombatantHud(scene, {
      side,
      avatarKey: unitAvatarKey(unitId),
      portraitKey: unitPortraitKey(unitId),
      fallbackChar: def.name.slice(0, 1),
      ringColor: CLASSES[def.classId!].color,
      expPct: progress ? Math.min(1, progress.exp / expToNext(progress.level)) : 0,
    });
    if (side === "left") scene.petHud = hud;
    else scene.heroHud = hud;
    const uid = `p_${unitId}`;
    const switchZone = scene.add
      .zone(side === "left" ? 140 : 820, 32, 58, 58)
      .setInteractive({ useHandCursor: true })
      .setDepth(62);
    switchZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      if (!pointer.leftButtonDown()) return;
      scene.selectUnit(uid);
      scene.openCharacterPanel(unitId);
    });
    switchZone.on("pointerover", () => {
      if (scene.phase === "select" && !scene.awaitingTarget && scene.selectedUnitUid !== uid) {
        scene.game.canvas.style.cursor = "pointer";
      }
    });
    switchZone.on("pointerout", () => {
      scene.game.canvas.style.cursor = "default";
    });
  }
  scene.dim = scene.add
    .image(480, 270, "b_dim")
    .setDisplaySize(960, 540)
    .setDepth(56)
    .setVisible(false);
}

export function bindBattleHotkeys(scene: BattleScene): void {
  // 快捷键：Option/Alt+A 普攻、Option/Alt+D 防御、Option/Alt+S 上次使用的法术、Option/Alt+W 打开法术列表
  // 注：macOS 的 Option 键在浏览器中即为 altKey，故 Alt/Option 共用同一判断
  scene.input.keyboard?.on("keydown-A", (e: KeyboardEvent) => {
    if (e.altKey && !scene.hasOpenCharacterPanel() && scene.phase === "select" && !scene.quitting) {
      e.preventDefault();
      scene.commitUnitAction({ kind: "attack" });
    }
  });
  scene.input.keyboard?.on("keydown-D", (e: KeyboardEvent) => {
    if (e.altKey && !scene.hasOpenCharacterPanel() && scene.phase === "select" && !scene.quitting) {
      e.preventDefault();
      scene.commitUnitAction({ kind: "defend" });
    }
  });
  scene.input.keyboard?.on("keydown-S", (e: KeyboardEvent) => {
    if (e.altKey && !scene.hasOpenCharacterPanel() && scene.phase === "select" && !scene.quitting) {
      e.preventDefault();
      const actor = scene.selectedUnit();
      if (!actor) return;
      const spells = scene.spellsForActor(actor);
      const spellId = scene.lastSpellByUnit[actor.uid] ?? spells[0]?.id;
      if (!spellId) {
        showToast(scene, "召唤兽10级掌握一阶法术", { duration: 1200 });
        return;
      }
      scene.onCommandPick(spellId);
    }
  });
  // Alt/Option+W：打开法术二级列表（先恢复指令窗，确保菜单能弹出）
  scene.input.keyboard?.on("keydown-W", (e: KeyboardEvent) => {
    if (e.altKey && !scene.hasOpenCharacterPanel() && scene.phase === "select" && !scene.quitting) {
      e.preventDefault();
      if (!scene.commandBar) return;
      scene.commandBar.setVisible(true);
      scene.commandBar.openSpellMenu();
    }
  });
}

export function startBattleIntro(scene: BattleScene, chapter: { title: string }, level: LevelDef): void {
  preloadSpellCastSounds();
  scene.cameras.main.fadeIn(420, 4, 8, 14);
  const generation = scene.lifecycleGeneration;
  void scene.playIntro(chapter.title, level.name).then(async () => {
    if (generation !== scene.lifecycleGeneration) return;
    scene.running = true;
    const entries = [...scene.views.values()].map((v, i) =>
      scene.delay(i * 55).then(() => {
        if (generation !== scene.lifecycleGeneration) return;
        if (v.runtime.alive) return v.rig?.enter(v.runtime.side === "player" ? -1 : 1);
        return undefined;
      }),
    );
    await Promise.all(entries);
    if (generation !== scene.lifecycleGeneration) return;
    scene.refreshTeamPlates();
    scene.beginSelection();
  });
}
