import Phaser from "phaser";
import { canvasTexture } from "../quality";
import type { BattlePalette } from "./palette";
import { BATTLE } from "./palette";
import { rng } from "../painterly";
export function bakeSky(scene: Phaser.Scene, id: number, p: BattlePalette): void {
  canvasTexture(scene, `b2_sky_${id}`, BATTLE.W, BATTLE.H, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, p.sky[0]);
    g.addColorStop(0.34, p.sky[1]);
    g.addColorStop(0.62, p.sky[2]);
    g.addColorStop(0.82, p.sky[3]);
    g.addColorStop(1, p.sky[4]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 极光/灵气丝带
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.filter = "blur(26px)";
    for (let i = 0; i < 4; i++) {
      const y = 74 + i * 42;
      const band = ctx.createLinearGradient(0, y - 34, 0, y + 34);
      band.addColorStop(0, "rgba(0,0,0,0)");
      band.addColorStop(0.5, p.aurora);
      band.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.moveTo(-60, y);
      ctx.bezierCurveTo(240, y - 64, 520, y + 46, 1020, y - 36);
      ctx.lineTo(1020, y + 26);
      ctx.bezierCurveTo(520, y + 86, 240, y - 12, -60, y + 38);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 月晕
    const moonGlow = ctx.createRadialGradient(166, 110, 6, 166, 110, 300);
    moonGlow.addColorStop(0, p.moon);
    moonGlow.addColorStop(0.12, "rgba(220,230,210,0.22)");
    moonGlow.addColorStop(0.5, "rgba(190,210,200,0.06)");
    moonGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, w, h);

    // 敌方身后暖光（山门灯火）
    const warm = ctx.createRadialGradient(820, 238, 10, 820, 238, 300);
    warm.addColorStop(0, id === 1 ? "rgba(255,170,100,0.18)" : p.aurora);
    warm.addColorStop(0.45, "rgba(255,160,90,0.05)");
    warm.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    // 星野
    const rand = rng(110 + id);
    for (let i = 0; i < 280; i++) {
      const x = rand() * w;
      const y = rand() * h * 0.58;
      const a = 0.08 + rand() * 0.55;
      ctx.fillStyle = `rgba(226,238,255,${a})`;
      const s = rand() < 0.92 ? 1 : 2;
      ctx.fillRect(x, y, s, s);
    }
    // 少量亮星带柔光
    for (let i = 0; i < 14; i++) {
      const x = rand() * w;
      const y = rand() * h * 0.45;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 8);
      glow.addColorStop(0, "rgba(255,248,220,0.9)");
      glow.addColorStop(0.4, "rgba(220,240,255,0.28)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 8, y - 8, 16, 16);
    }

    // 高空卷云
    ctx.lineCap = "round";
    for (let i = 0; i < 16; i++) {
      const y = 36 + rand() * 150;
      const x = rand() * w;
      const len = 60 + rand() * 220;
      ctx.strokeStyle = `rgba(198,222,232,${0.015 + rand() * 0.035})`;
      ctx.lineWidth = 2 + rand() * 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y - 8, x + len * 0.7, y + 6, x + len, y - 4);
      ctx.stroke();
    }

    // 胶片颗粒
    ctx.fillStyle = "rgba(255,255,255,0.016)";
    for (let i = 0; i < 2600; i++) ctx.fillRect(rand() * w, rand() * h, 1, 1);
  });
}
