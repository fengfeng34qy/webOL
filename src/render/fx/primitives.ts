/** 战斗特效基础基元：刀光、冲击、震波、裂纹、爪痕、速度线。 */
import type { FxContext } from "./core";
import Phaser from "phaser";

/** 弧形刀光（月牙）：angle 为弧度，dir=1 顺时针、-1 逆时针 */
export function slashArc(fx: FxContext, 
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
  const g = fx.scene.add.graphics().setDepth(fx.useDepth(!!opts.ult));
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

  fx.scene.tweens.add({
    targets: g,
    rotation: g.rotation + arc * 0.85 * dir,
    scale: 1.12,
    alpha: 0,
    duration: fx.d(190),
    ease: "Cubic.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** 命中冲击：放射碎片 + 横向力线 + 中心闪光（不用整圆，避免像护盾） */
export function impact(fx: FxContext, x: number, y: number, color: number, power = 1): void {
  const depth = fx.depth;
  const p = Math.min(power, 1.6);
  const g = fx.scene.add.graphics().setDepth(depth);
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

  fx.scene.tweens.add({
    targets: g,
    scale: 1.45,
    alpha: 0,
    duration: fx.d(240),
    ease: "Cubic.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** 暴击爆点：更大更亮 */
export function critBurst(fx: FxContext, x: number, y: number): void {
  impact(fx, x, y, 0xffd76a, 1.7);
  const star = fx.scene.add.graphics().setDepth(fx.depth + 1);
  star.setBlendMode(Phaser.BlendModes.ADD);
  star.fillStyle(0xfff4c0, 0.95);
  star.fillCircle(x, y, 12);
  fx.scene.tweens.add({
    targets: star,
    scale: 2.6,
    alpha: 0,
    duration: fx.d(240),
    ease: "Quad.easeOut",
    onComplete: () => star.destroy(),
  });
}

/** 地面冲击波（压扁的椭圆环） */
export function shockwave(fx: FxContext, x: number, y: number, color: number, power = 1): void {
  const g = fx.scene.add.graphics().setDepth(fx.depth - 2);
  g.setBlendMode(Phaser.BlendModes.ADD);
  g.x = x;
  g.y = y;
  g.lineStyle(4, color, 0.9);
  g.strokeEllipse(0, 0, 52 * power, 19 * power);
  fx.scene.tweens.add({
    targets: g,
    scaleX: 5.2,
    scaleY: 3,
    alpha: 0,
    duration: fx.d(380),
    ease: "Quad.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** 尘土/碎石飞散 */
export function dust(fx: FxContext, x: number, y: number, color: number, count = 8, spread = 74): void {
  for (let i = 0; i < count; i++) {
    const r = 3 + Math.random() * 5.5;
    const c = fx.scene.add.circle(x + (Math.random() - 0.5) * spread * 0.5, y, r, color, 0.55);
    c.setDepth(fx.depth - 1);
    fx.scene.tweens.add({
      targets: c,
      x: c.x + (Math.random() - 0.5) * spread,
      y: c.y - 16 - Math.random() * 34,
      alpha: 0,
      scale: 1.8,
      duration: fx.d(380 + Math.random() * 240),
      ease: "Quad.easeOut",
      onComplete: () => c.destroy(),
    });
  }
}

/** 地面裂纹（重击） */
export function crack(fx: FxContext, x: number, y: number, color: number, width = 130): void {
  const g = fx.scene.add.graphics().setDepth(fx.depth - 2);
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
  fx.scene.tweens.add({
    targets: g,
    alpha: 0,
    duration: fx.d(520),
    ease: "Quad.easeIn",
    onComplete: () => g.destroy(),
  });
}

/** 妖爪：三道平行抓痕 */
export function claw(fx: FxContext, x: number, y: number, color: number, spread = 44): void {
  const g = fx.scene.add.graphics().setDepth(fx.depth + 1);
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
  fx.scene.tweens.add({
    targets: g,
    alpha: 0,
    x: 6,
    duration: fx.d(300),
    ease: "Cubic.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** 冲刺速度线：沿位移方向拉出的细长轨迹 */
export function speedLines(fx: FxContext, fromX: number, fromY: number, toX: number, toY: number, color: number): void {
  const angle = Phaser.Math.Angle.Between(fromX, fromY, toX, toY);
  const len = Phaser.Math.Distance.Between(fromX, fromY, toX, toY) * 0.9;
  const g = fx.scene.add.graphics().setDepth(fx.depth - 1);
  g.setBlendMode(Phaser.BlendModes.ADD);
  g.x = toX;
  g.y = toY;
  g.rotation = angle;
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 13;
    g.fillStyle(i === 1 || i === 2 ? 0xffffff : color, 0.28 + (i % 2) * 0.12);
    g.fillTriangle(0, off, -len, off - 5, -len, off + 5);
  }
  fx.scene.tweens.add({
    targets: g,
    alpha: 0,
    duration: fx.d(190),
    ease: "Quad.easeOut",
    onComplete: () => g.destroy(),
  });
}
