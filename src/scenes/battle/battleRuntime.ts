import Phaser from "phaser";
/** 战斗场景运行时辅助：血条/铭牌刷新、倍速与延迟、特效配置读取。 */
import type { BattleScene } from "../BattleScene";
import { BUFF_LABELS, CLASS_PROFILE, CONTROL_LABELS, FxProfile, SKILL_PROFILE, UnitView, YAO_PROFILE } from "./battleDefs";
import type { ClassId } from "../../data/units";
import type { CombatantHud } from "../../render/battleHud";
import { NEIDAN_ARRAY_KEYS } from "../../render/neidanArrayArt";
import { drawUnitBars } from "../../render/battleHud";

/** 每回合按界别轮换召唤兽脚下内丹法阵（官方：多内丹光环轮流展现） */
export function rotateNeidanArrays(scene: BattleScene, round: number): void {
  for (const view of scene.views.values()) {
    const arr = view.neidanArray;
    if (!arr) continue;
    const realms = view.runtime.neidanRealms;
    if (!realms.length) continue;
    const realm = realms[((round - 1) % realms.length + realms.length) % realms.length];
    const key = NEIDAN_ARRAY_KEYS[realm];
    if (key && scene.textures.exists(key)) {
      arr.setTexture(key);
      // 旋转体沿用同一 tween，纹路切换不影响流转
      // 轻微脉冲提示切换
      scene.tweens.add({ targets: arr, alpha: { from: 1, to: 0.9 }, duration: 420, ease: "Sine.easeOut" });
    }
  }
}

export function refreshBattleHud(scene: BattleScene): void {
  const update = (hud: CombatantHud | null, pet: boolean): void => {
    if (!hud) return;
    const runtime = [...scene.views.values()].find((view) =>
      view.runtime.side === "player" && (view.runtime.classId === "chongwu") === pet,
    )?.runtime;
    if (!runtime) return;
    const progress = scene.session.units.find((unit) => unit.unitId === runtime.defId);
    const restored = pet && scene.restoredPetIds.has(runtime.defId);
    hud.update({
      hp: restored ? progress!.hp : runtime.hp,
      maxHp: runtime.maxHp,
      mp: runtime.mp,
      maxMp: runtime.maxMp,
      alive: runtime.alive || restored,
    });
  };
  update(scene.petHud, true);
  update(scene.heroHud, false);
}

export function refreshTeamPlates(scene: BattleScene, activeUid = scene.selectedUnitUid): void {
  for (const view of scene.views.values()) {
    if (view.runtime.side !== "player") continue;
    const active = view.runtime.uid === activeUid && view.runtime.alive;
    view.nameText.setColor(active ? "#ffe9a0" : scene.commands[view.runtime.uid] ? "#8fc79a" : "#d6e0ea");
  }
}

export function drawBars(scene: BattleScene, v: UnitView): void {
  const { runtime } = v;
  const labels = [
    ...runtime.statuses.map((status) => `${CONTROL_LABELS[status.kind]} ${status.duration}`),
    ...runtime.buffs.filter((buff) => buff.duration > 0).map((buff) =>
      `${BUFF_LABELS[buff.stat]}${buff.value >= 0 ? "+" : ""}${buff.value}% ${buff.duration}`,
    ),
  ];
  v.statusText.setText(labels.join(" · "));
  v.statusText.setColor(runtime.statuses.some((status) => status.kind === "seal") ? "#e8d9a0" : "#d8b8ff");
  const hpPct = Phaser.Math.Clamp(runtime.hp / runtime.maxHp, 0, 1);
  const mpPct = runtime.maxMp > 0 ? Phaser.Math.Clamp(runtime.mp / runtime.maxMp, 0, 1) : 0;
  drawUnitBars(v.hpBar, {
    hpPct,
    ghostPct: Math.max(hpPct, v.ghostPct),
    mpPct,
    side: runtime.side,
  });
  scene.refreshBattleHud();
}

/** 先保留旧血量为残影，再让残影追上真实血量。 */
export function trailHp(scene: BattleScene, v: UnitView, beforePct: number): void {
  v.ghostTw?.remove();
  v.ghostPct = beforePct;
  scene.drawBars(v);
  const hpPct = Phaser.Math.Clamp(v.runtime.hp / v.runtime.maxHp, 0, 1);
  v.ghostTw = scene.tweens.add({
    targets: v,
    ghostPct: hpPct,
    duration: 420 / scene.speed(),
    ease: "Cubic.easeOut",
    onUpdate: () => scene.drawBars(v),
    onComplete: () => {
      v.ghostPct = hpPct;
      scene.drawBars(v);
    },
  });
}

export function speed(_scene: BattleScene): number {
  return 1;
}

export function delay(scene: BattleScene, ms: number): Promise<void> {
  return new Promise((resolve) => {
    scene.time.delayedCall(ms / scene.speed(), () => resolve());
  });
}

/** 微顿帧：短暂冻结补间动画（不冻结计时器），强化打击顿挫感 */
export async function hitStop(scene: BattleScene, ms: number): Promise<void> {
  if (ms <= 0) return;
  scene.tweens.timeScale = 0.06;
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms / scene.speed());
  });
  scene.tweens.timeScale = 1;
}

export function profileFor(_scene: BattleScene, skillId: string, classId?: ClassId): FxProfile {
  return SKILL_PROFILE[skillId] ?? (classId ? CLASS_PROFILE[classId] : YAO_PROFILE);
}
