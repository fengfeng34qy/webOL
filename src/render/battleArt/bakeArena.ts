import Phaser from "phaser";
import { canvasTexture } from "../quality";
import type { BattlePalette } from "./palette";
import { BATTLE } from "./palette";
import { rng } from "../painterly";
export function bakeArena(scene: Phaser.Scene, id: number, p: BattlePalette): void {
  const h = 360;
  canvasTexture(scene, `b2_arena_${id}`, BATTLE.W, h, (ctx, w) => {
    const rand = rng(220 + id);

    // 顶部与天空柔和衔接
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, "rgba(6,12,16,0)");
    base.addColorStop(0.1, "rgba(8,16,18,0.42)");
    base.addColorStop(0.22, p.arenaTop);
    base.addColorStop(0.7, p.arenaTop);
    base.addColorStop(1, p.arenaBottom);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // 悬台外缘阴影：让石台像从云海中浮起
    const under = ctx.createRadialGradient(480, 190, 40, 480, 210, 620);
    under.addColorStop(0, "rgba(0,0,0,0)");
    under.addColorStop(0.66, "rgba(0,0,0,0.18)");
    under.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = under;
    ctx.fillRect(0, 40, w, h - 40);

    // 透视石纹：以擂台中心为圆心的同心弧 + 放射缝
    const cx = 480;
    const cy = 120;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, 170, 650, 250, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.lineCap = "round";
    for (let r = 42; r < 620; r += 22 + r * 0.035) {
      ctx.strokeStyle = `rgba(2,7,9,${0.18 + rand() * 0.16})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 40, r, r * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(176,214,206,0.035)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 41, r, r * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + rand() * 0.02;
      ctx.strokeStyle = `rgba(2,6,8,${0.12 + rand() * 0.12})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 34, cy + 40 + Math.sin(a) * 14);
      ctx.lineTo(cx + Math.cos(a) * 640, cy + 40 + Math.sin(a) * 256);
      ctx.stroke();
    }
    ctx.restore();

    // 中央刻印法阵（与运行时旋转符文叠加）
    const rune = ctx.createRadialGradient(cx, 176, 10, cx, 176, 178);
    rune.addColorStop(0, "rgba(143,230,200,0.10)");
    rune.addColorStop(0.55, "rgba(143,230,200,0.035)");
    rune.addColorStop(1, "rgba(143,230,200,0)");
    ctx.fillStyle = rune;
    ctx.fillRect(0, 40, w, 260);
    ctx.strokeStyle = "rgba(190,236,220,0.14)";
    for (const [rx, ry, lw] of [
      [150, 58, 1.6],
      [188, 73, 1.1],
      [228, 89, 0.8],
    ] as const) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.ellipse(cx, 176, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(190,236,220,0.10)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const x0 = cx + Math.cos(a) * 154;
      const y0 = 176 + Math.sin(a) * 59;
      const x1 = cx + Math.cos(a) * (i % 2 === 0 ? 178 : 166);
      const y1 = 176 + Math.sin(a) * (i % 2 === 0 ? 68 : 63);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // 裂缝
    for (let i = 0; i < 22; i++) {
      let x = rand() * w;
      let y = 90 + rand() * (h - 100);
      ctx.strokeStyle = `rgba(1,4,6,${0.26 + rand() * 0.3})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (rand() - 0.5) * 38;
        y += 2 + rand() * 9;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 苔痕 / 水光
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = 110 + rand() * (h - 130);
      ctx.fillStyle = id === 1 ? "#2b4a3b" : id === 2 ? "#4a4030" : "#26362e";
      ctx.globalAlpha = 0.04 + rand() * 0.12;
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + rand() * 30, 2 + rand() * 6, rand() * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 水光反射
    const sheen = ctx.createLinearGradient(0, 100, 0, h);
    sheen.addColorStop(0, "rgba(190,230,225,0)");
    sheen.addColorStop(0.46, "rgba(190,230,225,0.045)");
    sheen.addColorStop(1, "rgba(190,230,225,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 80, w, h - 80);

    // 后缘暖光 + 两侧压暗
    const edge = ctx.createLinearGradient(0, 18, 0, 78);
    edge.addColorStop(0, "rgba(232,172,116,0)");
    edge.addColorStop(0.46, id === 1 ? "rgba(143,230,200,0.12)" : "rgba(232,172,116,0.16)");
    edge.addColorStop(1, "rgba(232,172,116,0)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 12, w, 70);
    const shade = ctx.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, "rgba(2,5,8,0.62)");
    shade.addColorStop(0.16, "rgba(2,5,8,0)");
    shade.addColorStop(0.84, "rgba(2,5,8,0)");
    shade.addColorStop(1, "rgba(2,5,8,0.62)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);

    // 前沿石棱
    ctx.fillStyle = "rgba(3,8,10,0.55)";
    ctx.fillRect(0, 300, w, 5);
    ctx.fillStyle = "rgba(190,230,220,0.06)";
    ctx.fillRect(0, 305, w, 1);
  });
}
