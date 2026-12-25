import Phaser from "phaser";
import { bakeArena } from "./bakeArena";
import { bakeSky } from "./bakeSky";
import { canvasTexture } from "../quality";
import { ensureTitleTextures } from "../titleArt";
import { rng } from "../painterly";
import { BATTLE, PALETTES } from "./palette";
import type { BattlePalette } from "./palette";
import { bakeNeidanArrays } from "../neidanArrayArt";
export function bakeForeground(scene: Phaser.Scene, id: number, p: BattlePalette): void {
  const h = 240;
  canvasTexture(scene, `b2_fg_${id}`, BATTLE.W, h, (ctx, w) => {
    const rand = rng(330 + id);
    // 左右岩石/草丛剪影
    for (const side of [0, 1]) {
      const baseX = side === 0 ? 0 : w;
      const dir = side === 0 ? 1 : -1;
      ctx.fillStyle = "#03070a";
      for (let i = 0; i < 14; i++) {
        const x = baseX + dir * (rand() * 230);
        const y = h - 8 - rand() * 92;
        const r = 18 + rand() * 54;
        ctx.globalAlpha = 0.6 + rand() * 0.38;
        ctx.beginPath();
        ctx.ellipse(x, y + 40, r, r * 0.44, rand() * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // 草叶
      ctx.strokeStyle = "rgba(59,92,72,0.55)";
      ctx.lineCap = "round";
      for (let i = 0; i < 30; i++) {
        const x = baseX + dir * (rand() * 270);
        const y = h - rand() * 26;
        ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(
          x + (rand() - 0.5) * 26,
          y - 28 - rand() * 54,
          x + dir * (8 + rand() * 38),
          y - 44 - rand() * 76,
        );
        ctx.stroke();
      }
      // 内侧轮廓光
      ctx.strokeStyle = Phaser.Display.Color.IntegerToColor(p.rim).rgba;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const x = baseX + dir * (30 + rand() * 150);
        const y = h - 60 - rand() * 80;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dir * (10 + rand() * 30), y - 10 - rand() * 20);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(0, 60, 0, h);
    g.addColorStop(0, "rgba(2,5,8,0)");
    g.addColorStop(1, "rgba(2,5,8,0.9)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 50, w, h - 50);
  });
}

export function bakeRune(scene: Phaser.Scene): void {
  canvasTexture(scene, "b2_rune", 512, 512, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.translate(cx, cy);
    ctx.shadowColor = "rgba(143,230,200,0.9)";
    ctx.shadowBlur = 14;
    ctx.strokeStyle = "rgba(190,240,224,0.72)";
    ctx.lineWidth = 1.6;
    for (const r of [218, 196, 156, 132]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r0 = i % 4 === 0 ? 196 : 208;
      const r1 = i % 4 === 0 ? 232 : 222;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    // 八向卦爻
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * 176;
      const y = Math.sin(a) * 176;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      for (let k = -1; k <= 1; k++) {
        const off = k * 13;
        const px = x - ny * off;
        const py = y + nx * off;
        const broken = (i + k + 8) % 3 === 0;
        if (broken) {
          ctx.beginPath();
          ctx.moveTo(px - nx * 10, py - ny * 10);
          ctx.lineTo(px - nx * 3, py - ny * 3);
          ctx.moveTo(px + nx * 3, py + ny * 3);
          ctx.lineTo(px + nx * 10, py + ny * 10);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(px - nx * 10, py - ny * 10);
          ctx.lineTo(px + nx * 10, py + ny * 10);
          ctx.stroke();
        }
      }
    }
    // 菱形节点
    ctx.fillStyle = "rgba(210,248,232,0.8)";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -246);
      ctx.lineTo(5, -236);
      ctx.lineTo(0, -226);
      ctx.lineTo(-5, -236);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });
}

export function bakeLightPool(scene: Phaser.Scene): void {
  canvasTexture(scene, "b2_lightpool", 512, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.48);
    g.addColorStop(0, "rgba(255,255,255,0.55)");
    g.addColorStop(0.32, "rgba(255,255,255,0.18)");
    g.addColorStop(0.7, "rgba(255,255,255,0.04)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function bakeHudBands(scene: Phaser.Scene): void {
  canvasTexture(scene, "b2_hud_top", BATTLE.W, 112, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(2,5,10,0.86)");
    g.addColorStop(0.62, "rgba(2,5,10,0.34)");
    g.addColorStop(1, "rgba(2,5,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 墨笔横扫
    ctx.filter = "blur(4px)";
    const rand = rng(801);
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = `rgba(0,0,0,${0.08 + rand() * 0.12})`;
      ctx.lineWidth = 8 + rand() * 20;
      ctx.beginPath();
      ctx.moveTo(rand() * w, 14 + rand() * 54);
      ctx.lineTo(rand() * w, 18 + rand() * 58);
      ctx.stroke();
    }
    ctx.filter = "none";
    const line = ctx.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, "rgba(232,217,160,0)");
    line.addColorStop(0.18, "rgba(232,217,160,0.34)");
    line.addColorStop(0.82, "rgba(232,217,160,0.34)");
    line.addColorStop(1, "rgba(232,217,160,0)");
    ctx.fillStyle = line;
    ctx.fillRect(0, 92, w, 1);
  });

  canvasTexture(scene, "b2_hud_bottom", BATTLE.W, 86, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(2,5,10,0)");
    g.addColorStop(0.45, "rgba(2,5,10,0.4)");
    g.addColorStop(1, "rgba(2,5,10,0.86)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const line = ctx.createLinearGradient(0, 0, w, 0);
    line.addColorStop(0, "rgba(232,217,160,0)");
    line.addColorStop(0.22, "rgba(232,217,160,0.26)");
    line.addColorStop(0.78, "rgba(232,217,160,0.26)");
    line.addColorStop(1, "rgba(232,217,160,0)");
    ctx.fillStyle = line;
    ctx.fillRect(0, 12, w, 1);
  });
}

