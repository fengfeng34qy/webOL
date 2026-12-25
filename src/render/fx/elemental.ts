/** 元素与专属命中特效：火/雷/雨/蛟龙/技能分发。 */
import type { FxContext } from "./core";
import Phaser from "phaser";
import { embers } from "./imageFx";
import { crack, shockwave } from "./primitives";
import { impactBurst } from "./popups";
import { wave } from "./projectiles";

export function flameImpact(fx: FxContext, x: number, y: number, variant: number): void {
  const ground = y + 34;
  if (variant === 0) {
    crack(fx, x, ground, 0xff7a32, 150);
    shockwave(fx, x, ground, 0xff8a3d, 1.4);
  } else if (variant === 3) {
    const sun = fx.scene.add.circle(x, y - 12, 24, 0xffd168, 0.82)
      .setDepth(fx.depth + 1).setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: sun, scale: 2.4, alpha: 0, duration: fx.d(360),
      ease: "Cubic.easeOut", onComplete: () => sun.destroy(),
    });
  }
  const flames = variant === 2 ? 3 : variant === 3 ? 7 : variant === 4 ? 9 : 5;
  const outerColor = variant === 4 ? 0x8b3cff : 0xff6b2c;
  const innerColor = variant === 4 ? 0xf0c4ff : 0xffa33d;
  for (let i = 0; i < flames; i++) {
    const px = x + (i - (flames - 1) / 2) * (variant === 2 ? 22 : 14);
    const height = 26 + Math.random() * (variant === 3 ? 54 : 32);
    const flame = fx.scene.add.graphics().setDepth(fx.depth + 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    flame.fillStyle(i % 2 ? outerColor : innerColor, 0.88);
    flame.fillPoints([
      new Phaser.Math.Vector2(px - 8, ground),
      new Phaser.Math.Vector2(px - 4, ground - height * 0.55),
      new Phaser.Math.Vector2(px + Math.sin(i) * 5, ground - height),
      new Phaser.Math.Vector2(px + 7, ground - height * 0.4),
      new Phaser.Math.Vector2(px + 8, ground),
    ], true);
    flame.fillStyle(variant === 4 ? 0xffffff : 0xffe6a0, 0.9);
    flame.fillTriangle(px - 3, ground, px + 1, ground - height * 0.55, px + 4, ground);
    fx.scene.tweens.add({
      targets: flame, alpha: 0, scaleY: 0.35, y: 12,
      delay: fx.d(i * 24), duration: fx.d(330 + Math.random() * 130),
      ease: "Cubic.easeOut", onComplete: () => flame.destroy(),
    });
  }
  if (variant === 1) {
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * 34;
      const streak = fx.scene.add.graphics().setDepth(fx.depth + 2)
        .setBlendMode(Phaser.BlendModes.ADD);
      streak.fillStyle(0xff7a32, 0.45);
      streak.fillTriangle(px - 9, 0, px + 12, 0, px + 3, y - ground + 70);
      streak.fillStyle(0xffe0a0, 0.95);
      streak.fillTriangle(px - 3, 0, px + 3, 0, px + 1, y - ground + 48);
      fx.scene.tweens.add({
        targets: streak, y: ground + 80, alpha: 0,
        delay: fx.d(i * 70), duration: fx.d(220), ease: "Quad.easeIn",
        onComplete: () => streak.destroy(),
      });
    }
  }
  fx.makeBurst(x, y, variant === 4 ? 0xb66bff : 0xff8a3d, {
    count: variant === 3 ? 24 : 14, speedMin: 45, speedMax: 150,
    lifetime: 420, scaleStart: 0.45, alphaStart: 0.8, gravityY: 90,
  });
  embers(fx, x, y, variant === 4 ? 0xd9a3ff : 0xffc06a, variant === 3 ? 14 : 8);
}

export function lightningBolt(fx: FxContext, x: number, y: number, offset: number, alpha: number): void {
  const bolt = fx.scene.add.graphics().setDepth(fx.depth + 2)
    .setBlendMode(Phaser.BlendModes.ADD);
  const points = [new Phaser.Math.Vector2(x + offset, -10)];
  let px = x + offset;
  for (let i = 1; i <= 7; i++) {
    px += (Math.random() - 0.5) * 30;
    points.push(new Phaser.Math.Vector2(px, y - 80 + i * 12));
  }
  points.push(new Phaser.Math.Vector2(x, y));
  bolt.lineStyle(8, 0x9e78ff, alpha * 0.3);
  bolt.strokePoints(points, false);
  bolt.lineStyle(2.5, 0xf0e8ff, alpha);
  bolt.strokePoints(points, false);
  fx.scene.tweens.add({
    targets: bolt, alpha: 0, duration: fx.d(220), ease: "Quad.easeOut",
    onComplete: () => bolt.destroy(),
  });
}

export function thunderImpact(fx: FxContext, x: number, y: number, variant: number): void {
  lightningBolt(fx, x, y, -18, 0.95);
  if (variant !== 3) lightningBolt(fx, x, y, 24, 0.7);
  if (variant === 4) {
    crack(fx, x, y + 34, 0xd9c8ff, 190);
    shockwave(fx, x, y + 34, 0xf0e8ff, 2.2);
    lightningBolt(fx, x, y, -52, 0.8);
    lightningBolt(fx, x, y, 58, 0.8);
  }
  if (variant === 1) {
    const halo = fx.scene.add.circle(x, y - 6, 34, 0xffe8a8, 0.3)
      .setStrokeStyle(3, 0xfff3ca, 0.9).setDepth(fx.depth + 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: halo, scale: 2.8, alpha: 0, duration: fx.d(380),
      ease: "Cubic.easeOut", onComplete: () => halo.destroy(),
    });
  }
  const rays = variant === 2 ? 12 : 7;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2;
    const ray = fx.scene.add.rectangle(x, y, 28 + Math.random() * 22, 2.5, i % 2 ? 0xd9c8ff : 0xffffff, 0.9)
      .setOrigin(0, 0.5).setRotation(a).setDepth(fx.depth + 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: ray, x: x + Math.cos(a) * 58, y: y + Math.sin(a) * 58,
      alpha: 0, duration: fx.d(260), ease: "Quad.easeOut",
      onComplete: () => ray.destroy(),
    });
  }
  fx.makeBurst(x, y, 0xb99aff, {
    count: 16, speedMin: 60, speedMax: 190, lifetime: 330,
    scaleStart: 0.5, alphaStart: 0.9,
  });
}

