import Phaser from "phaser";
/** 受击表现：命中特效、闪白、飘字、死亡与状态同步。 */
import type { BattleScene } from "../BattleScene";
import { FxProfile, UnitView } from "./battleDefs";
import type { BattleEvent } from "../../systems/battle";
import { SKILLS } from "../../data/skills";
import { sessionService } from "../../systems/sessionService";

/**
 * 同步单个控制状态事件到 UI。
 * - duration>0：回合末递减，仅更新剩余回合数，不飘"解除"
 * - duration=0/省略：状态解除
 * - hasControlApply：本回合该单位该状态有新施加事件，跳过新施加的 status 以免重复
 */
export function syncStatusEvent(scene: BattleScene, event: Extract<BattleEvent, { t: "status" }>, hasControlApply = false): void {
  const view = scene.views.get(event.uid);
  if (!view) return;
  if (hasControlApply && (event.duration ?? 0) > 0) return;
  const index = view.runtime.statuses.findIndex((status) => status.kind === event.kind);
  if (event.duration !== undefined && event.duration > 0) {
    if (index >= 0) view.runtime.statuses[index].duration = event.duration;
    else view.runtime.statuses.push({ kind: event.kind, duration: event.duration });
    scene.drawBars(view);
    return;
  }
  if (index < 0) return;
  view.runtime.statuses.splice(index, 1);
  scene.floatStatus(view, event.kind === "sleep" ? "苏醒" : "状态解除", "#c8ffe8");
  scene.drawBars(view);
}

/** 前摇：重心后撤 + 立绘压缩，蓄力感 */
export async function windup(scene: BattleScene, v: UnitView, dir: number, amount: number): Promise<void> {
  if (v.rig) {
    await v.rig.windup(dir, amount);
    return;
  }
  scene.tweens.add({
    targets: v.root,
    x: v.homeX - dir * (6 + 8 * amount),
    duration: 110 / scene.speed(),
    ease: "Sine.easeOut",
  });
  if (v.standee) {
    const b = v.standee.baseScale;
    scene.tweens.add({
      targets: v.standee.image,
      scaleX: b * (1 + 0.025 * amount),
      scaleY: b * (1 - 0.035 * amount),
      duration: 110 / scene.speed(),
      ease: "Sine.easeOut",
    });
  }
  await scene.delay(110);
}

/** 按职业/技能类型选择命中特效：普攻轻、技能重、绝技最大 */
export function impactFx(scene: BattleScene, 
  victim: UnitView,
  prof: FxProfile,
  o: { dir: number; power: number; ult: boolean; crit: boolean; basic: boolean; ranged: boolean; tier: 0 | 1 | 2; skillId?: string },
): void {
  const x = victim.root.x;
  const y = victim.root.y - 44;
  const fx = scene.fx;

  if (o.skillId && SKILLS[o.skillId]?.classId === "xian") {
    // tianzhudimie 的命中视觉已由 06050 序列帧特效层承担，跳过原 thunderImpact 避免重复
    if (!["jiulongbingfeng", "jiaolongchuhai", "longtengshuijian", "tianzhudimie"].includes(o.skillId)) {
      fx.spellImpact(x, y, o.skillId);
    }
    if (o.crit) fx.impactBurst(x, y, prof.color, 1, true);
    return;
  }
  // 统一的冲击环增强命中层次（普攻也来一个轻量环）
  fx.impactBurst(x, y, prof.color, o.tier, o.crit || o.ult);

  if (o.basic) {
    fx.impact(x, y, prof.color, 0.7);
    if (!o.ranged) {
      fx.slashArc(x - o.dir * 6, y + 4, o.dir > 0 ? 0 : Math.PI, prof.color, {
        radius: 60,
        width: 15,
        arc: 1.05,
        dir: o.dir,
      });
    }
    if (prof.heavy) fx.dust(victim.root.x, victim.root.y, 0x8a8577, 5);
    if (o.crit) fx.critBurst(x, y);
    return;
  }

  switch (prof.kind) {
    case "claw":
      fx.claw(x, y, prof.color);
      fx.impact(x, y, prof.color, o.power * 0.9);
      break;
    case "crack":
      fx.impact(x, y, prof.color, o.power);
      fx.crack(victim.root.x, victim.root.y - 2, 0xcfc3ae, 120 * o.power);
      fx.dust(victim.root.x, victim.root.y, 0x9a8f7d, 12);
      break;
    case "wave":
      fx.impact(x, y, prof.color, o.power);
      fx.wave(x - o.dir * 10, y, o.dir, prof.color, 62 + 38 * o.power);
      break;
    case "pierce":
      fx.impact(x, y, prof.color, o.power * 1.1);
      break;
    default:
      fx.impact(x, y, prof.color, o.power);
      break;
  }

  if (prof.kind !== "claw") {
    fx.slashArc(x - o.dir * 8, y, o.dir > 0 ? 0 : Math.PI, prof.color, {
      radius: 58 + 26 * o.power,
      width: 16 + 9 * o.power,
      dir: o.dir,
      ult: o.ult,
    });
  }
  if (prof.heavy) {
    fx.shockwave(victim.root.x, victim.root.y + 2, prof.color, o.power);
    fx.dust(victim.root.x, victim.root.y, 0x8a8577, 9);
  }
  if (o.crit) fx.critBurst(x, y);
}

