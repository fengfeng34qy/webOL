/** 长安城 · Q版明亮风美术：明快配色、柔和光影、圆润造型。保留城门楼/街巷/古建筑特征。 */

import Phaser from "phaser";
import { MAP } from "./mapArt";
import { canvasTexture } from "./quality";

const KEY = { paperBright: "m_paper_bright", sun: "m_sun", cloud: "m_cloud_bright" } as const;

/** 二次贝塞尔采样为点列（Phaser Graphics 无 quadraticCurveTo） */
function quadPoints(
  x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 10,
): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push(new Phaser.Math.Vector2(
      u * u * x0 + 2 * u * t * cx + t * t * x1,
      u * u * y0 + 2 * u * t * cy + t * t * y1,
    ));
  }
  return pts;
}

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

/** 明亮纸面：晴空渐变 + 暖阳 + 柔云 + 草地 + 花草点缀 */
export function ensureBrightMapTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, KEY.paperBright, MAP.w, MAP.h, (ctx, w, h) => {
    // 天空：明快蓝到浅青
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#8fd4f5");
    sky.addColorStop(0.38, "#bfe9f7");
    sky.addColorStop(0.62, "#e8f7d8");
    sky.addColorStop(1, "#f6f3d8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 暖阳柔光
    const glow = ctx.createRadialGradient(w * 0.8, h * 0.18, 8, w * 0.8, h * 0.18, w * 0.42);
    glow.addColorStop(0, "rgba(255,246,196,0.75)");
    glow.addColorStop(1, "rgba(255,246,196,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // 草地：起伏圆润的绿坡
    const rand = rnd(2026);
    const drawHill = (baseY: number, amp: number, color: string, seed: number): void => {
      const r = rnd(seed);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, baseY);
      for (let x = 0; x <= w; x += 24) {
        const y = baseY + Math.sin(x * 0.006 + seed) * amp + Math.sin(x * 0.017 + seed * 2) * amp * 0.35 + (r() - 0.5) * 4;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };
    drawHill(h * 0.66, 22, "#a8dc86", 11);
    drawHill(h * 0.78, 18, "#84c96a", 22);
    drawHill(h * 0.9, 12, "#5fae57", 33);

    // 花草点缀
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = h * 0.72 + rand() * h * 0.26;
      const c = ["#fff3a8", "#ffd1e0", "#ffffff", "#ffd98a"][Math.floor(rand() * 4)];
      ctx.fillStyle = c;
      const r = 1.5 + rand() * 2.2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (rand() > 0.5) {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 顶部柔光白边（替代焦墨）
    const edge = 26;
    const g = ctx.createLinearGradient(0, 0, 0, edge);
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, edge);
  });

  // 太阳
  canvasTexture(scene, KEY.sun, 96, 96, (ctx) => {
    const g = ctx.createRadialGradient(48, 48, 8, 48, 48, 46);
    g.addColorStop(0, "#fff8c8");
    g.addColorStop(0.62, "#ffd76a");
    g.addColorStop(1, "rgba(255,215,106,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(48, 48, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe58a";
    ctx.beginPath();
    ctx.arc(48, 48, 26, 0, Math.PI * 2);
    ctx.fill();
  });

  // 圆润白云
  canvasTexture(scene, KEY.cloud, 120, 52, (ctx) => {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    const puffs: Array<[number, number, number]> = [
      [26, 32, 15], [46, 24, 19], [70, 26, 17], [90, 34, 13], [58, 36, 16],
    ];
    for (const [x, y, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(20, 32, 76, 12);
  });
}

export function brightPaperKey(): string { return KEY.paperBright; }
export function brightSunKey(): string { return KEY.sun; }
export function brightCloudKey(): string { return KEY.cloud; }

/** 圆润青山丘（替代墨色远山） */
export function paintBrightRidge(
  g: Phaser.GameObjects.Graphics, w: number,
  baseY: number, amp: number, color: number, seed: number, rimColor?: number,
): void {
  const r = rnd(seed);
  const pts: Phaser.Math.Vector2[] = [];
  for (let x = 0; x <= w; x += 18) {
    const y = baseY - Math.abs(Math.sin(x * 0.005 + seed) * amp) * 0.7
      - Math.abs(Math.sin(x * 0.012 + seed * 1.7) * amp * 0.5) - r() * 3;
    pts.push(new Phaser.Math.Vector2(x, y));
  }
  g.fillStyle(color, 1);
  g.beginPath();
  g.moveTo(0, 540);
  pts.forEach((p) => g.lineTo(p.x, p.y));
  g.lineTo(w, 540);
  g.closePath();
  g.fillPath();
  if (rimColor !== undefined) {
    g.lineStyle(2, rimColor, 0.5);
    g.strokePoints(pts, false);
  }
}

/** Q版城门楼：红柱金瓦、圆润飞檐、灯笼、匾额 */
export function paintBrightGate(scene: Phaser.Scene, x: number, groundY: number, scale: number, depth: number): void {
  const g = scene.add.graphics().setDepth(depth);
  const s = scale;
  const RED = 0xd8563f;
  const RED_D = 0xb64330;
  const GOLD = 0xf3c454;
  const GOLD_D = 0xd99b34;
  const WALL = 0xfff0d0;
  const BODY_H = 52 * s;

  // 城墙（圆角梯形）
  g.fillStyle(WALL, 1);
  g.fillRoundedRect(x - 92 * s, groundY - BODY_H - 8 * s, 184 * s, BODY_H + 12 * s, 6 * s);
  g.lineStyle(2 * s, GOLD_D, 0.7);
  g.strokeRoundedRect(x - 92 * s, groundY - BODY_H - 8 * s, 184 * s, BODY_H + 12 * s, 6 * s);
  // 城门洞
  g.fillStyle(0x6b4a3a, 1);
  g.fillRoundedRect(x - 20 * s, groundY - 26 * s, 40 * s, 30 * s, 12 * s);
  g.fillStyle(0x3d2a22, 1);
  g.fillRoundedRect(x - 16 * s, groundY - 22 * s, 32 * s, 26 * s, 10 * s);

  // 红柱
  for (const px of [-72, -38, 38, 72]) {
    g.fillStyle(RED_D, 1);
    g.fillRoundedRect(x + px * s - 5 * s, groundY - BODY_H - 18 * s, 10 * s, BODY_H + 20 * s, 3 * s);
    g.fillStyle(RED, 1);
    g.fillRoundedRect(x + px * s - 4 * s, groundY - BODY_H - 18 * s, 6 * s, BODY_H + 18 * s, 3 * s);
  }

  // 二层楼身
  g.fillStyle(RED, 1);
  g.fillRoundedRect(x - 58 * s, groundY - BODY_H - 42 * s, 116 * s, 28 * s, 4 * s);
  // 窗
  g.fillStyle(0xffe9a8, 1);
  for (const wx of [-36, 0, 36]) g.fillRoundedRect(x + wx * s - 8 * s, groundY - BODY_H - 36 * s, 16 * s, 14 * s, 3 * s);

  // 匾额
  g.fillStyle(0x4a2a20, 1);
  g.fillRoundedRect(x - 26 * s, groundY - BODY_H - 40 * s, 52 * s, 16 * s, 3 * s);
  g.lineStyle(1.5 * s, GOLD, 0.9);
  g.strokeRoundedRect(x - 26 * s, groundY - BODY_H - 40 * s, 52 * s, 16 * s, 3 * s);

  // 圆润飞檐（两层）
  const eave = (ey: number, half: number, rise: number): void => {
    g.fillStyle(GOLD_D, 1);
    const pts: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(x - half, ey)];
    pts.push(...quadPoints(x - half, ey, x - half * 0.9, ey - rise * 0.9, x - half * 0.72, ey - rise, 6));
    pts.push(...quadPoints(x - half * 0.72, ey - rise, x, ey - rise * 1.5, x + half * 0.72, ey - rise, 10));
    pts.push(...quadPoints(x + half * 0.72, ey - rise, x + half * 0.9, ey - rise * 0.9, x + half, ey, 6));
    pts.push(...quadPoints(x + half, ey, x + half * 0.7, ey + 6 * s, x, ey + 5 * s, 8));
    pts.push(...quadPoints(x, ey + 5 * s, x - half * 0.7, ey + 6 * s, x - half, ey, 8));
    g.fillPoints(pts, true);
    g.fillStyle(GOLD, 1);
    g.fillRoundedRect(x - half * 0.62, ey - rise * 0.72, half * 1.24, rise * 0.5, 3 * s);
  };
  eave(groundY - BODY_H - 44 * s, 68 * s, 16 * s);
  eave(groundY - BODY_H - 64 * s, 46 * s, 13 * s);
  // 宝顶
  g.fillStyle(GOLD, 1);
  g.fillCircle(x, groundY - BODY_H - 82 * s, 5 * s);
  g.fillStyle(GOLD_D, 1);
  g.fillRect(x - 1.5 * s, groundY - BODY_H - 80 * s, 3 * s, 8 * s);

  // 红灯笼（两侧）
  for (const lx of [-58, 58]) {
    g.fillStyle(0xffd76a, 1);
    g.fillRect(x + lx * s - 0.8 * s, groundY - BODY_H - 22 * s, 1.6 * s, 8 * s);
    g.fillStyle(0xe8503a, 1);
    g.fillEllipse(x + lx * s, groundY - BODY_H - 10 * s, 13 * s, 16 * s);
    g.fillStyle(0xffd76a, 1);
    g.fillRect(x + lx * s - 3 * s, groundY - BODY_H - 13 * s, 6 * s, 1.5 * s);
    g.fillRect(x + lx * s - 2 * s, groundY - BODY_H - 3 * s, 4 * s, 3 * s);
  }
}

/** Q版圆润松树 */
export function paintBrightPine(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  const BROWN = 0x9a6b46;
  const GREEN = 0x4ca85c;
  const GREEN_L = 0x74c96e;
  g.fillStyle(BROWN, 1);
  g.fillRoundedRect(x - 3 * s, groundY - 34 * s, 6 * s, 34 * s, 2 * s);
  const tiers: Array<[number, number, number]> = [
    [groundY - 20 * s, 22 * s, 13 * s],
    [groundY - 30 * s, 18 * s, 12 * s],
    [groundY - 40 * s, 13 * s, 11 * s],
  ];
  for (const [cy, w, h] of tiers) {
    g.fillStyle(GREEN, 1);
    g.fillEllipse(x, cy, w, h);
    g.fillStyle(GREEN_L, 1);
    g.fillEllipse(x - 3 * s, cy - 2 * s, w * 0.55, h * 0.6);
  }
}

/** Q版六角凉亭 */
export function paintBrightPavilion(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  const RED = 0xd8563f;
  const GOLD = 0xf3c454;
  g.fillStyle(0xfff0d0, 1);
  g.fillRoundedRect(x - 26 * s, groundY - 4 * s, 52 * s, 6 * s, 2 * s);
  for (const px of [-18, -6, 6, 18]) {
    g.fillStyle(RED, 1);
    g.fillRoundedRect(x + px * s - 1.8 * s, groundY - 24 * s, 3.6 * s, 21 * s, 1.5 * s);
  }
  g.fillStyle(GOLD, 1);
  const roof: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(x - 32 * s, groundY - 24 * s)];
  roof.push(...quadPoints(x - 32 * s, groundY - 24 * s, x - 24 * s, groundY - 38 * s, x, groundY - 40 * s, 10));
  roof.push(...quadPoints(x, groundY - 40 * s, x + 24 * s, groundY - 38 * s, x + 32 * s, groundY - 24 * s, 10));
  roof.push(...quadPoints(x + 32 * s, groundY - 24 * s, x + 20 * s, groundY - 28 * s, x, groundY - 28 * s, 8));
  roof.push(...quadPoints(x, groundY - 28 * s, x - 20 * s, groundY - 28 * s, x - 32 * s, groundY - 24 * s, 8));
  g.fillPoints(roof, true);
  g.fillStyle(GOLD, 1);
  g.fillCircle(x, groundY - 44 * s, 3 * s);
}

/** 明亮石板路（沿曲线铺圆润石块） */
export function paintBrightPath(g: Phaser.GameObjects.Graphics, curve: Phaser.Curves.QuadraticBezier, count = 20): void {
  g.lineStyle(20, 0xf7e8c0, 0.85);
  g.strokePoints(curve.getPoints(40), false);
  g.lineStyle(16, 0xfffaee, 0.9);
  g.strokePoints(curve.getPoints(40), false);
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint(i / (count - 1));
    g.fillStyle(0xe8d6a8, 0.9);
    g.fillEllipse(p.x, p.y, 12, 7);
  }
}

