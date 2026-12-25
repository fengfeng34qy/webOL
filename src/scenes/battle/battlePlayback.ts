import Phaser from "phaser";
/** 事件回放：按序演出技能/普攻/非技能事件（playGroup）。 */
import type { BattleScene } from "../BattleScene";
import { BUFF_LABELS, CONTROL_LABELS, UnitView, voiceFor, weaponFor } from "./battleDefs";
import type { BattleEvent } from "../../systems/battle";
import type { HitMaterial } from "../../audio/combat";
import { SKILLS } from "../../data/skills";
import { SPELL_FX_IMPACT_MS, getSpellSeqFx } from "../../render/spellSeqFx";
import { THREE_FX_IMPACT_MS } from "../../render/threeFx";
import { audio } from "../../audio/AudioManager";
import { SPELL_CAST_SOUND } from "../../audio/spellSounds";
import { materialForUnit } from "../../audio/combat";
import { showToast } from "../../render/toast";
import { showUltBanner } from "../../render/battleHud";

export async function playGroup(scene: BattleScene, group: BattleEvent[]): Promise<void> {
  const skillEv = group.find((e) => e.t === "skill") as
    | Extract<BattleEvent, { t: "skill" }>
    | undefined;
  if (!skillEv) {
    const defend = group.find((e): e is Extract<BattleEvent, { t: "defend" }> => e.t === "defend");
    if (defend) {
      const view = scene.views.get(defend.uid);
      if (view) {
        scene.fx.castAura(view.root.x, view.root.y - 44, 0x8fc79a, 32);
        scene.floatStatus(view, "防御", "#9fd6af");
      }
    }
    const guard = group.find((e): e is Extract<BattleEvent, { t: "guard" }> => e.t === "guard");
    if (guard) {
      const protector = scene.views.get(guard.uid);
      const target = scene.views.get(guard.targetUid);
      if (protector && target) {
        scene.fx.castAura(target.root.x, target.root.y - 44, 0xe8d9a0, 36);
        scene.floatStatus(target, "保护", "#ffe9a0");
      }
    }
    for (const heal of group.filter((e): e is Extract<BattleEvent, { t: "heal" }> => e.t === "heal")) {
      const view = scene.views.get(heal.uid);
      if (!view) continue;
      view.runtime.hp = heal.hpAfter;
      scene.drawBars(view);
      scene.floatHeal(view, heal.amount);
    }
    const flee = group.find((e): e is Extract<BattleEvent, { t: "flee" }> => e.t === "flee");
    if (flee) {
      if (flee.success) scene.fled = true;
      await showToast(scene, flee.success ? "逃跑成功" : "逃跑失败", {
        color: flee.success ? "#cfe8d0" : "#e0b0a0",
        speed: scene.speed(),
        duration: 900,
      });
    }
    const fizzle = group.find((e): e is Extract<BattleEvent, { t: "fizzle" }> => e.t === "fizzle");
    if (fizzle) {
      const message = fizzle.reason === "unlearned"
        ? "尚未掌握该法术！"
        : fizzle.reason === "invalid" ? "法术指令无效！" : "法力不足，无法释放！";
      await showToast(scene, message, {
        color: "#e0b0a0", edgeColor: 0xa8382c, speed: scene.speed(), duration: 1200,
      });
    }
    return;
  }
  const attacker = scene.views.get(skillEv.uid);
  if (!attacker || !attacker.runtime.alive) return;
  scene.refreshTeamPlates(skillEv.uid);

  const classId = attacker.runtime.classId;
  const isBasic = skillEv.skillId === "attack";
  const isSpell = SKILLS[skillEv.skillId]?.damageType === "magic";
  const isUlt = skillEv.ultimate;
  const prof = scene.profileFor(skillEv.skillId, classId);
  // 仙族法修的普攻走施法演出，不用近战动作（避免立绘持法珠却挥刀）
  const isXianCaster = classId === "xian";
  const meleeAnim = (skillEv.animKey === "melee" || skillEv.animKey === "slash") && !isXianCaster;
  const isArrow = skillEv.animKey === "arrow";
  const bowShot = !isXianCaster && isArrow;
  const primaryTarget = skillEv.targetUids
    .map((id) => scene.views.get(id))
    .find((v) => v && v.runtime.alive);
  const dir = primaryTarget
    ? primaryTarget.root.x < attacker.root.x
      ? -1
      : 1
    : attacker.runtime.side === "player"
      ? 1
      : -1;
  const ax = attacker.root.x;
  const ay = attacker.root.y;
  const atkPan = Phaser.Math.Clamp((ax / 960) * 2 - 1, -0.85, 0.85);

  // ---- 绝技演出：全屏压暗 + 墨迹横幅（夸张化） ----
  if (isUlt) {
    audio.ult({ pan: atkPan });
    scene.dim.setVisible(true).setAlpha(0);
    scene.tweens.add({ targets: scene.dim, alpha: 0.9, duration: 180 / scene.speed() });
    scene.fx.screenFlash(prof.color, 0.16);
    scene.fx.castAura(ax + dir * 18, ay - 46, prof.color, 66);
    await showUltBanner(scene, skillEv.skillName, scene.speed());
    scene.tweens.add({ targets: scene.dim, alpha: 0, duration: 220 / scene.speed() });
    scene.time.delayedCall(220 / scene.speed(), () => scene.dim.setVisible(false));
  } else if (!isBasic) {
    scene.fx.skillPop(ax, ay - 98, skillEv.skillName, prof.css);
    scene.fx.castAura(ax + dir * 16, ay - 46, prof.color, 38);
  }

  scene.pushLog(`${attacker.runtime.name} 使用 ${skillEv.skillName}`);

  // ---- 技能起手蓄力光效（普攻、九龙冰封省略：九龙有自己的结印特效） ----
  if (!isBasic && skillEv.skillId !== "jiulongbingfeng") {
    scene.fx.chargeAura(ax, ay, prof.color, isUlt ? 2 : 1);
    await scene.delay(isUlt ? 220 : 120);
  }

  // ---- 前摇：后撤蓄力（重击更明显） ----
  await scene.windup(attacker, dir, isBasic ? 0.6 : 1);

  // 本回合所有伤害目标（供九龙冰封群攻演出使用）
  const damageEvents = group.filter((e): e is Extract<BattleEvent, { t: "damage" }> => e.t === "damage");
  const useBow = bowShot;
  const reach = 58;
  // 弓手弹道坐标提前算好，供动作序列放弦帧发射箭矢使用
  const bowSx = ax + dir * 28;
  const bowSy = ay - 46;
  const bowTx = primaryTarget ? primaryTarget.root.x : ax + dir * 120;
  const bowTy = primaryTarget ? primaryTarget.root.y - 44 : ay - 44;
  let bowFlight: Promise<void> | null = null;
  if (bowShot && primaryTarget) {
    audio.bow({ pan: atkPan, draw: true });
    // 逐帧连贯动画：搭箭→拉弓→满弓→放弦→收势，放弦帧发射箭矢
    await attacker.rig?.playArrowSequence(dir, () => {
      audio.bow({ pan: atkPan, draw: false });
      bowFlight = scene.fx.arrow(bowSx, bowSy, bowTx, bowTy, prof.color);
    });
  } else if (meleeAnim && primaryTarget) {
    const tx = primaryTarget.homeX + (dir > 0 ? -reach : reach);
    attacker.root.setDepth(10 + primaryTarget.runtime.row + 3);
    audio.swing({ heavy: prof.heavy, pan: atkPan, row: attacker.runtime.row });
    void attacker.rig?.strike(dir, prof.heavy ? "heavy" : prof.kind === "claw" ? "pounce" : "slash", 0);
    scene.time.delayedCall(36 / scene.speed(), () => {
      attacker.rig?.weaponArc(
        dir,
        prof.heavy ? "heavy" : prof.kind === "claw" ? "pounce" : "slash",
        prof.color,
        prof.heavy ? 72 : 56,
      );
      // 流畅弧光拖尾：技能/绝技层次更明显
      scene.fx.slashSweep(ax + dir * reach * 0.5, ay - 44, dir, prof.color, isUlt ? 2 : isBasic ? 0 : 1);
    });
    if (prof.kind === "slash" && attacker.standee && !attacker.rig?.usesDbCast) {
      const img = attacker.standee.image;
      scene.time.delayedCall(30 / scene.speed(), () => scene.fx.afterimage(img, prof.color));
      scene.time.delayedCall(80 / scene.speed(), () => scene.fx.afterimage(img, prof.color));
    }
    if (prof.heavy) scene.fx.dust(attacker.root.x - dir * 10, attacker.root.y, 0x8a8577, 5, 34);
    scene.fx.speedLines(attacker.root.x, attacker.root.y - 40, tx, primaryTarget.root.y - 40, prof.color);
    audio.footstep({ pan: atkPan, heavy: prof.heavy });
    await scene.tweenPos(attacker, tx, primaryTarget.root.y, isBasic ? 130 : 160);
  } else if (primaryTarget) {
    if (useBow) {
      // 已在上面拉弓/放箭
    } else {
      audio.cast({ pan: atkPan, ultimate: isUlt, spirit: prof.kind === "wave" });
      await attacker.rig?.cast(dir, isUlt);
      attacker.rig?.castGlyph(dir, isUlt, prof.color);
      await attacker.rig?.releaseCast(dir);
    }
    const sx = ax + dir * 28;
    const sy = ay - 46;
    const tx = primaryTarget.root.x;
    const ty = primaryTarget.root.y - 44;
    if (skillEv.skillId === "jiulongbingfeng") {
      // 沧浪诀：Three.js 特效——施法者原地结印，目标脚下自下而上结冰
      const targets = damageEvents.map((e) => {
        const v = scene.views.get(e.uid);
        return v ? { x: v.root.x, y: v.root.y } : { x: tx, y: ty + 44 };
      });
      audio.cast({ pan: atkPan, ultimate: false, spirit: true });
      scene.getThreeFx().play({ x: ax, y: ay }, targets);
      // 等待冰冻长出（蓄力+生长），命中白闪后进入逐目标伤害
      await scene.delay(THREE_FX_IMPACT_MS);
    } else if (skillEv.skillId === "tianzhudimie") {
      // 天诛地灭：大话2 原版 06050 新版 54 帧序列帧特效，全屏播放（骨骼施法动作不变）
      const targets = damageEvents.map((e) => {
        const v = scene.views.get(e.uid);
        return v ? { x: v.root.x, y: v.root.y } : { x: tx, y: ty + 44 };
      });
      // 施法音效：玄剑娥施放天诛地灭用大话2 原版 06050 配套的 0605.wav 替代合成施法声
      const castWav = SPELL_CAST_SOUND[skillEv.skillId];
      if (castWav) audio.playAsset(castWav, { pan: atkPan });
      else audio.cast({ pan: atkPan, ultimate: false, spirit: true });
      const played = getSpellSeqFx().play(skillEv.skillId, targets);
      // 等雷击落地（命中帧）再进入伤害结算；贴图未就绪时退回短延迟，不卡战斗流程
      await scene.delay(played ? (SPELL_FX_IMPACT_MS[skillEv.skillId] ?? 110) : 110);
    } else if (prof.kind === "pierce") {
      if (useBow) {
        if (bowFlight) await bowFlight;
        else await scene.fx.arrow(sx, sy, tx, ty, prof.color);
      } else scene.fx.beam(sx, sy, tx + dir * 26, ty, prof.color, isBasic ? 7 : 13);
      await scene.delay(useBow ? 40 : 110);
    } else if (useBow) {
      // 箭已在动作序列的放弦帧发射，等待其飞行结束
      if (bowFlight) await bowFlight;
      else await scene.fx.arrow(sx, sy, tx, ty, prof.color);
    } else {
      await scene.fx.orb(sx, sy, tx, ty, prof.color, isBasic ? 7 : isUlt ? 16 : 11);
    }
  }

  if (skillEv.skillId === "jiaolongchuhai" || skillEv.skillId === "longtengshuijian") {
    const dragonTargets = damageEvents.map((event) => scene.views.get(event.uid))
      .filter((view): view is UnitView => view !== undefined);
    await Promise.all(dragonTargets.map((view) =>
      scene.fx.jiaolongImpact(view.root.x, view.root.y - 44),
    ));
  }

  // ---- 逐段伤害结算（多段技能依次演出） ----
  const debuffEvents = group.filter((e): e is Extract<BattleEvent, { t: "debuff" }> => e.t === "debuff");
  const rageEvents = group.filter((e): e is Extract<BattleEvent, { t: "rage" }> => e.t === "rage");
  const mpEvents = group.filter((e): e is Extract<BattleEvent, { t: "mp" }> => e.t === "mp");
  const fleeEvents = group.filter((e): e is Extract<BattleEvent, { t: "flee" }> => e.t === "flee");

  // 群法多目标：所有目标同一帧受击/掉血/死亡，不再逐个串行演出。
  // 单目标 / 多段 / 普攻仍走原来的逐个循环。
  const isAoe = damageEvents.length > 1;

  if (isAoe) {
    const hits: Array<{ d: Extract<BattleEvent, { t: "damage" }>; victim: UnitView; vdir: number; vPan: number; power: number; beforePct: number }> = [];
    const misses: UnitView[] = [];

    // 第一批：所有受击目标同步结算（不 await）
    for (const [di, d] of damageEvents.entries()) {
      const victim = scene.views.get(d.uid);
      if (!victim) continue;

      if (d.missed) {
        misses.push(victim);
        continue;
      }

      const vdir = victim.root.x < attacker.root.x ? -1 : 1;
      const material: HitMaterial = materialForUnit(victim.runtime.defId);
      const vPan = Phaser.Math.Clamp((victim.root.x / 960) * 2 - 1, -0.85, 0.85);
      const power = (isBasic ? 0.62 : 1.15) * (isUlt ? 1.7 : 1);
      const beforePct = Phaser.Math.Clamp(victim.runtime.hp / victim.runtime.maxHp, 0, 1);

      const weapon = weaponFor(material, skillEv.skillId, attacker.runtime.classId, useBow);
      const voice = voiceFor(victim.runtime.defId, victim.runtime.side);
      audio.hit({
        material, weapon, power, crit: d.crit, kill: d.dead, pan: vPan,
        row: victim.runtime.row, ranged: useBow, variant: di, voice: voice.voice, voicePitch: voice.pitch,
      });
      scene.flash(victim, !isSpell);
      if (!isSpell) void victim.rig?.hurt(vdir, power);
      scene.floatDamage(victim, d.amount, d.crit);
      scene.impactFx(victim, prof, {
        dir: vdir, power, ult: isUlt, crit: d.crit, basic: isBasic, ranged: useBow,
        tier: isUlt ? 2 : isBasic ? 0 : 1, skillId: skillEv.skillId,
      });
      victim.runtime.hp = d.hpAfter;
      scene.trailHp(victim, beforePct);
      hits.push({ d, victim, vdir, vPan, power, beforePct });
    }

    // 躲闪：与受击同批显示，不额外等待
    for (const v of misses) {
      audio.play("whoosh");
      const sealed = v.runtime.statuses.some((status) => status.kind === "seal");
      scene.floatStatus(v, sealed ? "封印" : "闪避", sealed ? "#e8d9a0" : "#7fe8d0");
      scene.pushLog(sealed ? `${v.runtime.name} 被封印，攻击未命中` : `${v.runtime.name} 闪避了攻击`);
    }

    // 群法只顿一次帧（有暴击时）
    const anyCrit = hits.some((h) => h.d.crit);
    if (anyCrit) await scene.hitStop(60);
    scene.refreshTeamPlates(skillEv.uid);

    // 让受击/飘字/掉血动画有一拍可见时间
    await scene.delay(120);

    // 所有死亡目标并行播死亡动画与音效，死亡同步
    const dying = hits.filter((h) => h.d.dead);
    if (dying.length) {
      for (const h of dying) audio.death({ pan: h.vPan, heavy: prof.heavy });
      await Promise.all(dying.map((h) => scene.death(h.victim)));
    }
    // 存活目标统一收招
    for (const h of hits) if (!h.d.dead) void h.victim.rig?.recover(180);
  } else {
    for (let di = 0; di < damageEvents.length; di++) {
      const d = damageEvents[di];
      const victim = scene.views.get(d.uid);
      if (!victim) continue;

      if (meleeAnim && !useBow && damageEvents.length > 1 && di > 0 && primaryTarget) {
        const vdir = victim.root.x < attacker.root.x ? -1 : 1;
        await scene.tweenPos(attacker, victim.root.x + vdir * reach, victim.root.y, 90);
        void attacker.rig?.strike(vdir, prof.heavy ? "heavy" : "slash", di);
        scene.time.delayedCall(36 / scene.speed(), () =>
          attacker.rig?.weaponArc(vdir, prof.heavy ? "heavy" : "slash", prof.color, prof.heavy ? 72 : 56),
        );
      }

      // 躲闪：攻击落空。不播受击/飘血/震屏/血条，只显示"闪避"并短暂等待。
      if (d.missed) {
        audio.play("whoosh");
        const sealed = victim.runtime.statuses.some((status) => status.kind === "seal");
        scene.floatStatus(victim, sealed ? "封印" : "闪避", sealed ? "#e8d9a0" : "#7fe8d0");
        scene.pushLog(sealed ? `${victim.runtime.name} 被封印，攻击未命中` : `${victim.runtime.name} 闪避了攻击`);
        await scene.delay(60);
        continue;
      }

      const vdir = victim.root.x < attacker.root.x ? -1 : 1;
      const material: HitMaterial = materialForUnit(victim.runtime.defId);
      const vPan = Phaser.Math.Clamp((victim.root.x / 960) * 2 - 1, -0.85, 0.85);
      const power = (isBasic ? 0.62 : 1.15) * (isUlt ? 1.7 : 1);
      const beforePct = Phaser.Math.Clamp(victim.runtime.hp / victim.runtime.maxHp, 0, 1);

      const weapon = weaponFor(material, skillEv.skillId, attacker.runtime.classId, useBow);
      const voice = voiceFor(victim.runtime.defId, victim.runtime.side);
      audio.hit({
        material, weapon, power, crit: d.crit, kill: d.dead, pan: vPan,
        row: victim.runtime.row, ranged: useBow, variant: di, voice: voice.voice, voicePitch: voice.pitch,
      });
      scene.flash(victim, !isSpell);
      if (!isSpell) void victim.rig?.hurt(vdir, power);
      scene.floatDamage(victim, d.amount, d.crit);
      scene.impactFx(victim, prof, {
        dir: vdir, power, ult: isUlt, crit: d.crit, basic: isBasic, ranged: useBow,
        tier: isUlt ? 2 : isBasic ? 0 : 1, skillId: skillEv.skillId,
      });
      if (d.crit) await scene.hitStop(60);

      victim.runtime.hp = d.hpAfter;
      scene.trailHp(victim, beforePct);
      scene.refreshTeamPlates(skillEv.uid);

      await scene.delay(d.crit ? 120 : 90);

      if (d.dead) {
        audio.death({ pan: vPan, heavy: prof.heavy });
        await scene.death(victim);
      } else {
        void victim.rig?.recover(180);
      }
    }
  }

  const statusEvents = group.filter((e): e is Extract<BattleEvent, { t: "status" }> => e.t === "status");
  const controlEvents = group.filter((e): e is Extract<BattleEvent, { t: "control" }> => e.t === "control");
  for (const event of statusEvents) {
    // 本回合同 uid+kind 有控制施加事件时，以 control 事件为准，跳过新施加的 status
    const reapplied = controlEvents.some((control) =>
      control.uid === event.uid && control.kind === event.kind && control.applied,
    );
    scene.syncStatusEvent(event, reapplied);
  }
  for (const event of controlEvents) {
    const view = scene.views.get(event.uid);
    if (!view) continue;
    if (!event.applied) {
      scene.floatStatus(view, "抵抗", "#e0b0a0");
      scene.pushLog(`${view.runtime.name} 抵抗了${CONTROL_LABELS[event.kind]}`);
      continue;
    }
    const existing = view.runtime.statuses.find((status) => status.kind === event.kind);
    if (existing) existing.duration = event.duration ?? existing.duration;
    else view.runtime.statuses.push({ kind: event.kind, duration: event.duration ?? 1 });
    scene.fx.castAura(view.root.x, view.root.y - 44, prof.color, 28);
    scene.floatStatus(view, CONTROL_LABELS[event.kind], prof.css);
    scene.pushLog(`${view.runtime.name} 陷入${CONTROL_LABELS[event.kind]} ${event.duration ?? 1} 回合`);
    scene.drawBars(view);
  }
  for (const event of group.filter((e): e is Extract<BattleEvent, { t: "buff" }> => e.t === "buff")) {
    const view = scene.views.get(event.uid);
    if (!view) continue;
    view.runtime.buffs.push({ stat: event.stat, value: event.value, duration: event.duration });
    scene.fx.castAura(view.root.x, view.root.y - 44, prof.color, 30);
    scene.floatStatus(view, `${BUFF_LABELS[event.stat]}+${event.value}%`, prof.css);
    scene.drawBars(view);
  }
  for (const event of group.filter((e): e is Extract<BattleEvent, { t: "drain" }> => e.t === "drain")) {
    const view = scene.views.get(event.uid);
    if (!view) continue;
    const beforePct = Phaser.Math.Clamp(view.runtime.hp / view.runtime.maxHp, 0, 1);
    const vdir = view.root.x < attacker.root.x ? -1 : 1;
    const vPan = Phaser.Math.Clamp((view.root.x / 960) * 2 - 1, -0.85, 0.85);
    const voice = voiceFor(view.runtime.defId, view.runtime.side);
    audio.hit({
      material: materialForUnit(view.runtime.defId),
      weapon: "spirit", power: 1, crit: false, kill: event.dead, pan: vPan,
      row: view.runtime.row, ranged: false, variant: 0,
      voice: voice.voice, voicePitch: voice.pitch,
    });
    scene.impactFx(view, prof, { dir: vdir, power: 1, ult: false, crit: false, basic: false, ranged: false, tier: 1 });
    if (event.hpLoss > 0) scene.floatDamage(view, event.hpLoss, false);
    if (event.mpLoss > 0) scene.floatStatus(view, `法力 -${event.mpLoss}`, "#c9b6ff");
    view.runtime.hp = event.hpAfter;
    view.runtime.mp = event.mpAfter;
    scene.trailHp(view, beforePct);
    scene.drawBars(view);
    scene.pushLog(`${view.runtime.name} 被震慑：气血 -${event.hpLoss}，法力 -${event.mpLoss}`);
    await scene.delay(100);
    if (event.dead) {
      audio.death({ pan: vPan, heavy: true });
      await scene.death(view);
    }
  }

  for (const heal of group.filter((e): e is Extract<BattleEvent, { t: "heal" }> => e.t === "heal")) {
    const view = scene.views.get(heal.uid);
    if (!view) continue;
    view.runtime.hp = heal.hpAfter;
    scene.drawBars(view);
    scene.floatHeal(view, heal.amount);
  }

  for (const db of debuffEvents) {
    const v = scene.views.get(db.uid);
    if (!v) continue;
    scene.floatStatus(v, db.value >= 0 ? `+${db.stat.toUpperCase()}` : `↓${db.stat.toUpperCase()}`);
  }

  for (const r of rageEvents) {
    const v = scene.views.get(r.uid);
    if (!v) continue;
    if (r.ready) audio.play("rageReady");
    v.runtime.rage = r.value;
    scene.drawBars(v);
  }
  for (const m of mpEvents) {
    const v = scene.views.get(m.uid);
    if (!v) continue;
    v.runtime.mp = m.value;
    v.runtime.maxMp = m.max;
    scene.drawBars(v);
  }
  for (const f of fleeEvents) {
    // 公共 toast 纯提示（无确认按钮），成功后由 finishBattle 直接回地图
    if (f.success) scene.fled = true;
    await showToast(scene, f.success ? "逃跑成功" : "逃跑失败", {
      color: f.success ? "#cfe8d0" : "#e0b0a0",
      speed: scene.speed(),
      duration: 900,
    });
  }

  // ---- 后摇：回位 ----
  if (meleeAnim && !useBow && attacker.runtime.alive) {
    attacker.root.setDepth(10 + attacker.runtime.row);
    await scene.tweenPos(attacker, attacker.homeX, attacker.homeY, 200);
    void attacker.rig?.recover(180);
  } else if (attacker.runtime.alive) {
    void attacker.rig?.recover(200);
  }
  await scene.delay(80);
}
