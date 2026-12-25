import Phaser from "phaser";
import { KEY } from "./textures";
import { rng } from "../painterly";
import { SERIF } from "../../ui/theme";
export function spawnPetals(
  scene: Phaser.Scene,
  opts: { w: number; h: number; count?: number; depth?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 303);
  const count = opts.count ?? 22;
  const depth = opts.depth ?? 20;
  for (let i = 0; i < count; i++) {
    const p = scene.add
      .image(rand() * opts.w, rand() * opts.h - opts.h, KEY.petal)
      .setScale(0.24 + rand() * 0.3)
      .setAlpha(0.24 + rand() * 0.36)
      .setAngle(rand() * 360)
      .setDepth(depth);
    const fall = 11000 + rand() * 7000;
    const drift = (rand() - 0.5) * 140;
    p.x += drift;
    scene.tweens.add({
      targets: p,
      rotation: p.rotation + (rand() < 0.5 ? -1 : 1) * (2.4 + rand() * 2),
      duration: fall,
      repeat: -1,
    });
    scene.tweens.add({
      targets: p,
      x: `+=${40 + rand() * 40}`,
      duration: 2400 + rand() * 1600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    const fallTween = scene.tweens.add({
      targets: p,
      y: opts.h + 40,
      duration: fall,
      repeat: -1,
      ease: "Linear",
      onRepeat: () => {
        p.y = -30 - rand() * 120;
        p.x = rand() * opts.w;
      },
    });
    fallTween.seek(rand() * fall);
  }
}

/** 萤火：月下、立绘周围缓缓上升的光点 */
export function spawnFireflies(
  scene: Phaser.Scene,
  opts: { x: number; y: number; r: number; count?: number; depth?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 707);
  const count = opts.count ?? 14;
  for (let i = 0; i < count; i++) {
    const p = scene.add
      .image(opts.x + (rand() - 0.5) * opts.r * 2, opts.y + (rand() - 0.5) * opts.r, KEY.halo)
      .setScale(0.035 + rand() * 0.05)
      .setTint(0xffe6a8)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(opts.depth ?? 21);
    const dur = 2800 + rand() * 3200;
    scene.tweens.add({
      targets: p,
      alpha: { from: 0, to: 0.45 + rand() * 0.4 },
      y: p.y - (30 + rand() * 70),
      x: p.x + (rand() - 0.5) * 50,
      duration: dur,
      yoyo: true,
      repeat: -1,
      repeatDelay: rand() * 2200,
      delay: rand() * 2600,
      ease: "Sine.easeInOut",
    });
  }
}

/** 偶发流星 */
export function scheduleShootingStars(
  scene: Phaser.Scene,
  opts: { w: number; h: number; depth?: number },
): void {
  const spawn = (): void => {
    const x = 120 + Math.random() * (opts.w * 0.55);
    const y = 30 + Math.random() * (opts.h * 0.2);
    const len = 60 + Math.random() * 60;
    const g = scene.add.graphics().setDepth(opts.depth ?? 2).setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(1.5, 0xe9f2ff, 0.9);
    g.lineBetween(x, y, x - len, y - len * 0.42);
    g.lineStyle(3.5, 0x9fc4e8, 0.16);
    g.lineBetween(x, y, x - len * 1.1, y - len * 0.46);
    scene.tweens.add({
      targets: g,
      alpha: 0,
      x: 90,
      y: 38,
      duration: 620,
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
    scene.time.delayedCall(7000 + Math.random() * 8000, spawn);
  };
  scene.time.delayedCall(2500 + Math.random() * 3000, spawn);
}

/** 竖排诗句：逐字返回 Text 数组，便于逐字入场 */
export function verticalPoem(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: { size?: number; gap?: number; color?: string; depth?: number } = {},
): Phaser.GameObjects.Text[] {
  const size = opts.size ?? 17;
  const gap = opts.gap ?? 30;
  return [...text].map((ch, i) =>
    scene.add
      .text(x, y + i * gap, ch, {
        fontFamily: SERIF,
        fontSize: `${size}px`,
        color: opts.color ?? "#7f93ac",
      })
      .setOrigin(0.5)
      .setDepth(opts.depth ?? 50)
      .setAlpha(0),
  );
}

/** 朱红印章（带内框与双行字） */
export function makeSeal(
  scene: Phaser.Scene,
  x: number,
  y: number,
  depth = 51,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y).setDepth(depth).setRotation(-0.07);
  const g = scene.add.graphics();
  g.fillStyle(0xa8382c, 0.95);
  g.fillRoundedRect(-23, -23, 46, 46, 3);
  g.lineStyle(1.5, 0xf0dcc0, 0.55);
  g.strokeRoundedRect(-18, -18, 36, 36, 2);
  const t1 = scene.add
    .text(0, -8, "仙", { fontFamily: SERIF, fontSize: "15px", color: "#f6e9d2" })
    .setOrigin(0.5);
  const t2 = scene.add
    .text(0, 10, "途", { fontFamily: SERIF, fontSize: "15px", color: "#f6e9d2" })
    .setOrigin(0.5);
  c.add([g, t1, t2]);
  return c;
}