/** Q版明亮关卡节点：暖色玉印 + 深色清晰文字（替换墨色节点） */
export function makeBrightNode(
  scene: Phaser.Scene,
  x: number, y: number,
  levelId: string, levelName: string,
  state: { cleared: boolean; stars: number; locked: boolean },
  depth = 12,
): { container: Phaser.GameObjects.Container; halo: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Graphics;
     label: Phaser.GameObjects.Text; name: Phaser.GameObjects.Text; hint: Phaser.GameObjects.Text; zone: Phaser.GameObjects.Zone } {
  const c = scene.add.container(x, y).setDepth(depth);
  const fill = state.locked ? 0xd8e2e8 : state.cleared ? 0x8fd98c : 0xf6cf6a;
  const fillEdge = state.locked ? 0xa8b8c4 : state.cleared ? 0x4fae5c : 0xd99b34;
  const serif = '"Songti SC","STSong","Noto Serif SC",serif';

  const halo = scene.add.image(0, 0, brightSunKey())
    .setDisplaySize(92, 92).setAlpha(state.locked ? 0 : 0.5)
    .setBlendMode(Phaser.BlendModes.ADD);
  c.add(halo);

  const ring = scene.add.graphics();
  ring.fillStyle(fillEdge, 1); ring.fillCircle(0, 0, 33);
  ring.fillStyle(fill, 1); ring.fillCircle(0, -1, 29);
  ring.fillStyle(0xffffff, 0.35); ring.fillCircle(-8, -10, 12);
  ring.lineStyle(2, 0xffffff, state.locked ? 0.25 : 0.7); ring.strokeCircle(0, 0, 30);
  c.add(ring);

  const label = scene.add.text(0, -1, levelId, {
    fontFamily: serif, fontSize: "18px", fontStyle: "bold",
    color: state.locked ? "#7d8c98" : "#5a3a18",
  }).setOrigin(0.5);
  c.add(label);

  const stars = scene.add.graphics();
  for (let i = 0; i < 3; i++) {
    const sx = -15 + i * 15;
    const earned = state.cleared && i < state.stars;
    stars.fillStyle(earned ? 0xf7c844 : 0xb8c4cc, 1);
    stars.fillCircle(sx, 44, earned ? 6 : 4);
    if (earned) { stars.fillStyle(0xfff3c0, 1); stars.fillCircle(sx - 1.5, 42.5, 2.2); }
  }
  c.add(stars);

  const name = scene.add.text(0, 64, levelName, {
    fontFamily: serif, fontSize: "14px", fontStyle: "bold",
    color: state.locked ? "#5a6a72" : "#2f5a34",
  }).setOrigin(0.5);
  c.add(name);
  const hintText = state.locked ? "云雾未开" : state.cleared ? "已通关 · 可重玩" : "点击玉印入山";
  const hint = scene.add.text(0, 82, hintText, {
    fontFamily: serif, fontSize: "11px",
    color: state.locked ? "#6a7880" : "#3a5f40",
  }).setOrigin(0.5);
  c.add(hint);

  const zone = scene.add.zone(0, 20, 96, 130).setInteractive({ useHandCursor: !state.locked });
  c.add(zone);
  if (state.locked) {
    const lock = scene.add.graphics();
    lock.lineStyle(2, 0x8a98a4, 0.9);
    lock.strokeRoundedRect(34, -34, 12, 10, 2);
    lock.beginPath(); lock.arc(40, -34, 5.5, Math.PI, 0, false); lock.strokePath();
    c.add(lock);
  }
  return { container: c, halo, ring, label, name, hint, zone };
}

