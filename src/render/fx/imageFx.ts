/** 单位本体特效：残影、受击闪白、施法光环、余烬。 */
import type { FxContext } from "./core";
import Phaser from "phaser";

/** 残影：拷贝立绘快照并淡出 */
export function afterimage(fx: FxContext, image: Phaser.GameObjects.Image, tint = 0x9fe8ff): void {
  const ghost = fx.scene.add
    .image(image.x, image.y, image.texture.key)
    .setOrigin(image.originX, image.originY)
    .setScale(image.scaleX, image.scaleY)
    .setFlipX(image.flipX)
    .setDepth(image.depth - 1)
    .setTint(tint)
    .setAlpha(0.42);
  const parent = image.parentContainer;
  if (parent) {
    ghost.x += parent.x;
    ghost.y += parent.y;
  }
  fx.scene.tweens.add({
    targets: ghost,
    alpha: 0,
    duration: fx.d(240),
    ease: "Quad.easeOut",
    onComplete: () => ghost.destroy(),
  });
}

/** 受击闪白：叠加亮层（保住立绘轮廓，不糊成剪影） */
export function hitFlash(fx: FxContext, image: Phaser.GameObjects.Image): void {
  const parent = image.parentContainer;
  const ghost = fx.scene.add
    .image(image.x + (parent ? parent.x : 0), image.y + (parent ? parent.y : 0), image.texture.key)
    .setOrigin(image.originX, image.originY)
    .setScale(image.scaleX, image.scaleY)
    .setFlipX(image.flipX)
    .setDepth(fx.depth + 3)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.95);
  fx.scene.tweens.add({
    targets: ghost,
    alpha: 0,
    duration: fx.d(120),
    ease: "Quad.easeOut",
    onComplete: () => ghost.destroy(),
  });
}

/** 施法聚气：收缩光环 + 上升粒子 */
export function castAura(fx: FxContext, x: number, y: number, color: number, radius = 62): void {
  const ring = fx.scene.add.graphics().setDepth(fx.depth);
  ring.setBlendMode(Phaser.BlendModes.ADD);
  ring.x = x;
  ring.y = y;
  ring.lineStyle(2.5, color, 0.85);
  ring.strokeCircle(0, 0, radius);
  fx.scene.tweens.add({
    targets: ring,
    scale: 0.45,
    alpha: 0,
    duration: fx.d(240),
    ease: "Quad.easeIn",
    onComplete: () => ring.destroy(),
  });
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    const dot = fx.scene.add.circle(px, py, 3.4, color, 0.9).setDepth(fx.depth);
    dot.setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: dot,
      x,
      y,
      alpha: 0,
      duration: fx.d(230),
      ease: "Quad.easeIn",
      onComplete: () => dot.destroy(),
    });
  }
}

export function embers(fx: FxContext, x: number, y: number, color: number, count = 10): void {
  for (let i = 0; i < count; i++) {
    const c = fx.scene.add
      .circle(x + (Math.random() - 0.5) * 52, y + (Math.random() - 0.5) * 14, 2.2 + Math.random() * 2.4, color, 0.9)
      .setDepth(fx.depth);
    c.setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: c,
      y: c.y - 36 - Math.random() * 44,
      x: c.x + (Math.random() - 0.5) * 18,
      alpha: 0,
      duration: fx.d(420 + Math.random() * 320),
      ease: "Quad.easeOut",
      onComplete: () => c.destroy(),
    });
  }
}