export function bakeSwash(scene: Phaser.Scene): void {
  canvasTexture(scene, "b_swash", 720, 220, (ctx, w, h) => {
    const rand = rng(411);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 38; i++) {
      const y = (rand() - 0.5) * 90;
      const len = 160 + rand() * 400;
      const thick = 3 + rand() * 22;
      ctx.strokeStyle = `rgba(7,13,18,${0.03 + rand() * 0.1})`;
      ctx.lineWidth = thick;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-len / 2 + (rand() - 0.5) * 80, y);
      ctx.bezierCurveTo(
        -len * 0.15,
        y - 8,
        len * 0.15,
        y + 8,
        len / 2 + (rand() - 0.5) * 80,
        y + (rand() - 0.5) * 12,
      );
      ctx.stroke();
    }
    const edge = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    edge.addColorStop(0, "rgba(232,217,160,0)");
    edge.addColorStop(0.5, "rgba(232,217,160,0.34)");
    edge.addColorStop(1, "rgba(232,217,160,0)");
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.33, 0);
    ctx.lineTo(w * 0.33, 0);
    ctx.stroke();
  });
}

export function bakeDim(scene: Phaser.Scene): void {
  canvasTexture(scene, "b_dim", 512, 288, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.56);
    g.addColorStop(0, "rgba(2,5,10,0.28)");
    g.addColorStop(0.55, "rgba(2,5,10,0.58)");
    g.addColorStop(1, "rgba(2,5,10,0.9)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** 烘焙当前章节舞台与通用法阵/HUD 墨带。 */
export function ensureBattleTextures(scene: Phaser.Scene, paletteId: number): void {
  ensureTitleTextures(scene);
  const palette = PALETTES[paletteId] ?? PALETTES[1];
  bakeSky(scene, paletteId, palette);
  bakeArena(scene, paletteId, palette);
  bakeForeground(scene, paletteId, palette);
  bakeRune(scene);
  bakeNeidanArrays(scene);
  bakeLightPool(scene);
  bakeHudBands(scene);
  bakeSwash(scene);
  bakeDim(scene);
}