/* ---------------- 长安城建筑群（Q版明亮风） ---------------- */

const BRICK = 0xfff0d0;
const BRICK_SHADE = 0xe8d3a8;
const VERMILION = 0xd8563f;
const VERMILION_D = 0xb64330;
const TILE = 0xf3c454;
const TILE_D = 0xd99b34;
const WOOD_D = 0x6b4a3a;

/** 飞檐轮廓：返回可直接 fillPoints 的点列（圆润翘角） */
function eavePoints(x: number, y: number, half: number, rise: number, s: number): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [new Phaser.Math.Vector2(x - half, y)];
  pts.push(...quadPoints(x - half, y, x - half * 0.92, y - rise * 0.9, x - half * 0.72, y - rise, 6));
  pts.push(...quadPoints(x - half * 0.72, y - rise, x, y - rise * 1.5, x + half * 0.72, y - rise, 10));
  pts.push(...quadPoints(x + half * 0.72, y - rise, x + half * 0.92, y - rise * 0.9, x + half, y, 6));
  pts.push(...quadPoints(x + half, y, x + half * 0.7, y + 5 * s, x, y + 4 * s, 8));
  pts.push(...quadPoints(x, y + 4 * s, x - half * 0.7, y + 5 * s, x - half, y, 8));
  return pts;
}

