/** 飞行物与波：箭矢、法球、光束、地波。 */
import type { FxContext } from "./core";
import Phaser from "phaser";

/** 箭矢（带拖尾与命中爆裂），返回飞行耗时 */
export function arrow(fx: FxContext, fromX: number, fromY: number, toX: number, toY: number, color = 0x9fe8b0): Promise<void> {
  const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
  const arrow = fx.scene.add.container(fromX, fromY).setDepth(fx.depth + 2);
  const g = fx.scene.add.graphics();
  g.setBlendMode(Phaser.BlendModes.ADD);
  // 箭身放大 1.3×，让战斗中 92px 角色射出的箭清晰可见
  g.fillStyle(color, 0.55);
  g.fillTriangle(31, 0, -20, -8.5, -20, 8.5);
  g.fillStyle(color, 1);
  g.fillTriangle(21, 0, -13, -5.2, -13, 5.2);
  g.fillStyle(0xffffff, 0.98);
  g.fillTriangle(31, 0, 18, -4, 18, 4);
  g.fillStyle(0xe6f6ea, 0.95);
  g.fillRect(-26, -2, 16, 4);
  g.fillTriangle(-26, 0, -39, -7.8, -32, 0);
  g.fillTriangle(-26, 0, -39, 7.8, -32, 0);
  arrow.add(g);
  arrow.rotation = angle;

  // 发射瞬间：职业色光晕爆闪（复用 glow 纹理，ADD 叠加）
  const muzzle = fx.scene.add
    .image(fromX, fromY, "glow")
    .setTint(color)
    .setDepth(fx.depth + 1)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(46, 46)
    .setAlpha(0.95);
  fx.scene.tweens.add({
    targets: muzzle,
    displayWidth: 96,
    displayHeight: 96,
    alpha: 0,
    duration: fx.d(260),
    ease: "Quad.easeOut",
    onComplete: () => muzzle.destroy(),
  });

  // 拖尾：职业色光斑（glow 纹理）替代小圆点，更亮更明显
  const trail = fx.scene.time.addEvent({
    delay: Math.max(14, 18 / Math.max(0.1, fx.speedFn())),
    loop: true,
    callback: () => {
      const p = fx.scene.add
        .image(arrow.x, arrow.y, "glow")
        .setTint(color)
        .setDepth(fx.depth + 1)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(26, 26)
        .setAlpha(0.9);
      fx.scene.tweens.add({
        targets: p,
        alpha: 0,
        displayWidth: 5,
        displayHeight: 5,
        duration: fx.d(260),
        onComplete: () => p.destroy(),
      });
    },
  });

  return new Promise((resolve) => {
    const dist = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
    // 抛物线弧度：射程越远弧越高，但保持较小幅度以符合弓箭弹道
    const arc = Math.min(46, dist * 0.14);
    const prog = { t: 0 };
    let prevX = fromX;
    let prevY = fromY;
    const flight = fx.d(170 + dist * 0.28);

    fx.scene.tweens.add({
      targets: prog,
      t: 1,
      duration: flight,
      ease: "Sine.easeInOut",
      onUpdate: () => {
        const t = prog.t;
        const x = fromX + (toX - fromX) * t;
        const y = fromY + (toY - fromY) * t - arc * Math.sin(Math.PI * t);
        arrow.rotation = Phaser.Math.Angle.Between(prevX, prevY, x, y);
        arrow.setPosition(x, y);
        prevX = x;
        prevY = y;
      },
      onComplete: () => {
        trail.remove();
        arrow.setPosition(toX, toY);

        // 命中爆裂：职业色火花四散（复用粒子工厂）
        fx.makeBurst(toX, toY, color, {
          count: 20,
          speedMin: 90,
          speedMax: 230,
          lifetime: 380,
          scaleStart: 0.52,
          alphaStart: 1,
        });
        // 命中冲击环：细圆环快速扩散
        const ring = fx.scene.add
          .circle(toX, toY, 10)
          .setStrokeStyle(2.5, color, 0.95)
          .setDepth(fx.depth + 1);
        ring.setBlendMode(Phaser.BlendModes.ADD);
        fx.scene.tweens.add({
          targets: ring,
          scale: 4.2,
          alpha: 0,
          duration: fx.d(300),
          ease: "Quad.easeOut",
          onComplete: () => ring.destroy(),
        });
        // 命中闪白核心
        const flash = fx.scene.add
          .image(toX, toY, "glow")
          .setTint(0xffffff)
          .setDepth(fx.depth + 2)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(40, 40)
          .setAlpha(0.95);
        fx.scene.tweens.add({
          targets: flash,
          displayWidth: 90,
          displayHeight: 90,
          alpha: 0,
          duration: fx.d(220),
          onComplete: () => flash.destroy(),
        });

        // 箭插入目标，略微下倾后停留，再淡出（不阻塞战斗演出）
        fx.scene.tweens.add({
          targets: arrow,
          rotation: arrow.rotation + 0.18,
          scale: 0.86,
          duration: fx.d(90),
          ease: "Quad.easeOut",
          onComplete: () => {
            fx.scene.tweens.add({
              targets: arrow,
              alpha: 0,
              delay: fx.d(260),
              duration: fx.d(220),
              onComplete: () => arrow.destroy(),
            });
          },
        });
        resolve();
      },
    });
  });
}