export function tweenPos(scene: BattleScene, v: UnitView, x: number, y: number, ms: number): Promise<void> {
  return new Promise((resolve) => {
    scene.tweens.add({
      targets: v.root,
      x,
      y,
      duration: ms / scene.speed(),
      ease: "Power2.out",
      onComplete: () => resolve(),
    });
  });
}

export function flash(scene: BattleScene, v: UnitView, recoil = true): void {
  // 骨骼角色已隐藏原立绘，不能再生成原图片闪白残影
  if (v.standee && !v.rig?.usesDbCast) {
    scene.fx.hitFlash(v.standee.image);
  } else if (v.flashRect && !v.rig?.usesDbCast) {
    v.flashRect.setAlpha(0.85);
    scene.tweens.add({ targets: v.flashRect, alpha: 0, duration: 140 / scene.speed() });
  }
  if (v.rig || !recoil) return;
  const dir = v.runtime.side === "player" ? -10 : 10;
  const ox = v.root.x;
  scene.tweens.add({
    targets: v.root,
    x: ox + dir,
    duration: 60 / scene.speed(),
    yoyo: true,
    ease: "Power1.out",
  });
}

/** 统一掉血飘字：所有单位/技能都走 DOM 顶层层，由 update 按倍速驱动 */
export function floatDamage(scene: BattleScene, v: UnitView, amount: number, crit: boolean): void {
  scene.getDamageFloats().spawn(v.root.x, v.root.y - 40, amount, crit);
}

export function floatHeal(scene: BattleScene, v: UnitView, amount: number): void {
  scene.getDamageFloats().spawnHeal(v.root.x, v.root.y - 40, amount);
}

export function floatStatus(scene: BattleScene, v: UnitView, label: string, color = "#c090e0"): void {
  const t = scene.add
    .text(v.root.x, v.root.y - 60, label, {
      fontSize: "15px",
      color,
      stroke: "#000",
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setDepth(40);
  scene.tweens.add({
    targets: t,
    y: t.y - 30,
    alpha: 0,
    duration: 700 / scene.speed(),
    onComplete: () => t.destroy(),
  });
}

export async function death(scene: BattleScene, v: UnitView): Promise<void> {
  v.runtime.alive = false;
  // 法阵外壳与旋转体一并销毁、停止补间，避免尸体脚下仍流转
  v.neidanTw?.stop();
  v.neidanTw = undefined;
  v.neidanArrayRoot?.destroy();
  v.neidanArrayRoot = null;
  v.neidanArray = null;
  scene.refreshBattleHud();
  scene.refreshTeamPlates();
  const blink = v.root as unknown as { _ultTw?: Phaser.Tweens.Tween };
  if (blink._ultTw) {
    blink._ultTw.stop();
    blink._ultTw.remove();
    blink._ultTw = undefined;
  }
  v.hpBar.setAlpha(0);
  scene.tweens.add({
    targets: [v.hpBar, v.nameText],
    alpha: 0,
    duration: 300 / scene.speed(),
  });
  if (v.rig) {
    await v.rig.die(v.runtime.side === "player" ? -1 : 1);
  } else {
    scene.tweens.add({
      targets: v.root,
      alpha: 0,
      angle: v.runtime.side === "player" ? -70 : 70,
      scale: 0.7,
      duration: 320 / scene.speed(),
    });
  }
  await scene.delay(240);
  if (v.runtime.side === "player" && v.runtime.classId === "chongwu") {
    v.root.setVisible(false);
    if (sessionService.restorePetHp(v.runtime.defId)) scene.restoredPetIds.add(v.runtime.defId);
    scene.refreshBattleHud();
  }
}

/** 战报已移除：保留空实现，避免各处调用点改动 */
export function pushLog(_scene: BattleScene, _msg: string): void {}