/** Q版府邸：高台基 + 朱红立柱 + 双层金瓦飞檐 + 格窗 + 门灯 */
export function paintBrightManor(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  const baseH = 14 * s;
  const bodyH = 46 * s;
  const wallW = 116 * s;

  // 台基与台阶
  g.fillStyle(BRICK_SHADE, 1);
  g.fillRoundedRect(x - wallW / 2 - 6 * s, groundY - baseH, wallW + 12 * s, baseH + 4 * s, 3 * s);
  g.fillStyle(BRICK, 1);
  g.fillRoundedRect(x - wallW / 2 - 3 * s, groundY - baseH - 3 * s, wallW + 6 * s, baseH, 3 * s);
  g.fillStyle(0xe0c99a, 1);
  g.fillRoundedRect(x - 18 * s, groundY - 6 * s, 36 * s, 8 * s, 2 * s);

  // 墙体
  g.fillStyle(BRICK, 1);
  g.fillRoundedRect(x - wallW / 2, groundY - baseH - bodyH, wallW, bodyH, 3 * s);
  g.lineStyle(1.5 * s, TILE_D, 0.55);
  g.strokeRoundedRect(x - wallW / 2, groundY - baseH - bodyH, wallW, bodyH, 3 * s);

  // 朱红立柱
  for (const px of [-48, -24, 24, 48]) {
    g.fillStyle(VERMILION_D, 1);
    g.fillRoundedRect(x + px * s - 4 * s, groundY - baseH - bodyH - 4 * s, 8 * s, bodyH + 6 * s, 2 * s);
    g.fillStyle(VERMILION, 1);
    g.fillRoundedRect(x + px * s - 3 * s, groundY - baseH - bodyH - 4 * s, 4 * s, bodyH + 4 * s, 2 * s);
  }

  // 格窗（左右各两扇）
  for (const wx of [-36, 36]) {
    g.fillStyle(0xffe9a8, 1);
    g.fillRoundedRect(x + wx * s - 11 * s, groundY - baseH - bodyH + 12 * s, 22 * s, 20 * s, 2 * s);
    g.lineStyle(1.2 * s, WOOD_D, 0.8);
    g.strokeRoundedRect(x + wx * s - 11 * s, groundY - baseH - bodyH + 12 * s, 22 * s, 20 * s, 2 * s);
    g.lineBetween(x + wx * s, groundY - baseH - bodyH + 12 * s, x + wx * s, groundY - baseH - bodyH + 32 * s);
    g.lineBetween(x + wx * s - 11 * s, groundY - baseH - bodyH + 22 * s, x + wx * s + 11 * s, groundY - baseH - bodyH + 22 * s);
  }

  // 大门
  g.fillStyle(WOOD_D, 1);
  g.fillRoundedRect(x - 16 * s, groundY - baseH - 34 * s, 32 * s, 34 * s, 3 * s);
  g.fillStyle(0x9a6b46, 1);
  g.fillRoundedRect(x - 14 * s, groundY - baseH - 32 * s, 28 * s, 32 * s, 2 * s);
  g.fillStyle(TILE, 1);
  g.fillCircle(x - 6 * s, groundY - baseH - 18 * s, 2 * s);
  g.fillCircle(x + 6 * s, groundY - baseH - 18 * s, 2 * s);

  // 双层飞檐
  const eaveY = groundY - baseH - bodyH - 4 * s;
  g.fillStyle(TILE_D, 1); g.fillPoints(eavePoints(x, eaveY, 74 * s, 18 * s, s), true);
  g.fillStyle(TILE, 1); g.fillRoundedRect(x - 46 * s, eaveY - 13 * s, 92 * s, 7 * s, 2 * s);
  const eaveY2 = eaveY - 24 * s;
  g.fillStyle(TILE_D, 1); g.fillPoints(eavePoints(x, eaveY2, 52 * s, 14 * s, s), true);
  g.fillStyle(TILE, 1); g.fillRoundedRect(x - 32 * s, eaveY2 - 10 * s, 64 * s, 5 * s, 2 * s);
  // 宝顶
  g.fillStyle(TILE, 1); g.fillCircle(x, eaveY2 - 22 * s, 4 * s);
  g.fillStyle(TILE_D, 1); g.fillRect(x - 1.5 * s, eaveY2 - 20 * s, 3 * s, 7 * s);

  // 门灯
  for (const lx of [-22, 22]) {
    g.fillStyle(TILE, 1); g.fillRect(x + lx * s - 0.8 * s, eaveY + 2 * s, 1.6 * s, 9 * s);
    g.fillStyle(VERMILION, 1); g.fillEllipse(x + lx * s, eaveY + 15 * s, 12 * s, 15 * s);
    g.fillStyle(TILE, 1); g.fillRect(x + lx * s - 2.5 * s, eaveY + 13 * s, 5 * s, 1.5 * s);
  }
}

