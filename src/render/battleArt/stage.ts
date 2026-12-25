import Phaser from "phaser";
import { BATTLE, BattlePalette, PALETTES } from "./palette";
import { paintBamboo, paintGate, paintPine, paintSoftVignette, spawnFireflies, spawnPetals } from "../titleArt";
import { paintRidge, rng } from "../painterly";
export function paintCloudSea(scene: Phaser.Scene, p: BattlePalette, depthBase: number): void {
  const bands = [
    { y: 196, alpha: 0.13, tint: p.mist, speed: 128000, scaleX: 2.6, scaleY: 0.52 },
    { y: 226, alpha: 0.1, tint: p.mist, speed: 98000, scaleX: 3.4, scaleY: 0.64 },
    { y: 258, alpha: 0.06, tint: p.mist, speed: 76000, scaleX: 4.4, scaleY: 0.76 },
  ];
  bands.forEach((b, idx) => {
    const imgW = 512 * b.scaleX;
    const span = imgW * 0.72;
    const total = span * 3;
    const imgs: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < 3; i++) {
      const img = scene.add
        .image(-imgW + i * span, b.y, "t_cloud")
        .setScale(b.scaleX, b.scaleY)
        .setTint(b.tint)
        .setAlpha(b.alpha)
        .setDepth(depthBase + idx);
      imgs.push(img);
    }
    scene.tweens.add({
      targets: imgs,
      x: `+=${total}`,
      duration: b.speed,
      repeat: -1,
      ease: "Linear",
    });
  });
}

