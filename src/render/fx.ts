import Phaser from "phaser";
import type { Element } from "../data/units";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./quality";

/** 五行特效配色 */
export const ELEMENT_COLOR: Record<Element, number> = {
  metal: 0xf0d080,
  wood: 0x8fd48a,
  water: 0x7fc8f0,
  fire: 0xff8a5c,
  earth: 0xd9b57a,
};

/** 战斗特效层：刀光、冲击、尘土、残影、弹道等程序化基元 */
export class FxLayer {
  private depth: number;
  private ultDepth: number;

  constructor(
    private scene: Phaser.Scene,
    private speedFn: () => number = () => 1,
    depthBase = 34,
  ) {
    this.depth = depthBase;
    this.ultDepth = depthBase + 22;
  }

  private d(ms: number): number {
    return Math.max(1, ms / Math.max(0.1, this.speedFn()));
  }

  private useDepth(ult: boolean): number {
    return ult ? this.ultDepth : this.depth;
  }

  /**
   * 粒子爆发工厂：复用 BootScene 生成的单张 "glow" 光斑纹理，
   * 通过 tint（职业色）、速度/角度/寿命/缩放/透明度配置出光球、火花、烟尘等效果。
   * 一次性喷发后自毁，不常驻。
   */
  private makeBurst(
    x: number,
    y: number,
    color: number,
    cfg: {
      count: number;
      speedMin: number;
      speedMax: number;
      lifetime: number;
      scaleStart: number;
      alphaStart: number;
      angleMin?: number;
      angleMax?: number;
      gravityY?: number;
      ult?: boolean;
      depth?: number;
    },
  ): Phaser.GameObjects.Particles.ParticleEmitter {
    const cap = cfg.count + 8;
    const emitter = this.scene.add.particles(x, y, "glow", {
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
      speed: { min: cfg.speedMin, max: cfg.speedMax },
      angle: { min: cfg.angleMin ?? 0, max: cfg.angleMax ?? 360 },
      lifespan: this.d(cfg.lifetime),
      scale: { start: cfg.scaleStart, end: 0 },
      alpha: { start: cfg.alphaStart, end: 0 },
      gravityY: cfg.gravityY ?? 0,
      emitting: false,
      maxAliveParticles: cap,
    });
    emitter.setDepth(cfg.depth ?? this.useDepth(!!cfg.ult));
    emitter.reserve(cap);
    emitter.explode(cfg.count);
    // 寿命结束后销毁发射器，避免残留（面板关闭也会按 depth 区间清理）
    this.scene.time.delayedCall(this.d(cfg.lifetime) + 140, () => {
      if (emitter.active) emitter.destroy();
    });
    return emitter;
  }