/** Q版临街商铺：小飞檐 + 木格窗 + 竖招幌 + 门前花盆 */
export function paintBrightShop(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number, hue = 0): void {
  const wallW = 58 * s;
  const bodyH = 32 * s;
  const wall = hue === 1 ? 0xf6e4c0 : hue === 2 ? 0xf3ddc8 : BRICK;
  const accent = hue === 1 ? 0x6a9e78 : hue === 2 ? 0x7a86b8 : VERMILION;

  g.fillStyle(BRICK_SHADE, 1);
  g.fillRoundedRect(x - wallW / 2 - 3 * s, groundY - 5 * s, wallW + 6 * s, 6 * s, 2 * s);
  g.fillStyle(wall, 1);
  g.fillRoundedRect(x - wallW / 2, groundY - bodyH - 4 * s, wallW, bodyH, 3 * s);

  // 门与窗
  g.fillStyle(WOOD_D, 1);
  g.fillRoundedRect(x - 8 * s, groundY - 24 * s, 16 * s, 22 * s, 2 * s);
  g.fillStyle(0x9a6b46, 1);
  g.fillRoundedRect(x - 6 * s, groundY - 22 * s, 12 * s, 20 * s, 2 * s);
  g.fillStyle(0xffe9a8, 1);
  g.fillRoundedRect(x - 24 * s, groundY - 26 * s, 12 * s, 14 * s, 2 * s);
  g.fillRoundedRect(x + 12 * s, groundY - 26 * s, 12 * s, 14 * s, 2 * s);
  g.lineStyle(1 * s, WOOD_D, 0.75);
  g.strokeRoundedRect(x - 24 * s, groundY - 26 * s, 12 * s, 14 * s, 2 * s);
  g.strokeRoundedRect(x + 12 * s, groundY - 26 * s, 12 * s, 14 * s, 2 * s);

  // 小飞檐
  const ey = groundY - bodyH - 5 * s;
  g.fillStyle(TILE_D, 1); g.fillPoints(eavePoints(x, ey, 38 * s, 12 * s, s), true);
  g.fillStyle(TILE, 1); g.fillRoundedRect(x - 22 * s, ey - 9 * s, 44 * s, 5 * s, 2 * s);

  // 竖招幌（挂在檐下）
  g.fillStyle(accent, 1);
  g.fillRoundedRect(x - wallW / 2 - 7 * s, ey + 2 * s, 11 * s, 26 * s, 2 * s);
  g.lineStyle(1 * s, TILE, 0.9);
  g.strokeRoundedRect(x - wallW / 2 - 6 * s, ey + 3 * s, 9 * s, 24 * s, 2 * s);

  // 门前花盆
  g.fillStyle(0xc98a5a, 1);
  g.fillRoundedRect(x + wallW / 2 - 12 * s, groundY - 8 * s, 12 * s, 8 * s, 2 * s);
  g.fillStyle(0x5aa862, 1);
  g.fillCircle(x + wallW / 2 - 6 * s, groundY - 12 * s, 5 * s);
  g.fillStyle(0xf6a0b4, 1);
  g.fillCircle(x + wallW / 2 - 8 * s, groundY - 14 * s, 2 * s);
  g.fillCircle(x + wallW / 2 - 3 * s, groundY - 11 * s, 2 * s);
}