export function paintMoonRays(scene: Phaser.Scene, p: BattlePalette, reduced: boolean): void {
  const spec: Array<[number, number, number]> = [
    [-0.3, 1.5, 0.045],
    [-0.08, 1.9, 0.065],
    [0.16, 1.3, 0.04],
  ];
  for (const [angle, scale, alpha] of spec) {
    const ray = scene.add
      .image(166, 96, "t_ray")
      .setOrigin(0.5, 0.01)
      .setScale(scale)
      .setRotation(angle)
      .setTint(p.rim)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9.01);
    if (!reduced) {
      scene.tweens.add({
        targets: ray,
        rotation: angle + Phaser.Math.DegToRad(2.2),
        alpha: alpha * 0.62,
        duration: 7600 + scale * 2600,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
  }
}

export function paintPillar(
  scene: Phaser.Scene,
  x: number,
  topY: number,
  bottomY: number,
  p: BattlePalette,
  depth: number,
  flip: boolean,
  reduced: boolean,
): void {
  const g = scene.add.graphics().setDepth(depth);
  const w = 26;
  g.fillStyle(0x03070a, 0.96);
  g.fillRect(x - w / 2, topY, w, bottomY - topY);
  g.fillTriangle(x - w / 2, topY, x + w / 2, topY + 8, x + w / 2, topY + 26);
  g.fillRect(x - w * 0.95, bottomY - 15, w * 1.9, 15);
  g.fillRect(x - w * 0.8, topY + 34, w * 1.6, 6);
  // 内侧轮廓光
  g.lineStyle(1.4, p.rim, 0.16);
  const edgeX = flip ? x - w / 2 : x + w / 2;
  g.lineBetween(edgeX, topY + 12, edgeX, bottomY - 18);
  // 苔痕
  const rand = rng(Math.floor(x) + 77);
  g.fillStyle(0x2b4a3b, 0.3);
  for (let i = 0; i < 5; i++) {
    g.fillEllipse(x + (rand() - 0.5) * w, bottomY - 22 - rand() * 80, 8 + rand() * 12, 3 + rand() * 4);
  }

  const lx = x + (flip ? -18 : 18);
  const ly = topY + 48;
  const halo = scene.add
    .image(lx, ly, "t_halo")
    .setScale(0.18)
    .setTint(p.lantern)
    .setAlpha(0.55)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(depth + 1);
  scene.add.rectangle(lx, ly, 6, 10, 0xffc07a, 0.9).setDepth(depth + 1);
  if (!reduced) {
    scene.tweens.add({
      targets: halo,
      alpha: 0.3,
      scale: 0.21,
      duration: 1900 + Math.random() * 1200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }
}

export function spawnMotes(scene: Phaser.Scene, p: BattlePalette, reduced: boolean): void {
  if (reduced) return;
  const rand = rng(991);
  for (let i = 0; i < 16; i++) {
    const x = 80 + rand() * 260;
    const y = 130 + rand() * 240;
    const dot = scene.add
      .image(x, y, "t_halo")
      .setScale(0.018 + rand() * 0.028)
      .setTint(p.rune)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9.45);
    scene.tweens.add({
      targets: dot,
      alpha: { from: 0, to: 0.24 + rand() * 0.3 },
      y: y - 30 - rand() * 60,
      x: x + (rand() - 0.5) * 30,
      duration: 3000 + rand() * 3600,
      yoyo: true,
      repeat: -1,
      delay: rand() * 2600,
      ease: "Sine.easeInOut",
    });
  }
}

export interface BattleStageOpts {
  chapterId: number;
  reducedMotion: boolean;
}

/** 铺陈战斗舞台；单位与 HUD 由 BattleScene 继续添加。 */
export function paintBattleStage(scene: Phaser.Scene, o: BattleStageOpts): void {
  const id = o.chapterId >= 1 && o.chapterId <= 3 ? o.chapterId : 1;
  const p = PALETTES[id];
  const reduced = o.reducedMotion;

  // ---- 天空 / 月轮 ----
  scene.add.image(0, 0, `b2_sky_${id}`).setOrigin(0).setDepth(0);
  const halo = scene.add
    .image(166, 110, "t_halo")
    .setScale(0.95)
    .setTint(0xdcc79b)
    .setAlpha(0.22)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(2);
  scene.add.image(166, 110, "t_moon").setDisplaySize(62, 62).setAlpha(0.92).setDepth(3);
  scene.add
    .image(166, 134, "t_cloud")
    .setScale(1.15, 0.42)
    .setTint(0x6d87a6)
    .setAlpha(0.28)
    .setDepth(2);
  if (!reduced) {
    scene.tweens.add({
      targets: halo,
      alpha: 0.15,
      scale: 1.04,
      duration: 5200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  // ---- 三层山脊 ----
  const far = scene.add.graphics().setDepth(4);
  paintRidge(far, BATTLE.W, BATTLE.H, {
    baseY: 196,
    amp: 44,
    color: p.ridgeFar,
    rim: p.rim,
    rimAlpha: 0.2,
    seed: 11 + id,
    haze: 0.52,
  });
  const mid = scene.add.graphics().setDepth(5);
  paintRidge(mid, BATTLE.W, BATTLE.H, {
    baseY: 238,
    amp: 30,
    color: p.ridgeMid,
    rim: p.rim,
    rimAlpha: 0.12,
    seed: 27 + id,
    haze: 0.42,
  });
  const near = scene.add.graphics().setDepth(6);
  paintRidge(near, BATTLE.W, BATTLE.H, {
    baseY: 286,
    amp: 22,
    color: p.ridgeNear,
    rim: p.rim,
    rimAlpha: 0.07,
    seed: 39 + id,
    haze: 0.32,
  });

  // ---- 云海 / 山门：压在擂台远端，单位仍在其前方 ----
  paintMoonRays(scene, p, reduced);
  paintGate(scene, 812, 238, 0.95, 0x08141a, 9.02);
  paintCloudSea(scene, p, 9.05);

  // ---- 擂台 ----
  scene.add.image(0, BATTLE.FLOOR_Y, `b2_arena_${id}`).setOrigin(0).setDepth(9);
  const pool = scene.add
    .image(480, 432, "b2_lightpool")
    .setScale(1.7, 0.95)
    .setTint(p.rune)
    .setAlpha(0.16)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.2);
  const rune = scene.add
    .image(480, 430, "b2_rune")
    .setScale(1.25)
    .setAlpha(0.15)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.3);
  if (!reduced) {
    scene.tweens.add({
      targets: rune,
      rotation: Math.PI * 2,
      duration: 60000,
      repeat: -1,
      ease: "Linear",
    });
    scene.tweens.add({
      targets: rune,
      alpha: 0.1,
      scale: 1.29,
      duration: 3600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    scene.tweens.add({
      targets: pool,
      alpha: 0.11,
      scaleX: 1.78,
      duration: 4200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  // ---- 后景雾 ----
  scene.add
    .image(480, 330, "t_mist")
    .setDisplaySize(1120, 120)
    .setTint(p.mist)
    .setAlpha(0.15)
    .setDepth(9.6);

  // ---- 侧柱 / 前景 ----
  paintPillar(scene, 38, 158, 470, p, 30, false, reduced);
  paintPillar(scene, 922, 158, 470, p, 30, true, reduced);
  scene.add.image(0, 300, `b2_fg_${id}`).setOrigin(0).setDepth(32).setAlpha(0.96);
  paintPine(scene, -18, 96, 0.42, 31);
  paintBamboo(scene, 978, 516, 0.72, 31);
  scene.add
    .image(480, 506, "t_mist")
    .setDisplaySize(1220, 132)
    .setTint(p.mist)
    .setAlpha(0.1)
    .setDepth(34);

  paintSoftVignette(scene, BATTLE.W, BATTLE.H, id === 3 ? 0.86 : 0.78, 40);

  // ---- 氛围粒子 ----
  if (!reduced) {
    spawnPetals(scene, { w: BATTLE.W, h: BATTLE.H, count: 10, depth: 18, seed: 501 + id });
    spawnFireflies(scene, { x: 812, y: 356, r: 130, count: 12, depth: 9.7, seed: 77 + id });
    spawnFireflies(scene, { x: 150, y: 380, r: 90, count: 7, depth: 9.7, seed: 177 + id });
    spawnMotes(scene, p, reduced);
  }
}

/** 天光在角色脚下的冷/暖光池。 */
export function addGroundPool(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number,
  alpha = 0.13,
): void {
  scene.add
    .image(x, y, "t_halo")
    .setScale(0.55, 0.2)
    .setTint(color)
    .setAlpha(alpha)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.5);
}

export function swashTexture(): string {
  return "b_swash";
}