export function rainImpact(fx: FxContext, x: number, y: number, dragonWave: boolean): void {
  for (let i = 0; i < 14; i++) {
    const px = x + (Math.random() - 0.5) * 100;
    const rain = fx.scene.add.rectangle(px, y - 120 - Math.random() * 40, 1.6, 20 + Math.random() * 16, i % 3 ? 0x7fd8ff : 0xe7f8ff, 0.72)
      .setDepth(fx.depth).setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: rain, y: y + 24 + Math.random() * 22, alpha: 0,
      delay: fx.d(Math.random() * 180), duration: fx.d(300), ease: "Quad.easeIn",
      onComplete: () => rain.destroy(),
    });
  }
  shockwave(fx, x, y + 34, 0x69cff5, dragonWave ? 1.7 : 1.1);
  fx.makeBurst(x, y, 0x8fe4ff, {
    count: dragonWave ? 22 : 14, speedMin: 40, speedMax: dragonWave ? 180 : 120,
    lifetime: 440, scaleStart: 0.48, alphaStart: 0.85, gravityY: 110,
  });
  if (dragonWave) {
    for (let i = 0; i < 3; i++) {
      wave(fx, x - 24 + i * 12, y + 16, i % 2 ? -1 : 1, i % 2 ? 0xe4f8ff : 0x4fb8ec, 64 + i * 12);
    }
  }
}

export function jiaolongImpact(fx: FxContext, x: number, y: number): Promise<void> {
  const body = fx.scene.add.container(x, y + 54).setDepth(fx.depth + 4);
  const nodes: Phaser.GameObjects.Arc[] = [];
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const node = fx.scene.add.circle(Math.sin(i * 0.72) * (9 - t * 4), -i * 7,
      12 - t * 8, i < 3 ? 0xe6fbff : i % 3 ? 0x61ccea : 0x2386c8, 0.94)
      .setBlendMode(Phaser.BlendModes.ADD);
    nodes.push(node);
    body.add(node);
  }
  const head = fx.scene.add.graphics();
  head.fillStyle(0xe6fbff, 0.96);
  head.fillEllipse(0, -101, 25, 19);
  head.fillTriangle(-8, -108, -18, -124, -1, -111);
  head.fillTriangle(8, -108, 18, -124, 1, -111);
  head.fillTriangle(-9, -98, -23, -94, -10, -92);
  head.lineStyle(1.5, 0xe6fbff, 0.9);
  head.lineBetween(-10, -97, -30, -91);
  head.lineBetween(10, -97, 30, -91);
  head.fillStyle(0x1b6f9e, 1);
  head.fillCircle(-5, -104, 2);
  head.fillCircle(5, -104, 2);
  body.add(head);
  const progress = { t: 0 };
  rainImpact(fx, x, y, false);
  return new Promise<void>((resolve) => {
    fx.scene.tweens.add({
      targets: progress, t: 1, duration: fx.d(360), ease: "Cubic.easeOut",
      onUpdate: () => {
        body.y = y + 68 - progress.t * 112;
        body.x = x - 24 + progress.t * 24;
        nodes.forEach((node, i) => {
          node.x = Math.sin(progress.t * 12 + i * 0.72) * (9 - i / 14 * 4);
        });
        body.alpha = progress.t > 0.72 ? (1 - progress.t) / 0.28 : 1;
      },
      onComplete: () => {
        body.destroy(true);
        rainImpact(fx, x, y, true);
        shockwave(fx, x, y + 34, 0xdff9ff, 2);
        impactBurst(fx, x, y, 0x74d8f5, 2, false);
        resolve();
      },
    });
  });
}

export function spellImpact(fx: FxContext, x: number, y: number, skillId: string): void {
  if (skillId === "jiaolongchuhai") {
    rainImpact(fx, x, y, true);
    return;
  }
  if (skillId === "diyuliehuo") flameImpact(fx, x, y, 0);
  else if (skillId === "tianleinuhuo") flameImpact(fx, x, y, 1);
  else if (skillId === "sanweizhenhuo") flameImpact(fx, x, y, 2);
  else if (skillId === "liehuojiaoyang") flameImpact(fx, x, y, 3);
  else if (skillId === "jiuyinchunhuo") flameImpact(fx, x, y, 4);
  else if (skillId === "leitingpili") thunderImpact(fx, x, y, 0);
  else if (skillId === "rizhaoguanghua") thunderImpact(fx, x, y, 1);
  else if (skillId === "leishennuji") thunderImpact(fx, x, y, 2);
  else if (skillId === "dianshanleiming") thunderImpact(fx, x, y, 3);
  else if (skillId === "tianzhudimie") thunderImpact(fx, x, y, 4);
  else if (skillId === "longjuanyuji") rainImpact(fx, x, y, false);
  else if (skillId === "longtengshuijian") rainImpact(fx, x, y, true);
  else if (skillId === "longxiaojiusian") rainImpact(fx, x, y, true);
}