/** 三门石牌坊：四柱 + 三横梁 + 匾额 */
export function paintBrightArchway(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  const STONE = 0xe8e0cc;
  const STONE_D = 0xc9bda2;
  const spans = [-52, -18, 18, 52];
  for (const px of spans) {
    g.fillStyle(STONE_D, 1);
    g.fillRoundedRect(x + px * s - 4 * s, groundY - 62 * s, 8 * s, 62 * s, 2 * s);
    g.fillStyle(STONE, 1);
    g.fillRoundedRect(x + px * s - 3 * s, groundY - 62 * s, 5 * s, 62 * s, 2 * s);
    g.fillStyle(TILE_D, 1);
    g.fillRoundedRect(x + px * s - 5 * s, groundY - 66 * s, 10 * s, 5 * s, 2 * s);
  }
  // 横梁
  for (const by of [groundY - 52 * s, groundY - 36 * s]) {
    g.fillStyle(STONE_D, 1);
    g.fillRoundedRect(x - 58 * s, by, 116 * s, 7 * s, 2 * s);
    g.fillStyle(STONE, 1);
    g.fillRoundedRect(x - 56 * s, by - 2 * s, 112 * s, 5 * s, 2 * s);
  }
  // 中央匾额
  g.fillStyle(VERMILION_D, 1);
  g.fillRoundedRect(x - 24 * s, groundY - 60 * s, 48 * s, 14 * s, 2 * s);
  g.lineStyle(1.5 * s, TILE, 0.95);
  g.strokeRoundedRect(x - 23 * s, groundY - 59 * s, 46 * s, 12 * s, 2 * s);
  // 小飞檐
  g.fillStyle(TILE_D, 1);
  g.fillPoints(eavePoints(x, groundY - 66 * s, 60 * s, 12 * s, s), true);
  g.fillStyle(TILE, 1);
  g.fillRoundedRect(x - 36 * s, groundY - 74 * s, 72 * s, 5 * s, 2 * s);
}

