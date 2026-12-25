import Phaser from "phaser";
import { paintGate } from "./titleArt";
import { canvasTexture } from "./quality";

/** 世界地图（青云山门图）专用美术：夜墨卷轴、墨色地景、玉印节点、UI 元件 */

/** 世界地图区域：铺满整个画布 */
export const MAP = { x: 0, y: 0, w: 960, h: 540 } as const;

const KEY = {
  paper: "m_paper",
  crane: "m_crane",
} as const;

function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ensureMapTextures(scene: Phaser.Scene): void {
  // 夜墨纸面：冷青底 + 纤维 + 墨晕 + 四边焦墨
  canvasTexture(scene, KEY.paper, MAP.w, MAP.h, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, w * 0.2, h);
    base.addColorStop(0, "#0e1d2b");
    base.addColorStop(0.55, "#0b1825");
    base.addColorStop(1, "#08121d");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // 右上月光透纸
    const glow = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, w * 0.5);
    glow.addColorStop(0, "rgba(214,199,160,0.1)");
    glow.addColorStop(1, "rgba(214,199,160,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const rand = rnd(613);
    // 纸纤维
    for (let i = 0; i < 420; i++) {
      const y = rand() * h;
      const x = rand() * w;
      const len = 10 + rand() * 90;
      ctx.strokeStyle = `rgba(226,236,244,${0.006 + rand() * 0.016})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rand() - 0.5) * 2);
      ctx.stroke();
    }
    // 墨晕
    ctx.filter = "blur(26px)";
    for (let i = 0; i < 7; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 60 + rand() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(4,10,18,0.35)");
      g.addColorStop(1, "rgba(4,10,18,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";

    // 四边焦墨
    const edge = 34;
    const sides: Array<[number, number, number, number, number, number]> = [
      [0, 0, w, edge, 0, 0],
      [0, h - edge, w, edge, 0, h],
    ];
    for (const [x, y, ww, hh, , gy0] of sides) {
      const g = ctx.createLinearGradient(0, gy0, 0, gy0 === 0 ? edge : h - edge);
      g.addColorStop(0, "rgba(2,6,12,0.72)");
      g.addColorStop(1, "rgba(2,6,12,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, ww, hh);
    }
    for (const [gx0] of [
      [0],
      [w],
    ] as Array<[number]>) {
      const g = ctx.createLinearGradient(gx0, 0, gx0 === 0 ? edge : w - edge, 0);
      g.addColorStop(0, "rgba(2,6,12,0.68)");
      g.addColorStop(1, "rgba(2,6,12,0)");
      ctx.fillStyle = g;
      ctx.fillRect(gx0 === 0 ? 0 : w - edge, 0, edge, h);
    }
  });

  // 木轴：横向渐变 + 纵向木纹


  // 白鹤剪影
  canvasTexture(scene, KEY.crane, 52, 30, (ctx) => {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineCap = "round";
    // 身体
    ctx.beginPath();
    ctx.ellipse(24, 16, 9, 4.4, -0.08, 0, Math.PI * 2);
    ctx.fill();
    // 颈与喙
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(31, 14);
    ctx.quadraticCurveTo(38, 9, 43, 5);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(43, 5);
    ctx.lineTo(48, 5.6);
    ctx.stroke();
    // 双翼
    ctx.beginPath();
    ctx.moveTo(24, 12);
    ctx.quadraticCurveTo(13, -2, 2, 8);
    ctx.quadraticCurveTo(14, 8, 24, 14);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, 14);
    ctx.quadraticCurveTo(15, 25, 4, 24);
    ctx.quadraticCurveTo(15, 18, 24, 14);
    ctx.fill();
    // 尾
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 17);
    ctx.lineTo(7, 22);
    ctx.stroke();
  });
}

/* ---------------- 卷轴 ---------------- */

export interface ScrollParts {
  paper: Phaser.GameObjects.Image;
}

export function paintScroll(scene: Phaser.Scene, paperKey: string = KEY.paper): ScrollParts {
  const cx = MAP.x + MAP.w / 2;
  const cy = MAP.y + MAP.h / 2;

  // 投影
  const shadow = scene.add.graphics().setDepth(1);
  for (let i = 6; i >= 1; i--) {
    shadow.fillStyle(0x01030a, 0.05);
    shadow.fillRoundedRect(MAP.x - i * 4, MAP.y - i * 3 + 6, MAP.w + i * 8, MAP.h + i * 6, 8);
  }

  const paper = scene.add
    .image(cx, cy, paperKey)
    .setDisplaySize(MAP.w, MAP.h)
    .setDepth(2);

  return { paper };

}

/* ---------------- 地景 ---------------- */

/** 石阶：沿曲线铺陈的石板，近大远小 */
export function paintSteps(
  g: Phaser.GameObjects.Graphics,
  curve: Phaser.Curves.QuadraticBezier,
  color: number,
  count = 18,
): void {
  // 底层淡影，串起整条路
  g.lineStyle(10, 0x02070d, 0.4);
  g.strokePoints(curve.getPoints(40), false);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const p = curve.getPoint(t);
    const next = curve.getPoint(Math.min(1, t + 1 / count));
    const dx = next.x - p.x;
    const dy = next.y - p.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const half = 9.5 - t * 4.5;
    const fwd = 5.2 - t * 1.8;
    g.fillStyle(color, 0.55 + (1 - t) * 0.3);
    g.beginPath();
    g.moveTo(p.x + nx * half - (dx / len) * fwd, p.y + ny * half - (dy / len) * fwd);
    g.lineTo(p.x - nx * half - (dx / len) * fwd, p.y - ny * half - (dy / len) * fwd);
    g.lineTo(p.x - nx * half * 0.86 + (dx / len) * fwd, p.y - ny * half * 0.86 + (dy / len) * fwd);
    g.lineTo(p.x + nx * half * 0.86 + (dx / len) * fwd, p.y + ny * half * 0.86 + (dy / len) * fwd);
    g.closePath();
    g.fillPath();
    g.lineStyle(1, 0x9db2cc, 0.08 + (1 - t) * 0.05);
    g.lineBetween(
      p.x + nx * half * 0.9 - (dx / len) * fwd,
      p.y + ny * half * 0.9 - (dy / len) * fwd,
      p.x - nx * half * 0.9 - (dx / len) * fwd,
      p.y - ny * half * 0.9 - (dy / len) * fwd,
    );
  }
}

/** 竹亭剪影 */
export function paintPavilion(
  g: Phaser.GameObjects.Graphics,
  x: number,
  groundY: number,
  s: number,
  color: number,
): void {
  g.fillStyle(color, 1);
  // 台基
  g.fillRect(x - 24 * s, groundY - 3 * s, 48 * s, 4 * s);
  // 柱
  for (const px of [-18, -6, 6, 18]) {
    g.fillRect(x + px * s - 1.4 * s, groundY - 22 * s, 2.8 * s, 20 * s);
  }
  // 飞檐
  g.beginPath();
  g.moveTo(x - 30 * s, groundY - 22 * s);
  g.lineTo(x - 22 * s, groundY - 32 * s);
  g.lineTo(x - 6 * s, groundY - 35 * s);
  g.lineTo(x + 6 * s, groundY - 35 * s);
  g.lineTo(x + 22 * s, groundY - 32 * s);
  g.lineTo(x + 30 * s, groundY - 22 * s);
  g.lineTo(x + 24 * s, groundY - 24 * s);
  g.lineTo(x + 8 * s, groundY - 27 * s);
  g.lineTo(x - 8 * s, groundY - 27 * s);
  g.lineTo(x - 24 * s, groundY - 24 * s);
  g.closePath();
  g.fillPath();
  // 宝顶
  g.fillRect(x - 1.5 * s, groundY - 40 * s, 3 * s, 6 * s);
  g.fillCircle(x, groundY - 41 * s, 2.2 * s);
  // 栏杆
  g.fillRect(x - 24 * s, groundY - 12 * s, 48 * s, 1.6 * s);
}

/** 试炼台：石台 + 两根灯柱 */
export function paintAltar(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
  color: number,
  lanternDepth: number,
): void {
  g.fillStyle(color, 1);
  g.fillEllipse(x, y + 2 * s, 168 * s, 30 * s);
  g.fillStyle(0x0a1522, 1);
  g.fillEllipse(x, y - 2 * s, 156 * s, 24 * s);
  g.lineStyle(1, 0x9db2cc, 0.2);
  g.strokeEllipse(x, y - 2 * s, 156 * s, 24 * s);
  g.lineStyle(1, 0x9db2cc, 0.12);
  g.strokeEllipse(x, y + 2 * s, 168 * s, 30 * s);
  // 台阶
  for (let i = 0; i < 3; i++) {
    g.fillStyle(color, 0.9);
    g.fillRect(x - (58 - i * 9) * s, y + (12 + i * 5) * s, (116 - i * 18) * s, 4 * s);
  }
  // 灯柱
  for (const px of [-64, 64]) {
    g.fillStyle(color, 1);
    g.fillRect(x + px * s - 2 * s, y - 34 * s, 4 * s, 30 * s);
    g.fillRect(x + px * s - 6 * s, y - 36 * s, 12 * s, 3 * s);
    const l = scene.add
      .image(x + px * s, y - 34 * s, "t_halo")
      .setScale(0.22 * s)
      .setTint(0xffa457)
      .setAlpha(0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(lanternDepth);
    scene.tweens.add({
      targets: l,
      alpha: 0.28,
      duration: 1900 + Math.random() * 800,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }
}

/** 墨松 */
export function paintPineInk(
  g: Phaser.GameObjects.Graphics,
  x: number,
  groundY: number,
  s: number,
  color: number,
): void {
  g.fillStyle(color, 1);
  // 主干
  g.beginPath();
  g.moveTo(x - 2.6 * s, groundY);
  g.lineTo(x - 1.5 * s, groundY - 22 * s);
  g.lineTo(x - 3.4 * s, groundY - 44 * s);
  g.lineTo(x - 1.2 * s, groundY - 62 * s);
  g.lineTo(x + 0.4 * s, groundY - 60 * s);
  g.lineTo(x + 1.1 * s, groundY - 42 * s);
  g.lineTo(x + 3.2 * s, groundY - 20 * s);
  g.lineTo(x + 3.4 * s, groundY);
  g.closePath();
  g.fillPath();
  // 松针层：不规则锯齿横枝
  const tiers: Array<[number, number, number]> = [
    [-2, 30, 20],
    [2, 44, 17],
    [-1, 57, 13],
    [1, 68, 8],
  ];
  for (const [dx, dy, w] of tiers) {
    const y = groundY - dy * s;
    const tx = x + dx * s;
    g.beginPath();
    g.moveTo(tx - w * s, y);
    g.lineTo(tx - w * 0.62 * s, y - 5 * s);
    g.lineTo(tx - w * 0.78 * s, y - 2.5 * s);
    g.lineTo(tx - w * 0.34 * s, y - 8 * s);
    g.lineTo(tx - w * 0.42 * s, y - 5 * s);
    g.lineTo(tx + w * 0.12 * s, y - 9.5 * s);
    g.lineTo(tx + w * 0.06 * s, y - 5.5 * s);
    g.lineTo(tx + w * 0.52 * s, y - 7.5 * s);
    g.lineTo(tx + w * 0.44 * s, y - 3.5 * s);
    g.lineTo(tx + w * 0.92 * s, y - 2 * s);
    g.lineTo(tx + w * s, y);
    g.closePath();
    g.fillPath();
  }
}

/* ---------------- 路径 ---------------- */

export function drawPath(
  g: Phaser.GameObjects.Graphics,
  curve: Phaser.Curves.QuadraticBezier,
): void {
  g.lineStyle(5, 0xe8d9a0, 0.035);
  g.strokePoints(curve.getPoints(48), false);
  g.lineStyle(1.1, 0xe8d9a0, 0.38);
  const pts = curve.getPoints(48);
  for (let i = 0; i < pts.length - 1; i += 3) {
    g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
  }
}

/* ---------------- 节点 ---------------- */

export interface NodeState {
  cleared: boolean;
  stars: number;
  locked: boolean;
}

export interface NodeView {
  container: Phaser.GameObjects.Container;
  halo: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  hint: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
}

export function makeNode(
  scene: Phaser.Scene,
  x: number,
  y: number,
  levelId: string,
  levelName: string,
  state: NodeState,
  depth = 12,
): NodeView {
  const c = scene.add.container(x, y).setDepth(depth);
  const jade = state.locked ? 0x1b2534 : state.cleared ? 0x1d4a3c : 0x163a3c;
  const rim = state.locked ? 0x46536a : state.cleared ? 0x6fd08a : 0xd8c084;

  const halo = scene.add
    .image(0, 0, "t_halo")
    .setScale(1.05)
    .setTint(state.locked ? 0x6a7f99 : 0xe8c884)
    .setAlpha(state.locked ? 0 : 0.35)
    .setBlendMode(Phaser.BlendModes.ADD);
  c.add(halo);

  const ring = scene.add.graphics();
  ring.fillStyle(jade, 0.96);
  ring.fillCircle(0, 0, 31);
  ring.fillStyle(0xffffff, 0.05);
  ring.fillCircle(-6, -8, 20);
  ring.lineStyle(1.6, rim, state.locked ? 0.5 : 0.95);
  ring.strokeCircle(0, 0, 31);
  ring.lineStyle(1, rim, state.locked ? 0.25 : 0.45);
  ring.strokeCircle(0, 0, 24);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ring.fillStyle(rim, state.locked ? 0.25 : 0.55);
    ring.fillCircle(Math.cos(a) * 27.5, Math.sin(a) * 27.5, 1.1);
  }
  c.add(ring);

  const label = scene.add
    .text(0, -1, levelId, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "18px",
      fontStyle: "bold",
      color: state.locked ? "#5a6a80" : "#f4e8c6",
    })
    .setOrigin(0.5);
  c.add(label);

  // 星
  const stars = scene.add.graphics();
  for (let i = 0; i < 3; i++) {
    const sx = -15 + i * 15;
    const earned = state.cleared && i < state.stars;
    drawStar(stars, sx, 44, 5.6, 2.4, earned ? 0xf0d080 : 0x5a6a86, earned ? 1 : 0.9);
    if (!earned && !state.cleared) {
      stars.lineStyle(1, 0x46536a, 0.5);
    }
  }
  if (state.locked) stars.setAlpha(0.35);
  c.add(stars);

  const name = scene.add
    .text(0, 64, levelName, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "14px",
      color: state.locked ? "#44506a" : state.cleared ? "#9fd8b4" : "#dfe8f2",
    })
    .setOrigin(0.5);
  c.add(name);

  const hintText = state.locked ? "云雾未开" : state.cleared ? "已通关 · 可重玩" : "点击玉印入山";
  const hint = scene.add
    .text(0, 82, hintText, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "11px",
      color: state.locked ? "#3a465c" : "#7f93ac",
    })
    .setOrigin(0.5)
    .setAlpha(0.9);
  c.add(hint);

  const zone = scene.add.zone(0, 20, 96, 130).setInteractive({ useHandCursor: !state.locked });
  c.add(zone);

  if (state.locked) {
    // 锁形图标
    const lock = scene.add.graphics();
    lock.lineStyle(1.6, 0x5a6a80, 0.9);
    lock.strokeRoundedRect(34, -34, 12, 10, 2);
    lock.beginPath();
    lock.arc(40, -34, 5.5, Math.PI, 0, false);
    lock.strokePath();
    c.add(lock);
  }

  return { container: c, halo, ring, label, name, hint, zone };
}

export function drawStar(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  color: number,
  alpha = 1,
): void {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  g.fillStyle(color, alpha);
  g.fillPoints(pts, true);
}

/* ---------------- UI ---------------- */

export interface CoinPill {
  container: Phaser.GameObjects.Container;
  setAmount: (n: number, pulse?: boolean) => void;
}

export function makeCoinPill(scene: Phaser.Scene, x: number, y: number, amount: number): CoinPill {
  const c = scene.add.container(x, y).setDepth(31);
  const w = 112;
  const h = 30;
  const g = scene.add.graphics();
  g.fillStyle(0x0b1622, 0.92);
  g.fillRoundedRect(-w, -h / 2, w, h, 15);
  g.lineStyle(1, 0x8a7448, 0.55);
  g.strokeRoundedRect(-w, -h / 2, w, h, 15);
  // 铜钱
  g.fillStyle(0xe0b45a, 1);
  g.fillCircle(-w + 19, 0, 9);
  g.fillStyle(0x0b1622, 1);
  g.fillRect(-w + 16, -3, 6, 6);
  g.lineStyle(1, 0x8a6a2a, 0.8);
  g.strokeCircle(-w + 19, 0, 9);
  c.add(g);

  const label = scene.add
    .text(-w + 36, 0, `${amount}`, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "15px",
      color: "#f0d080",
    })
    .setOrigin(0, 0.5);
  c.add(label);

  return {
    container: c,
    setAmount: (n: number, pulse = false) => {
      label.setText(`${n}`);
      if (pulse) {
        scene.tweens.add({
          targets: c,
          scale: 1.08,
          duration: 120,
          yoyo: true,
          ease: "Quad.easeOut",
        });
      }
    },
  };
}

export interface InkButton {
  container: Phaser.GameObjects.Container;
  setLabel: (s: string) => void;
}

export function makeInkButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: { size?: number; width?: number; align?: "left" | "right" } = {},
): InkButton {
  const size = opts.size ?? 15;
  const width = opts.width ?? 74;
  const align = opts.align ?? "left";
  const c = scene.add.container(x, y).setDepth(31);

  const text = scene.add
    .text(align === "left" ? 0 : -width, 0, label, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: `${size}px`,
      color: "#a8bbd0",
    })
    .setOrigin(0, 0.5);
  const line = scene.add
    .rectangle(align === "left" ? 0 : -width, size * 0.9, width, 1, 0xe8d9a0, 0.6)
    .setOrigin(0, 0.5)
    .setScale(0, 1);
  const zone = scene.add
    .zone(align === "left" ? width / 2 : -width / 2, 0, width + 24, size + 20)
    .setInteractive({ useHandCursor: true });
  c.add([text, line, zone]);

  zone.on("pointerover", () => {
    text.setColor("#f3e6bf");
    scene.tweens.add({ targets: line, scaleX: 1, duration: 200, ease: "Cubic.easeOut" });
  });
  zone.on("pointerout", () => {
    text.setColor("#a8bbd0");
    scene.tweens.add({ targets: line, scaleX: 0, duration: 160, ease: "Cubic.easeIn" });
  });
  zone.on("pointerdown", onClick);

  return { container: c, setLabel: (s: string) => text.setText(s) };
}

export interface Medallion {
  container: Phaser.GameObjects.Container;
}

export function makePortraitMedallion(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts: {
    portraitKey: string;
    name: string;
    sub: string;
    ringColor: number;
    fallbackChar: string;
  },
): Medallion {
  const c = scene.add.container(x, y).setDepth(31);
  const ring = scene.add.graphics();
  ring.fillStyle(0x08131f, 1);
  ring.fillCircle(0, 0, 24);
  c.add(ring);

  if (scene.textures.exists(opts.portraitKey)) {
    const img = scene.add.image(0, 0, opts.portraitKey).setDisplaySize(42, 42);
    c.add(img);
  } else {
    const t = scene.add
      .text(0, 0, opts.fallbackChar, {
        fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
        fontSize: "18px",
        color: "#dfe8f2",
      })
      .setOrigin(0.5);
    c.add(t);
  }

  const rim = scene.add.graphics();
  rim.lineStyle(1.6, opts.ringColor, 0.9);
  rim.strokeCircle(0, 0, 23);
  rim.lineStyle(1, 0x0a1420, 0.8);
  rim.strokeCircle(0, 0, 25);
  c.add(rim);

  const name = scene.add
    .text(30, -9, opts.name, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "13px",
      color: "#dfe8f2",
    })
    .setOrigin(0, 0.5);
  const sub = scene.add
    .text(30, 8, opts.sub, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: "11px",
      color: "#6f83a2",
    })
    .setOrigin(0, 0.5);
  c.add([name, sub]);

  return { container: c };
}

/** 朱印（竖排两字） */
export function makeSealTag(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  depth = 31,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y).setDepth(depth).setRotation(-0.06);
  const g = scene.add.graphics();
  g.fillStyle(0xa8382c, 0.92);
  g.fillRoundedRect(-16, -16, 32, 32, 2);
  g.lineStyle(1.2, 0xf0dcc0, 0.5);
  g.strokeRoundedRect(-12, -12, 24, 24, 1.5);
  const chars = [...text];
  const t1 = scene.add
    .text(0, -6, chars[0] ?? "", { fontFamily: '"Songti SC",serif', fontSize: "11px", color: "#f6e9d2" })
    .setOrigin(0.5);
  const t2 = scene.add
    .text(0, 7, chars[1] ?? "", { fontFamily: '"Songti SC",serif', fontSize: "11px", color: "#f6e9d2" })
    .setOrigin(0.5);
  c.add([g, t1, t2]);
  return c;
}

/** 山门牌坊（转发 titleArt 的实现，统一深度） */
export function paintMapGate(scene: Phaser.Scene, x: number, groundY: number, scale: number, depth: number): void {
  paintGate(scene, x, groundY, scale, 0x081221, depth);
}