/** 能量弹（妖气/灵气球，带拖尾） */
export function orb(fx: FxContext, fromX: number, fromY: number, toX: number, toY: number, color = 0xc0a0ff, radius = 9): Promise<void> {
  // 光球核心：单张 glow 光斑（职业色）+ 白色亮核，全部 ADD 叠加
  const halo = fx.scene.add
    .image(fromX, fromY, "glow")
    .setTint(color)
    .setDepth(fx.depth + 1)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(radius * 5.2, radius * 5.2)
    .setAlpha(0.75);
  const core = fx.scene.add
    .image(fromX, fromY, "glow")
    .setTint(0xffffff)
    .setDepth(fx.depth + 2)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDisplaySize(radius * 2, radius * 2);

  // 拖尾：跟随光球持续喷发的职业色光斑粒子（寿命短、缩放与透明度衰减）
  const trail = fx.scene.add.particles(fromX, fromY, "glow", {
    tint: color,
    blendMode: Phaser.BlendModes.ADD,
    speed: { min: 4, max: 22 },
    lifespan: fx.d(280),
    scale: { start: radius * 0.05, end: 0 },
    alpha: { start: 0.6, end: 0 },
    frequency: fx.d(24),
    maxAliveParticles: 40,
  });
  trail.setDepth(fx.depth);
  trail.reserve(40);
  trail.start();

  const proxy = { x: fromX, y: fromY };
  return new Promise((resolve) => {
    const dist = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
    fx.scene.tweens.add({
      targets: proxy,
      x: toX,
      y: toY,
      duration: fx.d(180 + dist * 0.28),
      ease: "Sine.easeIn",
      onUpdate: () => {
        halo.setPosition(proxy.x, proxy.y);
        core.setPosition(proxy.x, proxy.y);
        trail.setPosition(proxy.x, proxy.y);
      },
      onComplete: () => {
        trail.stop();
        // 命中瞬间职业色光斑粒子四散
        fx.makeBurst(toX, toY, color, {
          count: 10,
          speedMin: 40,
          speedMax: 130,
          lifetime: 340,
          scaleStart: radius * 0.06,
          alphaStart: 0.7,
        });
        // 粒子余辉自然消散后再销毁发射器，不阻塞战斗演出
        fx.scene.time.delayedCall(fx.d(300), () => {
          if (trail.active) trail.destroy();
        });
        // 命中闪一下再收
        fx.scene.tweens.add({
          targets: [halo, core],
          alpha: 0,
          scale: 1.4,
          duration: fx.d(140),
          onComplete: () => {
            halo.destroy();
            core.destroy();
          },
        });
        resolve();
      },
    });
  });
}

/** 贯穿光束（列刺/贯云箭的直线突刺） */
export function beam(fx: FxContext, fromX: number, fromY: number, toX: number, toY: number, color: number, width = 10): void {
  const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
  const len = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
  const g = fx.scene.add.graphics().setDepth(fx.depth + 1);
  g.setBlendMode(Phaser.BlendModes.ADD);
  g.x = fromX;
  g.y = fromY;
  g.rotation = angle;
  g.fillStyle(color, 0.55);
  g.fillTriangle(0, -width, len, -width * 0.25, len, width * 0.25);
  g.fillStyle(0xffffff, 0.85);
  g.fillRect(0, -width * 0.22, len, width * 0.44);
  g.setScale(0, 1);
  fx.scene.tweens.add({
    targets: g,
    scaleX: 1,
    scaleY: 1.35,
    alpha: 0,
    duration: fx.d(260),
    ease: "Quad.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** 横向能量波（横扫类技能） */
export function wave(fx: FxContext, x: number, y: number, dir: number, color: number, height = 90): void {
  const g = fx.scene.add.graphics().setDepth(fx.depth + 1);
  g.setBlendMode(Phaser.BlendModes.ADD);
  g.x = x;
  g.y = y;
  for (let i = 0; i < 3; i++) {
    g.fillStyle(i === 1 ? 0xffffff : color, 0.34 - i * 0.08);
    g.beginPath();
    g.arc(0, 0, height * (0.7 + i * 0.16), -0.72, 0.72, false);
    g.arc(0, 0, height * (0.55 + i * 0.16), 0.72, -0.72, true);
    g.closePath();
    g.fillPath();
  }
  g.rotation = dir > 0 ? 0 : Math.PI;
  fx.scene.tweens.add({
    targets: g,
    x: x + dir * 220,
    alpha: 0,
    scaleY: 1.25,
    duration: fx.d(300),
    ease: "Cubic.easeOut",
    onComplete: () => g.destroy(),
  });
}