/** 垂柳：圆润树干 + 下垂柳枝 + 叶片 */
export function paintBrightWillow(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  g.fillStyle(0x9a6b46, 1);
  g.fillRoundedRect(x - 4 * s, groundY - 56 * s, 8 * s, 56 * s, 3 * s);
  g.fillStyle(0x6f9a5a, 1);
  g.fillEllipse(x, groundY - 58 * s, 54 * s, 24 * s);
  g.fillStyle(0x86bd6a, 1);
  g.fillEllipse(x - 8 * s, groundY - 62 * s, 34 * s, 16 * s);
  const strands: Array<[number, number, number]> = [
    [-24, 44, 0.72], [-14, 52, 0.86], [-4, 58, 1], [8, 54, 0.9], [20, 46, 0.76],
  ];
  for (const [ox, len, alpha] of strands) {
    const sx0 = x + ox * s;
    const top = groundY - (58 - Math.abs(ox) * 0.3) * s;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pts.push(new Phaser.Math.Vector2(sx0 + Math.sin(t * 2.4) * 4 * s, top + len * s * t));
    }
    g.lineStyle(2 * s, 0x5fa058, alpha);
    g.strokePoints(pts, false);
    g.fillStyle(0x8fc96f, alpha);
    for (let i = 2; i <= 7; i++) {
      const p = pts[i];
      g.fillEllipse(p.x + (i % 2 ? 2 : -2) * s, p.y + 2 * s, 5 * s, 2.5 * s);
    }
  }
}

