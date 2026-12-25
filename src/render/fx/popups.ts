/** 屏幕与浮字/蓄力特效：屏幕闪光、技能名弹出、蓄力光环、横扫、命中爆发。 */
import type { FxContext } from "./core";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../quality";
import Phaser from "phaser";

export function screenFlash(fx: FxContext, color: number, alpha = 0.35): void {
  const w = LOGICAL_WIDTH;
  const h = LOGICAL_HEIGHT;
  const rect = fx.scene.add
    .rectangle(0, 0, w, h, color, alpha)
    .setOrigin(0)
    .setDepth(fx.ultDepth + 1)
    .setBlendMode(Phaser.BlendModes.ADD);
  fx.scene.tweens.add({
    targets: rect,
    alpha: 0,
    duration: fx.d(280),
    ease: "Quad.easeOut",
    onComplete: () => rect.destroy(),
  });
}

/** 施法时角色附近的技能名淡入 */
export function skillPop(fx: FxContext, x: number, y: number, text: string, color: string): void {
  const t = fx.scene.add
    .text(x, y, text, {
      fontSize: "18px",
      color,
      stroke: "#0b0e14",
      strokeThickness: 4,
      fontStyle: "bold",
    })
    .setOrigin(0.5)
    .setDepth(fx.ultDepth)
    .setAlpha(0)
    .setScale(0.8);
  fx.scene.tweens.add({
    targets: t,
    alpha: 1,
    scale: 1,
    y: y - 14,
    duration: fx.d(180),
    ease: "Back.easeOut",
    onComplete: () => {
      fx.scene.tweens.add({
        targets: t,
        alpha: 0,
        y: y - 34,
        delay: fx.d(380),
        duration: fx.d(260),
        onComplete: () => t.destroy(),
      });
    },
  });
}

// ---------- 技能连段增强特效（tier: 0 普攻 / 1 技能 / 2 绝技） ----------

/** 起手蓄力：脚下旋环 + 上升光点，档次越高环越多、光点越密。 */
export function chargeAura(fx: FxContext, x: number, y: number, color: number, tier: 0 | 1 | 2): void {
  if (tier === 0) return; // 普攻保持轻量，不加蓄力
  const depth = fx.useDepth(tier === 2);
  const rings = tier === 2 ? 2 : 1;
  for (let i = 0; i < rings; i++) {
    const ring = fx.scene.add.graphics().setDepth(depth + i);
    const rx = 26 + i * 14;
    ring.lineStyle(2 + (tier === 2 ? 1 : 0), color, 0.55 - i * 0.15);
    ring.strokeEllipse(0, 0, rx * 2, rx * 0.72);
    // 环上刻度
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ring.fillStyle(color, 0.7);
      ring.fillCircle(Math.cos(a) * rx, Math.sin(a) * rx * 0.36, 1.6);
    }
    ring.setPosition(x, y).setScale(0.4).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 1,
      rotation: tier === 2 ? Math.PI : Math.PI * 0.5,
      duration: fx.d(tier === 2 ? 420 : 300),
      delay: fx.d(i * 70),
      ease: "Cubic.easeOut",
      onComplete: () => {
        fx.scene.tweens.add({
          targets: ring,
          alpha: 0,
          scale: 1.25,
          duration: fx.d(220),
          onComplete: () => ring.destroy(),
        });
      },
    });
  }
  const motes = tier === 2 ? 10 : 6;
  for (let i = 0; i < motes; i++) {
    const px = x + (Math.random() - 0.5) * 70;
    const m = fx.scene.add
      .circle(px, y + 6, 1.5 + Math.random() * 1.5, color, 0.85)
      .setDepth(depth)
      .setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: m,
      y: y - 34 - Math.random() * 30,
      alpha: 0,
      duration: fx.d(420 + Math.random() * 220),
      delay: fx.d(i * 24),
      ease: "Sine.easeOut",
      onComplete: () => m.destroy(),
    });
  }
}

/** 流畅挥砍拖尾：多层错相弧光沿 dir 方向扫过，比单层刀光更柔顺有速度感。 */
export function slashSweep(fx: FxContext, x: number, y: number, dir: number, color: number, tier: 0 | 1 | 2): void {
  const depth = fx.useDepth(tier === 2);
  const layers = tier === 0 ? 2 : tier === 1 ? 3 : 4;
  const radius = tier === 2 ? 74 : 56;
  for (let i = 0; i < layers; i++) {
    const g = fx.scene.add.graphics().setDepth(depth);
    const a = 0.5 - i * 0.1;
    g.lineStyle(tier === 2 ? 5 : 4, i === 0 ? 0xffffff : color, a);
    g.beginPath();
    g.arc(0, 0, radius - i * 5, -Math.PI * 0.62, Math.PI * 0.12, dir < 0);
    g.strokePath();
    g.setPosition(x, y).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: g,
      alpha: 1,
      scale: 1.05 + i * 0.04,
      duration: fx.d(90),
      delay: fx.d(i * 26),
      ease: "Quad.easeOut",
      onComplete: () => {
        fx.scene.tweens.add({
          targets: g,
          alpha: 0,
          duration: fx.d(150),
          onComplete: () => g.destroy(),
        });
      },
    });
  }
}

/** 命中冲击：扩散冲击环 + 放射线，crit/绝技更强烈，替代单点爆点的生硬感。 */
export function impactBurst(fx: FxContext, x: number, y: number, color: number, tier: 0 | 1 | 2, crit: boolean): void {
  const depth = fx.useDepth(tier === 2);
  const ring = fx.scene.add.graphics().setDepth(depth);
  ring.lineStyle(3, color, 0.9);
  ring.strokeCircle(0, 0, 10);
  ring.setPosition(x, y).setScale(0.3).setBlendMode(Phaser.BlendModes.ADD);
  fx.scene.tweens.add({
    targets: ring,
    scale: tier === 2 ? 3.4 : crit ? 2.8 : 2.1,
    alpha: 0,
    duration: fx.d(300),
    ease: "Cubic.easeOut",
    onComplete: () => ring.destroy(),
  });
  const rays = crit || tier === 2 ? 8 : 5;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + Math.random() * 0.3;
    const len = (tier === 2 ? 30 : 20) + Math.random() * 12;
    const ray = fx.scene.add
      .rectangle(0, 0, len, 2, i % 2 ? 0xffffff : color, 0.85)
      .setOrigin(0, 0.5)
      .setPosition(x, y)
      .setRotation(a)
      .setDepth(depth)
      .setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: ray,
      x: x + Math.cos(a) * len * 1.4,
      y: y + Math.sin(a) * len * 1.4,
      alpha: 0,
      duration: fx.d(240),
      ease: "Quad.easeOut",
      onComplete: () => ray.destroy(),
    });
  }
}
