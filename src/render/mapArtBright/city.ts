import Phaser from "phaser";
import { quadPoints } from "./textures";
export const BRICK = 0xfff0d0;
export const BRICK_SHADE = 0xe8d3a8;
export const VERMILION = 0xd8563f;
export const VERMILION_D = 0xb64330;
export const TILE = 0xf3c454;
export const TILE_D = 0xd99b34;
export const WOOD_D = 0x6b4a3a;

/** 飞檐轮廓：返回可直接 fillPoints 的点列（圆润翘角） */
export function eavePoints(x: number, y: number, half: number, rise: number, s: number): Phaser.Math.Vector2[] {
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