/** 城墙段（带垛口与砖纹），与城门楼拼接 */
export function paintBrightCityWall(g: Phaser.GameObjects.Graphics, x0: number, groundY: number, w: number, s: number): void {
  const h = 34 * s;
  g.fillStyle(BRICK_SHADE, 1);
  g.fillRect(x0, groundY - h, w, h + 4 * s);
  g.fillStyle(BRICK, 1);
  g.fillRect(x0 + 2 * s, groundY - h + 3 * s, w - 4 * s, h);
  // 垛口
  for (let x = x0; x < x0 + w - 6 * s; x += 14 * s) {
    g.fillStyle(TILE_D, 1);
    g.fillRoundedRect(x, groundY - h - 7 * s, 9 * s, 8 * s, 1.5 * s);
    g.fillStyle(BRICK, 1);
    g.fillRoundedRect(x + 1 * s, groundY - h - 6 * s, 7 * s, 7 * s, 1 * s);
  }
  // 砖纹
  g.lineStyle(1 * s, BRICK_SHADE, 0.7);
  for (let y = groundY - h + 12 * s; y < groundY; y += 10 * s) {
    g.lineBetween(x0 + 3 * s, y, x0 + w - 3 * s, y);
  }
}

/** 远景 Q 版宝塔（长安城地标意象）：五层收分塔身 + 逐层飞檐 + 宝顶 */
export function paintBrightPagoda(g: Phaser.GameObjects.Graphics, x: number, groundY: number, s: number): void {
  const BODY = 0xf6e4c0;
  const DARK = 0x8a6a48;
  const floors = 5;
  for (let i = 0; i < floors; i++) {
    const w = (48 - i * 6) * s;
    const h = 22 * s;
    const top = groundY - (i + 1) * h;
    // 塔身
    g.fillStyle(BODY, 1);
    g.fillRoundedRect(x - w / 2, top + 5 * s, w, h - 4 * s, 2 * s);
    g.lineStyle(1 * s, TILE_D, 0.6);
    g.strokeRoundedRect(x - w / 2, top + 5 * s, w, h - 4 * s, 2 * s);
    // 窗
    g.fillStyle(DARK, 1);
    g.fillRoundedRect(x - 4 * s, top + 10 * s, 8 * s, 8 * s, 1.5 * s);
    g.fillStyle(0xffe9a8, 1);
    g.fillRoundedRect(x - 3 * s, top + 11 * s, 6 * s, 6 * s, 1 * s);
    // 飞檐
    g.fillStyle(TILE_D, 1);
    g.fillPoints(eavePoints(x, top + 5 * s, w * 0.64, 7 * s, s), true);
    g.fillStyle(TILE, 1);
    g.fillRoundedRect(x - w * 0.38, top + 1 * s, w * 0.76, 3 * s, 1 * s);
  }
  // 塔刹
  const spireY = groundY - floors * 22 * s;
  g.fillStyle(TILE_D, 1);
  g.fillRoundedRect(x - 2 * s, spireY - 10 * s, 4 * s, 12 * s, 1.5 * s);
  g.fillStyle(TILE, 1);
  g.fillCircle(x, spireY - 12 * s, 3.5 * s);
  g.fillCircle(x, spireY - 19 * s, 2.5 * s);
}

/** 街市灯笼串：细绳 + 红金灯笼 */
export function paintBrightLanternLine(g: Phaser.GameObjects.Graphics, x0: number, x1: number, y: number, count: number, s: number): void {
  g.lineStyle(1.2 * s, 0x8a6a48, 0.85);
  g.lineBetween(x0, y, x1, y + 4 * s);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const lx = x0 + (x1 - x0) * t;
    const ly = y + 4 * s * t + 8 * s;
    g.fillStyle(TILE, 1);
    g.fillRect(lx - 0.7 * s, y + 4 * s * t, 1.4 * s, 8 * s);
    g.fillStyle(VERMILION, 1);
    g.fillEllipse(lx, ly, 11 * s, 14 * s);
    g.fillStyle(TILE, 1);
    g.fillRect(lx - 2.5 * s, ly - 2 * s, 5 * s, 1.2 * s);
    g.fillRect(lx - 1.8 * s, ly + 6 * s, 3.6 * s, 2.5 * s);
  }
}