  /** 弧形刀光（月牙）：angle 为弧度，dir=1 顺时针、-1 逆时针 */
  slashArc(
    x: number,
    y: number,
    angle: number,
    color: number,
    opts: { radius?: number; width?: number; arc?: number; dir?: number; ult?: boolean; alpha?: number } = {},
  ): void {
    const r = opts.radius ?? 78;
    const w = opts.width ?? 20;
    const arc = opts.arc ?? 1.15;
    const dir = opts.dir ?? 1;
    const g = this.scene.add.graphics().setDepth(this.useDepth(!!opts.ult));
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.x = x;
    g.y = y;
    g.rotation = angle - (arc / 2) * dir;

    const draw = (rad: number, wid: number, alpha: number, tint: number) => {
      g.fillStyle(tint, alpha);
      g.beginPath();
      g.arc(0, 0, rad, 0, arc, false);
      g.arc(0, 0, Math.max(1, rad - wid), arc, 0, true);
      g.closePath();
      g.fillPath();
    };

    draw(r + w * 0.22, w * 0.5, 0.22 * (opts.alpha ?? 1), color);
    draw(r, w, 0.52 * (opts.alpha ?? 1), color);
    draw(r - w * 0.18, w * 0.26, 0.82 * (opts.alpha ?? 1), 0xffffff);

    this.scene.tweens.add({
      targets: g,
      rotation: g.rotation + arc * 0.85 * dir,
      scale: 1.12,
      alpha: 0,
      duration: this.d(190),
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 命中冲击：放射碎片 + 横向力线 + 中心闪光（不用整圆，避免像护盾） */
  impact(x: number, y: number, color: number, power = 1): void {
    const depth = this.depth;
    const p = Math.min(power, 1.6);
    const g = this.scene.add.graphics().setDepth(depth);
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.x = x;
    g.y = y;
    g.setScale(0.7);

    const n = Math.round(9 + 5 * p);
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.5;
      const len = (20 + Math.random() * 26) * (0.8 + 0.35 * p);
      const wid = 2.6 * p;
      g.fillStyle(i % 4 === 0 ? 0xffffff : color, 0.85);
      g.fillTriangle(
        Math.cos(a) * len,
        Math.sin(a) * len,
        Math.cos(a + 0.3) * wid,
        Math.sin(a + 0.3) * wid,
        Math.cos(a - 0.3) * wid,
        Math.sin(a - 0.3) * wid,
      );
    }

    for (const dir of [-1, 1]) {
      const l = (26 + Math.random() * 16) * p;
      g.fillStyle(0xffffff, 0.55);
      g.fillTriangle(dir * l, 0, 0, -3.2 * p, 0, 3.2 * p);
    }

    g.fillStyle(color, 0.34);
    g.fillCircle(0, 0, 26 * p);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(0, 0, 8 * p);

    this.scene.tweens.add({
      targets: g,
      scale: 1.45,
      alpha: 0,
      duration: this.d(240),
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 暴击爆点：更大更亮 */
  critBurst(x: number, y: number): void {
    this.impact(x, y, 0xffd76a, 1.7);
    const star = this.scene.add.graphics().setDepth(this.depth + 1);
    star.setBlendMode(Phaser.BlendModes.ADD);
    star.fillStyle(0xfff4c0, 0.95);
    star.fillCircle(x, y, 12);
    this.scene.tweens.add({
      targets: star,
      scale: 2.6,
      alpha: 0,
      duration: this.d(240),
      ease: "Quad.easeOut",
      onComplete: () => star.destroy(),
    });
  }

  /** 地面冲击波（压扁的椭圆环） */
  shockwave(x: number, y: number, color: number, power = 1): void {
    const g = this.scene.add.graphics().setDepth(this.depth - 2);
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.x = x;
    g.y = y;
    g.lineStyle(4, color, 0.9);
    g.strokeEllipse(0, 0, 52 * power, 19 * power);
    this.scene.tweens.add({
      targets: g,
      scaleX: 5.2,
      scaleY: 3,
      alpha: 0,
      duration: this.d(380),
      ease: "Quad.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 尘土/碎石飞散 */
  dust(x: number, y: number, color: number, count = 8, spread = 74): void {
    for (let i = 0; i < count; i++) {
      const r = 3 + Math.random() * 5.5;
      const c = this.scene.add.circle(x + (Math.random() - 0.5) * spread * 0.5, y, r, color, 0.55);
      c.setDepth(this.depth - 1);
      this.scene.tweens.add({
        targets: c,
        x: c.x + (Math.random() - 0.5) * spread,
        y: c.y - 16 - Math.random() * 34,
        alpha: 0,
        scale: 1.8,
        duration: this.d(380 + Math.random() * 240),
        ease: "Quad.easeOut",
        onComplete: () => c.destroy(),
      });
    }
  }

  /** 地面裂纹（重击） */
  crack(x: number, y: number, color: number, width = 130): void {
    const g = this.scene.add.graphics().setDepth(this.depth - 2);
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(3.5, color, 0.9);
    const pts: number[][] = [[0, 0]];
    let cx = 0;
    for (let i = 1; i <= 6; i++) {
      cx += (width / 6) * (0.7 + Math.random() * 0.6);
      pts.push([cx, (Math.random() - 0.5) * 8]);
    }
    g.beginPath();
    g.moveTo(x + pts[0][0], y + pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(x + p[0], y + p[1]);
    g.strokePath();
    for (let i = 0; i < 3; i++) {
      const bx = x + width * (0.25 + 0.25 * i);
      g.lineStyle(1.6, color, 0.7);
      g.lineBetween(bx, y, bx + (Math.random() - 0.5) * 26, y + 10 + Math.random() * 8);
    }
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: this.d(520),
      ease: "Quad.easeIn",
      onComplete: () => g.destroy(),
    });
  }

  /** 妖爪：三道平行抓痕 */
  claw(x: number, y: number, color: number, spread = 44): void {
    const g = this.scene.add.graphics().setDepth(this.depth + 1);
    g.setBlendMode(Phaser.BlendModes.ADD);
    for (let i = -1; i <= 1; i++) {
      g.lineStyle(13, color, 0.22);
      g.beginPath();
      g.moveTo(x - 56 + i * spread * 0.3, y - 66 + i * spread);
      g.lineTo(x + 48 + i * spread * 0.3, y + 46 + i * spread);
      g.strokePath();
      g.lineStyle(5.5, i === 0 ? 0xffffff : color, 0.9);
      g.beginPath();
      g.moveTo(x - 56 + i * spread * 0.3, y - 66 + i * spread);
      g.lineTo(x + 48 + i * spread * 0.3, y + 46 + i * spread);
      g.strokePath();
    }
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      x: 6,
      duration: this.d(300),
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 冲刺速度线：沿位移方向拉出的细长轨迹 */
  speedLines(fromX: number, fromY: number, toX: number, toY: number, color: number): void {
    const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
    const len = Phaser.Math.Distance.Between(fromX, fromY, toX, toY) * 0.9;
    const g = this.scene.add.graphics().setDepth(this.depth - 1);
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.x = toX;
    g.y = toY;
    g.rotation = angle;
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 13;
      g.fillStyle(i === 1 || i === 2 ? 0xffffff : color, 0.28 + (i % 2) * 0.12);
      g.fillTriangle(0, off, -len, off - 5, -len, off + 5);
    }
    this.scene.tweens.add({
      targets: g,
      alpha: 0,
      duration: this.d(190),
      ease: "Quad.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 残影：拷贝立绘快照并淡出 */
  afterimage(image: Phaser.GameObjects.Image, tint = 0x9fe8ff): void {
    const ghost = this.scene.add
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
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: this.d(240),
      ease: "Quad.easeOut",
      onComplete: () => ghost.destroy(),
    });
  }

  /** 受击闪白：叠加亮层（保住立绘轮廓，不糊成剪影） */
  hitFlash(image: Phaser.GameObjects.Image): void {
    const parent = image.parentContainer;
    const ghost = this.scene.add
      .image(image.x + (parent ? parent.x : 0), image.y + (parent ? parent.y : 0), image.texture.key)
      .setOrigin(image.originX, image.originY)
      .setScale(image.scaleX, image.scaleY)
      .setFlipX(image.flipX)
      .setDepth(this.depth + 3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.95);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: this.d(120),
      ease: "Quad.easeOut",
      onComplete: () => ghost.destroy(),
    });
  }

  /** 施法聚气：收缩光环 + 上升粒子 */
  castAura(x: number, y: number, color: number, radius = 62): void {
    const ring = this.scene.add.graphics().setDepth(this.depth);
    ring.setBlendMode(Phaser.BlendModes.ADD);
    ring.x = x;
    ring.y = y;
    ring.lineStyle(2.5, color, 0.85);
    ring.strokeCircle(0, 0, radius);
    this.scene.tweens.add({
      targets: ring,
      scale: 0.45,
      alpha: 0,
      duration: this.d(240),
      ease: "Quad.easeIn",
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      const dot = this.scene.add.circle(px, py, 3.4, color, 0.9).setDepth(this.depth);
      dot.setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: dot,
        x,
        y,
        alpha: 0,
        duration: this.d(230),
        ease: "Quad.easeIn",
        onComplete: () => dot.destroy(),
      });
    }
  }

  embers(x: number, y: number, color: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const c = this.scene.add
        .circle(x + (Math.random() - 0.5) * 52, y + (Math.random() - 0.5) * 14, 2.2 + Math.random() * 2.4, color, 0.9)
        .setDepth(this.depth);
      c.setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: c,
        y: c.y - 36 - Math.random() * 44,
        x: c.x + (Math.random() - 0.5) * 18,
        alpha: 0,
        duration: this.d(420 + Math.random() * 320),
        ease: "Quad.easeOut",
        onComplete: () => c.destroy(),
      });
    }
  }

  /** 箭矢（带拖尾与命中爆裂），返回飞行耗时 */
  arrow(fromX: number, fromY: number, toX: number, toY: number, color = 0x9fe8b0): Promise<void> {
    const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
    const arrow = this.scene.add.container(fromX, fromY).setDepth(this.depth + 2);
    const g = this.scene.add.graphics();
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
    const muzzle = this.scene.add
      .image(fromX, fromY, "glow")
      .setTint(color)
      .setDepth(this.depth + 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(46, 46)
      .setAlpha(0.95);
    this.scene.tweens.add({
      targets: muzzle,
      displayWidth: 96,
      displayHeight: 96,
      alpha: 0,
      duration: this.d(260),
      ease: "Quad.easeOut",
      onComplete: () => muzzle.destroy(),
    });

    // 拖尾：职业色光斑（glow 纹理）替代小圆点，更亮更明显
    const trail = this.scene.time.addEvent({
      delay: Math.max(14, 18 / Math.max(0.1, this.speedFn())),
      loop: true,
      callback: () => {
        const p = this.scene.add
          .image(arrow.x, arrow.y, "glow")
          .setTint(color)
          .setDepth(this.depth + 1)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(26, 26)
          .setAlpha(0.9);
        this.scene.tweens.add({
          targets: p,
          alpha: 0,
          displayWidth: 5,
          displayHeight: 5,
          duration: this.d(260),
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
      const flight = this.d(170 + dist * 0.28);

      this.scene.tweens.add({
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
          this.makeBurst(toX, toY, color, {
            count: 20,
            speedMin: 90,
            speedMax: 230,
            lifetime: 380,
            scaleStart: 0.52,
            alphaStart: 1,
          });
          // 命中冲击环：细圆环快速扩散
          const ring = this.scene.add
            .circle(toX, toY, 10)
            .setStrokeStyle(2.5, color, 0.95)
            .setDepth(this.depth + 1);
          ring.setBlendMode(Phaser.BlendModes.ADD);
          this.scene.tweens.add({
            targets: ring,
            scale: 4.2,
            alpha: 0,
            duration: this.d(300),
            ease: "Quad.easeOut",
            onComplete: () => ring.destroy(),
          });
          // 命中闪白核心
          const flash = this.scene.add
            .image(toX, toY, "glow")
            .setTint(0xffffff)
            .setDepth(this.depth + 2)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDisplaySize(40, 40)
            .setAlpha(0.95);
          this.scene.tweens.add({
            targets: flash,
            displayWidth: 90,
            displayHeight: 90,
            alpha: 0,
            duration: this.d(220),
            onComplete: () => flash.destroy(),
          });

          // 箭插入目标，略微下倾后停留，再淡出（不阻塞战斗演出）
          this.scene.tweens.add({
            targets: arrow,
            rotation: arrow.rotation + 0.18,
            scale: 0.86,
            duration: this.d(90),
            ease: "Quad.easeOut",
            onComplete: () => {
              this.scene.tweens.add({
                targets: arrow,
                alpha: 0,
                delay: this.d(260),
                duration: this.d(220),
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
  orb(fromX: number, fromY: number, toX: number, toY: number, color = 0xc0a0ff, radius = 9): Promise<void> {
    // 光球核心：单张 glow 光斑（职业色）+ 白色亮核，全部 ADD 叠加
    const halo = this.scene.add
      .image(fromX, fromY, "glow")
      .setTint(color)
      .setDepth(this.depth + 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(radius * 5.2, radius * 5.2)
      .setAlpha(0.75);
    const core = this.scene.add
      .image(fromX, fromY, "glow")
      .setTint(0xffffff)
      .setDepth(this.depth + 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(radius * 2, radius * 2);

    // 拖尾：跟随光球持续喷发的职业色光斑粒子（寿命短、缩放与透明度衰减）
    const trail = this.scene.add.particles(fromX, fromY, "glow", {
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
      speed: { min: 4, max: 22 },
      lifespan: this.d(280),
      scale: { start: radius * 0.05, end: 0 },
      alpha: { start: 0.6, end: 0 },
      frequency: this.d(24),
      maxAliveParticles: 40,
    });
    trail.setDepth(this.depth);
    trail.reserve(40);
    trail.start();

    const proxy = { x: fromX, y: fromY };
    return new Promise((resolve) => {
      const dist = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
      this.scene.tweens.add({
        targets: proxy,
        x: toX,
        y: toY,
        duration: this.d(180 + dist * 0.28),
        ease: "Sine.easeIn",
        onUpdate: () => {
          halo.setPosition(proxy.x, proxy.y);
          core.setPosition(proxy.x, proxy.y);
          trail.setPosition(proxy.x, proxy.y);
        },
        onComplete: () => {
          trail.stop();
          // 命中瞬间职业色光斑粒子四散
          this.makeBurst(toX, toY, color, {
            count: 10,
            speedMin: 40,
            speedMax: 130,
            lifetime: 340,
            scaleStart: radius * 0.06,
            alphaStart: 0.7,
          });
          // 粒子余辉自然消散后再销毁发射器，不阻塞战斗演出
          this.scene.time.delayedCall(this.d(300), () => {
            if (trail.active) trail.destroy();
          });
          // 命中闪一下再收
          this.scene.tweens.add({
            targets: [halo, core],
            alpha: 0,
            scale: 1.4,
            duration: this.d(140),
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
  beam(fromX: number, fromY: number, toX: number, toY: number, color: number, width = 10): void {
    const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
    const len = Phaser.Math.Distance.Between(fromX, fromY, toX, toY);
    const g = this.scene.add.graphics().setDepth(this.depth + 1);
    g.setBlendMode(Phaser.BlendModes.ADD);
    g.x = fromX;
    g.y = fromY;
    g.rotation = angle;
    g.fillStyle(color, 0.55);
    g.fillTriangle(0, -width, len, -width * 0.25, len, width * 0.25);
    g.fillStyle(0xffffff, 0.85);
    g.fillRect(0, -width * 0.22, len, width * 0.44);
    g.setScale(0, 1);
    this.scene.tweens.add({
      targets: g,
      scaleX: 1,
      scaleY: 1.35,
      alpha: 0,
      duration: this.d(260),
      ease: "Quad.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  /** 横向能量波（横扫类技能） */
  wave(x: number, y: number, dir: number, color: number, height = 90): void {
    const g = this.scene.add.graphics().setDepth(this.depth + 1);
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
    this.scene.tweens.add({
      targets: g,
      x: x + dir * 220,
      alpha: 0,
      scaleY: 1.25,
      duration: this.d(300),
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  screenFlash(color: number, alpha = 0.35): void {
    const w = LOGICAL_WIDTH;
    const h = LOGICAL_HEIGHT;
    const rect = this.scene.add
      .rectangle(0, 0, w, h, color, alpha)
      .setOrigin(0)
      .setDepth(this.ultDepth + 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: rect,
      alpha: 0,
      duration: this.d(280),
      ease: "Quad.easeOut",
      onComplete: () => rect.destroy(),
    });
  }

  /** 施法时角色附近的技能名淡入 */
  skillPop(x: number, y: number, text: string, color: string): void {
    const t = this.scene.add
      .text(x, y, text, {
        fontSize: "18px",
        color,
        stroke: "#0b0e14",
        strokeThickness: 4,
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setDepth(this.ultDepth)
      .setAlpha(0)
      .setScale(0.8);
    this.scene.tweens.add({
      targets: t,
      alpha: 1,
      scale: 1,
      y: y - 14,
      duration: this.d(180),
      ease: "Back.easeOut",
      onComplete: () => {
        this.scene.tweens.add({
          targets: t,
          alpha: 0,
          y: y - 34,
          delay: this.d(380),
          duration: this.d(260),
          onComplete: () => t.destroy(),
        });
      },
    });
  }

  // ---------- 技能连段增强特效（tier: 0 普攻 / 1 技能 / 2 绝技） ----------

  /** 起手蓄力：脚下旋环 + 上升光点，档次越高环越多、光点越密。 */
  chargeAura(x: number, y: number, color: number, tier: 0 | 1 | 2): void {
    if (tier === 0) return; // 普攻保持轻量，不加蓄力
    const depth = this.useDepth(tier === 2);
    const rings = tier === 2 ? 2 : 1;
    for (let i = 0; i < rings; i++) {
      const ring = this.scene.add.graphics().setDepth(depth + i);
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
      this.scene.tweens.add({
        targets: ring,
        scale: 1,
        alpha: 1,
        rotation: tier === 2 ? Math.PI : Math.PI * 0.5,
        duration: this.d(tier === 2 ? 420 : 300),
        delay: this.d(i * 70),
        ease: "Cubic.easeOut",
        onComplete: () => {
          this.scene.tweens.add({
            targets: ring,
            alpha: 0,
            scale: 1.25,
            duration: this.d(220),
            onComplete: () => ring.destroy(),
          });
        },
      });
    }
    const motes = tier === 2 ? 10 : 6;
    for (let i = 0; i < motes; i++) {
      const px = x + (Math.random() - 0.5) * 70;
      const m = this.scene.add
        .circle(px, y + 6, 1.5 + Math.random() * 1.5, color, 0.85)
        .setDepth(depth)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: m,
        y: y - 34 - Math.random() * 30,
        alpha: 0,
        duration: this.d(420 + Math.random() * 220),
        delay: this.d(i * 24),
        ease: "Sine.easeOut",
        onComplete: () => m.destroy(),
      });
    }
  }

  /** 流畅挥砍拖尾：多层错相弧光沿 dir 方向扫过，比单层刀光更柔顺有速度感。 */
  slashSweep(x: number, y: number, dir: number, color: number, tier: 0 | 1 | 2): void {
    const depth = this.useDepth(tier === 2);
    const layers = tier === 0 ? 2 : tier === 1 ? 3 : 4;
    const radius = tier === 2 ? 74 : 56;
    for (let i = 0; i < layers; i++) {
      const g = this.scene.add.graphics().setDepth(depth);
      const a = 0.5 - i * 0.1;
      g.lineStyle(tier === 2 ? 5 : 4, i === 0 ? 0xffffff : color, a);
      g.beginPath();
      g.arc(0, 0, radius - i * 5, -Math.PI * 0.62, Math.PI * 0.12, dir < 0);
      g.strokePath();
      g.setPosition(x, y).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: g,
        alpha: 1,
        scale: 1.05 + i * 0.04,
        duration: this.d(90),
        delay: this.d(i * 26),
        ease: "Quad.easeOut",
        onComplete: () => {
          this.scene.tweens.add({
            targets: g,
            alpha: 0,
            duration: this.d(150),
            onComplete: () => g.destroy(),
          });
        },
      });
    }
  }

  /** 命中冲击：扩散冲击环 + 放射线，crit/绝技更强烈，替代单点爆点的生硬感。 */
  impactBurst(x: number, y: number, color: number, tier: 0 | 1 | 2, crit: boolean): void {
    const depth = this.useDepth(tier === 2);
    const ring = this.scene.add.graphics().setDepth(depth);
    ring.lineStyle(3, color, 0.9);
    ring.strokeCircle(0, 0, 10);
    ring.setPosition(x, y).setScale(0.3).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ring,
      scale: tier === 2 ? 3.4 : crit ? 2.8 : 2.1,
      alpha: 0,
      duration: this.d(300),
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
    const rays = crit || tier === 2 ? 8 : 5;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + Math.random() * 0.3;
      const len = (tier === 2 ? 30 : 20) + Math.random() * 12;
      const ray = this.scene.add
        .rectangle(0, 0, len, 2, i % 2 ? 0xffffff : color, 0.85)
        .setOrigin(0, 0.5)
        .setPosition(x, y)
        .setRotation(a)
        .setDepth(depth)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: ray,
        x: x + Math.cos(a) * len * 1.4,
        y: y + Math.sin(a) * len * 1.4,
        alpha: 0,
        duration: this.d(240),
        ease: "Quad.easeOut",
        onComplete: () => ray.destroy(),
      });
    }
  }

  private flameImpact(x: number, y: number, variant: number): void {
    const ground = y + 34;
    if (variant === 0) {
      this.crack(x, ground, 0xff7a32, 150);
      this.shockwave(x, ground, 0xff8a3d, 1.4);
    } else if (variant === 3) {
      const sun = this.scene.add.circle(x, y - 12, 24, 0xffd168, 0.82)
        .setDepth(this.depth + 1).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: sun, scale: 2.4, alpha: 0, duration: this.d(360),
        ease: "Cubic.easeOut", onComplete: () => sun.destroy(),
      });
    }
    const flames = variant === 2 ? 3 : variant === 3 ? 7 : variant === 4 ? 9 : 5;
    const outerColor = variant === 4 ? 0x8b3cff : 0xff6b2c;
    const innerColor = variant === 4 ? 0xf0c4ff : 0xffa33d;
    for (let i = 0; i < flames; i++) {
      const px = x + (i - (flames - 1) / 2) * (variant === 2 ? 22 : 14);
      const height = 26 + Math.random() * (variant === 3 ? 54 : 32);
      const flame = this.scene.add.graphics().setDepth(this.depth + 1)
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
      this.scene.tweens.add({
        targets: flame, alpha: 0, scaleY: 0.35, y: 12,
        delay: this.d(i * 24), duration: this.d(330 + Math.random() * 130),
        ease: "Cubic.easeOut", onComplete: () => flame.destroy(),
      });
    }
    if (variant === 1) {
      for (let i = 0; i < 3; i++) {
        const px = x + (i - 1) * 34;
        const streak = this.scene.add.graphics().setDepth(this.depth + 2)
          .setBlendMode(Phaser.BlendModes.ADD);
        streak.fillStyle(0xff7a32, 0.45);
        streak.fillTriangle(px - 9, 0, px + 12, 0, px + 3, y - ground + 70);
        streak.fillStyle(0xffe0a0, 0.95);
        streak.fillTriangle(px - 3, 0, px + 3, 0, px + 1, y - ground + 48);
        this.scene.tweens.add({
          targets: streak, y: ground + 80, alpha: 0,
          delay: this.d(i * 70), duration: this.d(220), ease: "Quad.easeIn",
          onComplete: () => streak.destroy(),
        });
      }
    }
    this.makeBurst(x, y, variant === 4 ? 0xb66bff : 0xff8a3d, {
      count: variant === 3 ? 24 : 14, speedMin: 45, speedMax: 150,
      lifetime: 420, scaleStart: 0.45, alphaStart: 0.8, gravityY: 90,
    });
    this.embers(x, y, variant === 4 ? 0xd9a3ff : 0xffc06a, variant === 3 ? 14 : 8);
  }

  private lightningBolt(x: number, y: number, offset: number, alpha: number): void {
    const bolt = this.scene.add.graphics().setDepth(this.depth + 2)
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
    this.scene.tweens.add({
      targets: bolt, alpha: 0, duration: this.d(220), ease: "Quad.easeOut",
      onComplete: () => bolt.destroy(),
    });
  }

  private thunderImpact(x: number, y: number, variant: number): void {
    this.lightningBolt(x, y, -18, 0.95);
    if (variant !== 3) this.lightningBolt(x, y, 24, 0.7);
    if (variant === 4) {
      this.crack(x, y + 34, 0xd9c8ff, 190);
      this.shockwave(x, y + 34, 0xf0e8ff, 2.2);
      this.lightningBolt(x, y, -52, 0.8);
      this.lightningBolt(x, y, 58, 0.8);
    }
    if (variant === 1) {
      const halo = this.scene.add.circle(x, y - 6, 34, 0xffe8a8, 0.3)
        .setStrokeStyle(3, 0xfff3ca, 0.9).setDepth(this.depth + 1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: halo, scale: 2.8, alpha: 0, duration: this.d(380),
        ease: "Cubic.easeOut", onComplete: () => halo.destroy(),
      });
    }
    const rays = variant === 2 ? 12 : 7;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const ray = this.scene.add.rectangle(x, y, 28 + Math.random() * 22, 2.5, i % 2 ? 0xd9c8ff : 0xffffff, 0.9)
        .setOrigin(0, 0.5).setRotation(a).setDepth(this.depth + 1)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: ray, x: x + Math.cos(a) * 58, y: y + Math.sin(a) * 58,
        alpha: 0, duration: this.d(260), ease: "Quad.easeOut",
        onComplete: () => ray.destroy(),
      });
    }
    this.makeBurst(x, y, 0xb99aff, {
      count: 16, speedMin: 60, speedMax: 190, lifetime: 330,
      scaleStart: 0.5, alphaStart: 0.9,
    });
  }

  private rainImpact(x: number, y: number, dragonWave: boolean): void {
    for (let i = 0; i < 14; i++) {
      const px = x + (Math.random() - 0.5) * 100;
      const rain = this.scene.add.rectangle(px, y - 120 - Math.random() * 40, 1.6, 20 + Math.random() * 16, i % 3 ? 0x7fd8ff : 0xe7f8ff, 0.72)
        .setDepth(this.depth).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: rain, y: y + 24 + Math.random() * 22, alpha: 0,
        delay: this.d(Math.random() * 180), duration: this.d(300), ease: "Quad.easeIn",
        onComplete: () => rain.destroy(),
      });
    }
    this.shockwave(x, y + 34, 0x69cff5, dragonWave ? 1.7 : 1.1);
    this.makeBurst(x, y, 0x8fe4ff, {
      count: dragonWave ? 22 : 14, speedMin: 40, speedMax: dragonWave ? 180 : 120,
      lifetime: 440, scaleStart: 0.48, alphaStart: 0.85, gravityY: 110,
    });
    if (dragonWave) {
      for (let i = 0; i < 3; i++) {
        this.wave(x - 24 + i * 12, y + 16, i % 2 ? -1 : 1, i % 2 ? 0xe4f8ff : 0x4fb8ec, 64 + i * 12);
      }
    }
  }

  jiaolongImpact(x: number, y: number): Promise<void> {
    const body = this.scene.add.container(x, y + 54).setDepth(this.depth + 4);
    const nodes: Phaser.GameObjects.Arc[] = [];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const node = this.scene.add.circle(Math.sin(i * 0.72) * (9 - t * 4), -i * 7,
        12 - t * 8, i < 3 ? 0xe6fbff : i % 3 ? 0x61ccea : 0x2386c8, 0.94)
        .setBlendMode(Phaser.BlendModes.ADD);
      nodes.push(node);
      body.add(node);
    }
    const head = this.scene.add.graphics();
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
    this.rainImpact(x, y, false);
    return new Promise<void>((resolve) => {
      this.scene.tweens.add({
        targets: progress, t: 1, duration: this.d(360), ease: "Cubic.easeOut",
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
          this.rainImpact(x, y, true);
          this.shockwave(x, y + 34, 0xdff9ff, 2);
          this.impactBurst(x, y, 0x74d8f5, 2, false);
          resolve();
        },
      });
    });
  }

  spellImpact(x: number, y: number, skillId: string): void {
    if (skillId === "jiaolongchuhai") {
      this.rainImpact(x, y, true);
      return;
    }
    if (skillId === "diyuliehuo") this.flameImpact(x, y, 0);
    else if (skillId === "tianleinuhuo") this.flameImpact(x, y, 1);
    else if (skillId === "sanweizhenhuo") this.flameImpact(x, y, 2);
    else if (skillId === "liehuojiaoyang") this.flameImpact(x, y, 3);
    else if (skillId === "jiuyinchunhuo") this.flameImpact(x, y, 4);
    else if (skillId === "leitingpili") this.thunderImpact(x, y, 0);
    else if (skillId === "rizhaoguanghua") this.thunderImpact(x, y, 1);
    else if (skillId === "leishennuji") this.thunderImpact(x, y, 2);
    else if (skillId === "dianshanleiming") this.thunderImpact(x, y, 3);
    else if (skillId === "tianzhudimie") this.thunderImpact(x, y, 4);
    else if (skillId === "longjuanyuji") this.rainImpact(x, y, false);
    else if (skillId === "longtengshuijian") this.rainImpact(x, y, true);
    else if (skillId === "longxiaojiusian") this.rainImpact(x, y, true);
  }

  /** 五行单体法术：起手聚气 → 属性光球飞向目标 → 命中爆裂 */
  spellSingle(
    fromX: number, fromY: number, toX: number, toY: number, element: Element,
  ): Promise<void> {
    const color = ELEMENT_COLOR[element];
    this.castAura(fromX, fromY, color, 58);
    return this.orb(fromX, fromY, toX, toY, color, 12).then(() => {
      this.impactBurst(toX, toY, color, 1, false);
    });
  }

  /**
   * 沧浪诀·九龙冰封：九条水龙从天而降俯冲向所有目标，水流凝冰、冰封爆发。
   * ——对应大话西游2龙宫「九龙冰封」：巨大水流化作冰块袭击并冰封敌人。
   * 每条龙是一条 S 形摆动的冰蓝龙身 + 龙头，从画面上方俯冲到指定目标点。
   */
  canglangDragons(
    targets: Array<{ x: number; y: number }>,
    fromX = 480,
  ): Promise<void> {
    const DEEP = 0x2f7fbf;  // 深水蓝
    const WAVE = 0x6fc8f0;  // 浪花蓝
    const ICE = 0xaee6ff;   // 冰蓝
    const FOAM = 0xe8f8ff;  // 泡沫白
    const depths = this.depth;

    // 九条龙：均匀分配到目标（目标少时多条龙砸同一目标，形成合围）
    const DRAGONS = 9;
    const flights: Promise<void>[] = [];
    for (let d = 0; d < DRAGONS; d++) {
      const target = targets.length ? targets[d % targets.length] : { x: fromX, y: 270 };
      const startX = 90 + ((d * 103) % 780); // 天穹各方位
      const startY = -50 - (d % 3) * 26;
      const endX = target.x + (Math.random() - 0.5) * 30;
      const endY = target.y - 40 + (Math.random() - 0.5) * 16;
      const delay = d * 45 + Math.random() * 40;

      // 龙身：用一串重叠的圆点组成连续水龙，沿俯冲方向带 S 形摆动
      const body = this.scene.add.container(startX, startY).setDepth(depths);
      const segments = 18;
      const nodes: Phaser.GameObjects.Arc[] = [];
      for (let s = 0; s < segments; s++) {
        const t = s / (segments - 1);
        // 龙头粗、龙尾细，圆点重叠（间距7 < 半径和）形成连绵龙身
        const r = (s === 0 ? 12 : 5 + (1 - t) * 7) * (1 - t * 0.45);
        const col = s < 2 ? FOAM : s < 5 ? ICE : s % 2 ? WAVE : DEEP;
        const node = this.scene.add
          .circle(0, s * 7, r, col, 0.9 - t * 0.3)
          .setBlendMode(Phaser.BlendModes.ADD);
        nodes.push(node);
        body.add(node);
      }
      // 龙角/须：两根向前的小尖刺
      const horn = this.scene.add.graphics();
      horn.fillStyle(FOAM, 0.9);
      horn.fillPoints([
        new Phaser.Math.Vector2(-10, 2), new Phaser.Math.Vector2(-16, -16), new Phaser.Math.Vector2(-3, -4),
      ], true);
      horn.fillPoints([
        new Phaser.Math.Vector2(10, 2), new Phaser.Math.Vector2(16, -16), new Phaser.Math.Vector2(3, -4),
      ], true);
      horn.setBlendMode(Phaser.BlendModes.ADD);
      body.add(horn);
      body.setRotation(Math.PI); // 龙头朝下俯冲

      flights.push(new Promise<void>((resolve) => {
        // 俯冲：Cubic.easeIn 加速下坠，龙身在 onUpdate 里做 S 形摆动
        this.scene.tweens.add({
          targets: body,
          x: endX,
          y: endY,
          duration: this.d(420 + Math.random() * 120),
          delay: this.d(delay),
          ease: "Cubic.easeIn",
          onUpdate: (tw) => {
            // 龙身节点 S 形摆动
            const p = tw.progress;
            nodes.forEach((n, i) => {
              n.x = Math.sin(p * 12 + i * 0.7) * (4 - i * 0.25);
            });
          },
          onComplete: () => {
            // 龙头触地：散成水花后销毁
            for (let k = 0; k < 5; k++) {
              const a = Math.random() * Math.PI * 2;
              const sp = this.scene.add
                .circle(endX, endY, 2 + Math.random() * 3, k % 2 ? ICE : FOAM, 0.9)
                .setDepth(depths + 1)
                .setBlendMode(Phaser.BlendModes.ADD);
              this.scene.tweens.add({
                targets: sp,
                x: endX + Math.cos(a) * 26,
                y: endY + Math.sin(a) * 20,
                alpha: 0,
                duration: this.d(260),
                onComplete: () => sp.destroy(),
              });
            }
            body.destroy(true);
            resolve();
          },
        });
      }));
    }

    // 全场冰蓝闪光压场
    this.screenFlash(ICE, 0.2);
    return Promise.all(flights).then(() => undefined);
  }

  /**
   * 沧浪诀命中：冰封爆发——地面冰柱升起后炸裂 + 冰晶四散 + 冰封罩。
   * 每个被命中目标都会调用，形成群体冰封而非单点命中。
   */
  canglangImpact(x: number, y: number): void {
    const WAVE = 0x6fc8f0;
    const ICE = 0xaee6ff;
    const FOAM = 0xe8f8ff;

    // 1) 地面冰柱升起（尖锐菱形冰锥，从下往上刺出）
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * 13 + (Math.random() - 0.5) * 8;
      const tall = 34 + Math.random() * 30;
      const spike = this.scene.add.graphics().setDepth(this.depth + 1);
      spike.fillStyle(i % 2 ? ICE : WAVE, 0.92);
      spike.fillPoints([
        new Phaser.Math.Vector2(0, -tall),      // 尖顶
        new Phaser.Math.Vector2(6, 6),          // 右底
        new Phaser.Math.Vector2(-6, 6),         // 左底
      ], true);
      spike.setPosition(x + ox, y + 30).setScale(1, 0.1).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({
        targets: spike,
        scaleY: 1,
        duration: this.d(200),
        delay: this.d(i * 25),
        ease: "Back.easeOut",
        onComplete: () => {
          // 冰柱炸裂
          this.scene.tweens.add({
            targets: spike,
            alpha: 0,
            scaleY: 0.4,
            y: spike.y - 12,
            duration: this.d(300),
            ease: "Quad.easeOut",
            onComplete: () => spike.destroy(),
          });
        },
      });
    }

    // 2) 冰封罩：短暂包裹目标的半透明冰蓝椭圆，随后碎裂淡出
    const shell = this.scene.add.graphics().setDepth(this.depth);
    shell.fillStyle(ICE, 0.28);
    shell.fillEllipse(0, 0, 54, 92);
    shell.lineStyle(2, FOAM, 0.85);
    shell.strokeEllipse(0, 0, 54, 92);
    shell.setPosition(x, y).setScale(0.5).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: shell,
      scaleX: 1, scaleY: 1, alpha: 0.9,
      duration: this.d(160),
      ease: "Cubic.easeOut",
      onComplete: () => {
        this.scene.tweens.add({
          targets: shell,
          alpha: 0,
          scaleX: 1.2, scaleY: 1.1,
          duration: this.d(340),
          ease: "Sine.easeOut",
          onComplete: () => shell.destroy(),
        });
      },
    });

    // 3) 冰晶炸裂：12 枚菱形碎冰四散
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const len = 8 + Math.random() * 8;
      const shard = this.scene.add.graphics().setDepth(this.depth + 2);
      shard.fillStyle(i % 3 === 0 ? FOAM : ICE, 0.95);
      shard.fillPoints([
        new Phaser.Math.Vector2(len, 0),
        new Phaser.Math.Vector2(0, -3.2),
        new Phaser.Math.Vector2(-len * 0.5, 0),
        new Phaser.Math.Vector2(0, 3.2),
      ], true);
      shard.setPosition(x, y).setRotation(a).setBlendMode(Phaser.BlendModes.ADD);
      const dist = 42 + Math.random() * 38;
      this.scene.tweens.add({
        targets: shard,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        rotation: a + 1.2,
        alpha: 0,
        duration: this.d(440 + Math.random() * 200),
        ease: "Quad.easeOut",
        onComplete: () => shard.destroy(),
      });
    }

    // 4) 扩散冰环
    const ring = this.scene.add.graphics().setDepth(this.depth);
    ring.lineStyle(3, WAVE, 0.85);
    ring.strokeEllipse(0, 0, 24, 12);
    ring.setPosition(x, y).setScale(0.4).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ring,
      scaleX: 5, scaleY: 2.6, alpha: 0.8,
      duration: this.d(280),
      ease: "Cubic.easeOut",
      onComplete: () => {
        this.scene.tweens.add({
          targets: ring, alpha: 0, duration: this.d(300),
          onComplete: () => ring.destroy(),
        });
      },
    });
  }

  /** 五行群体法术：起手聚气 → 向所有目标同时射出光球 → 场地波纹 */
  spellAll(
    fromX: number, fromY: number, targets: Array<{ x: number; y: number }>, element: Element,
  ): Promise<void> {
    const color = ELEMENT_COLOR[element];
    this.castAura(fromX, fromY, color, 72);
    return Promise.all(
      targets.map((t) => this.orb(fromX, fromY, t.x, t.y, color, 10).then(() => {
        this.impactBurst(t.x, t.y, color, 0, false);
      })),
    ).then(() => {
      const dir = targets.length ? Math.sign(targets[0].x - fromX) || 1 : 1;
      this.wave(fromX, fromY, dir, color, 110);
    });
  }
}
