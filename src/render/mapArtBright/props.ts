import Phaser from "phaser";
import { brightSunKey, quadPoints } from "./textures";
import { seededRng } from "../../shared/random";
export function paintBrightRidge(
  g: Phaser.GameObjects.Graphics, w: number,
  baseY: number, amp: number, color: number, seed: number, rimColor?: number,
): void {
  const r = seededRng(seed);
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
