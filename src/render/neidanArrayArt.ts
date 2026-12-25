/**
 * 内丹法阵纹理绘制：天人魔修罗四界各一套造型。
 * 从 battleArt.ts 拆出，便于后续独立迭代光环样式（配色、图案、发光层次）。
 */
import Phaser from "phaser";
import { canvasTexture } from "./quality";

/**
 * 内丹法阵纹理：天人魔修罗四界各一种造型（官方"四界四种造型"）。
 * 供战斗场景中吃了内丹的召唤兽脚下显示，多内丹按界别每回合轮换。
 * 程序化绘制：底晕 + 外发光 + 主体环/刻度 + 金属高光 + 界别图案 + 火珠节点，多层叠加出绚丽感。
 */
export const NEIDAN_ARRAY_KEYS: Record<string, string> = {
  tian: "b2_neidan_tian",
  mo: "b2_neidan_mo",
  ren: "b2_neidan_ren",
  xiuluo: "b2_neidan_xiuluo",
};

/** 四界法阵配色：[外晕, 主色, 节点, 高温色, 高光白芯] */
const NEIDAN_SPECS: Record<string, {
  glow: string; line: string; node: string; hot: string; core: string;
}> = {
  tian: {
    glow: "rgba(255,236,170,0.9)", line: "rgba(255,214,130,0.85)",
    node: "rgba(255,248,214,1)", hot: "rgba(255,196,92,0.9)", core: "rgba(255,252,232,0.95)",
  }, // 天界：神圣金白
  mo: {
    glow: "rgba(230,72,52,0.9)", line: "rgba(214,74,58,0.9)",
    node: "rgba(255,168,96,1)", hot: "rgba(255,140,52,0.95)", core: "rgba(255,232,180,0.95)",
  }, // 魔界：暗红烈焰
  ren: {
    glow: "rgba(122,230,190,0.9)", line: "rgba(110,214,180,0.9)",
    node: "rgba(214,255,236,1)", hot: "rgba(150,240,210,0.9)", core: "rgba(236,255,246,0.95)",
  }, // 人界：青绿流水
  xiuluo: {
    glow: "rgba(190,120,236,0.9)", line: "rgba(168,92,220,0.9)",
    node: "rgba(238,206,255,1)", hot: "rgba(208,128,255,0.95)", core: "rgba(250,232,255,0.95)",
  }, // 修罗：紫黑雷纹
};

/** 把 rgba 的 alpha 替换为指定值（用于渐变色标复用主色） */
function rgbaAlpha(color: string, alpha: number): string {
  return color.replace(/[\d.]+\)$/, `${alpha})`);
}

/** 低 DPI 下 blur 半径减半，避免高密度画布同步烘焙过慢 */
function neidanBlur(px: number): number {
  return px > 1 ? Math.max(1, Math.round(px / 2)) : px;
}

export function bakeNeidanArrays(scene: Phaser.Scene): void {
  const RADII = [208, 176, 124]; // 三层同心圆（512 纹理）
  const TICKS: Record<string, number> = { tian: 24, mo: 16, ren: 24, xiuluo: 20 };

  for (const [realm, key] of Object.entries(NEIDAN_ARRAY_KEYS)) {
    const spec = NEIDAN_SPECS[realm];
    canvasTexture(scene, key, 512, 512, (ctx, w, h) => {
      ctx.translate(w / 2, h / 2);

      // 1. 底晕：环状径向渐变，营造内发光氛围
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const halo = ctx.createRadialGradient(0, 0, 40, 0, 0, 244);
      halo.addColorStop(0, "rgba(0,0,0,0)");
      halo.addColorStop(0.52, rgbaAlpha(spec.glow, 0.10));
      halo.addColorStop(0.78, rgbaAlpha(spec.line, 0.16));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, 244, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // 2. 外发光环：模糊 + screen，制造霓虹底光
      ctx.save();
      ctx.filter = `blur(${neidanBlur(8)}px)`;
      ctx.globalCompositeOperation = "screen";
      ctx.strokeStyle = spec.glow;
      ctx.lineWidth = 12;
      for (const r of RADII) {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();

      // 3. 主体环 + 径向刻度
      ctx.save();
      ctx.shadowColor = spec.glow;
      ctx.shadowBlur = neidanBlur(10);
      ctx.strokeStyle = spec.line;
      ctx.lineWidth = 2.4;
      for (const r of RADII) {
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.lineWidth = 1.6;
      const ticks = TICKS[realm] ?? 24;
      for (let i = 0; i < ticks; i++) {
        const a = (i / ticks) * Math.PI * 2;
        const major = i % 4 === 0;
        const r0 = major ? 180 : 200;
        const r1 = major ? 238 : 220;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();

      // 4. 金属高光：每环 4 段短弧，模拟参考图反光边
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = spec.core;
      ctx.lineWidth = 1.1;
      for (const r of RADII) {
        for (let k = 0; k < 4; k++) {
          const start = k * Math.PI / 2 + 0.12;
          ctx.beginPath(); ctx.arc(0, 0, r, start, start + 0.42); ctx.stroke();
        }
      }
      ctx.restore();

      // 5. 界别图案：三层叠加（外晕 / 主体 / 白芯）
      const drawEmblem = (layer: "glow" | "body" | "core"): void => {
        ctx.save();
        if (layer === "glow") {
          ctx.filter = `blur(${neidanBlur(6)}px)`;
          ctx.globalCompositeOperation = "screen";
          ctx.strokeStyle = spec.glow;
          ctx.fillStyle = spec.glow;
          ctx.lineWidth = 7;
        } else if (layer === "body") {
          ctx.shadowColor = spec.glow;
          ctx.shadowBlur = neidanBlur(8);
          ctx.strokeStyle = spec.line;
          ctx.fillStyle = spec.hot;
          ctx.lineWidth = 2.6;
        } else {
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = spec.core;
          ctx.fillStyle = spec.core;
          ctx.lineWidth = 1;
        }

        if (realm === "tian") {
          // 天界：完整八向卦爻（含断爻）+ 锥形金光
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
            const x = Math.cos(a) * 150, y = Math.sin(a) * 150;
            const nx = Math.cos(a), ny = Math.sin(a);
            for (let k = -1; k <= 1; k++) {
              const off = k * 18;
              const px = x - ny * off, py = y + nx * off;
              const broken = (i + k + 8) % 3 === 0;
              ctx.beginPath();
              if (broken) {
                ctx.moveTo(px - nx * 13, py - ny * 13);
                ctx.lineTo(px - nx * 4, py - ny * 4);
                ctx.moveTo(px + nx * 4, py + ny * 4);
                ctx.lineTo(px + nx * 13, py + ny * 13);
              } else {
                ctx.moveTo(px - nx * 13, py - ny * 13);
                ctx.lineTo(px + nx * 13, py + ny * 13);
              }
              ctx.stroke();
            }
            if (layer === "body") {
              const g = ctx.createLinearGradient(
                Math.cos(a) * 124, Math.sin(a) * 124,
                Math.cos(a) * 230, Math.sin(a) * 230,
              );
              g.addColorStop(0, rgbaAlpha(spec.hot, 0));
              g.addColorStop(1, rgbaAlpha(spec.core, 0.55));
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a - 0.07) * 124, Math.sin(a - 0.07) * 124);
              ctx.lineTo(Math.cos(a) * 230, Math.sin(a) * 230);
              ctx.lineTo(Math.cos(a + 0.07) * 124, Math.sin(a + 0.07) * 124);
              ctx.closePath(); ctx.fill();
            }
          }
        } else if (realm === "mo") {
          // 魔界：12 条火焰舌（贝塞尔曲线 + 渐变填充）
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const tx = -Math.sin(a), ty = Math.cos(a);
            const c = (r: number, t: number): [number, number] =>
              [Math.cos(a) * r + tx * t, Math.sin(a) * r + ty * t];
            const [x0, y0] = c(128, 0);
            const [x1, y1] = c(164, 11);
            const [x2, y2] = c(196, -9);
            const [x3, y3] = c(228, 0);
            const [x4, y4] = c(196, 9);
            const [x5, y5] = c(164, -11);
            if (layer === "body") {
              const g = ctx.createLinearGradient(x0, y0, x3, y3);
              g.addColorStop(0, "rgba(92,8,10,0.15)");
              g.addColorStop(0.45, rgbaAlpha(spec.line, 0.6));
              g.addColorStop(0.8, spec.hot);
              g.addColorStop(1, spec.core);
              ctx.fillStyle = g;
            }
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
            ctx.bezierCurveTo(x4, y4, x5, y5, x0, y0);
            if (layer === "body") ctx.fill();
            else if (layer === "core") ctx.stroke();
          }
        } else if (realm === "ren") {
          // 人界：6 组 S 形流水云纹 + 水痕弧
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const tx = -Math.sin(a), ty = Math.cos(a);
            const c = (r: number, t: number): [number, number] =>
              [Math.cos(a) * r + tx * t, Math.sin(a) * r + ty * t];
            const [x0, y0] = c(104, 0);
            const [x1, y1] = c(130, 24);
            const [x2, y2] = c(154, -24);
            const [x3, y3] = c(178, 0);
            const [x4, y4] = c(154, 6);
            const [x5, y5] = c(130, 6);
            if (layer === "body") {
              const g = ctx.createLinearGradient(x0, y0, x3, y3);
              g.addColorStop(0, rgbaAlpha(spec.hot, 0));
              g.addColorStop(0.6, spec.hot);
              g.addColorStop(1, rgbaAlpha(spec.core, 0.85));
              ctx.fillStyle = g;
            }
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
            ctx.bezierCurveTo(x4, y4, x5, y5, x0, y0);
            layer === "body" ? ctx.fill() : ctx.stroke();
          }
          if (layer !== "glow") {
            ctx.lineWidth = layer === "core" ? 0.8 : 1.6;
            for (const r of [150, 168]) {
              for (let i = 0; i < 4; i++) {
                const a = (i / 4) * Math.PI * 2;
                ctx.beginPath(); ctx.arc(0, 0, r, a, a + 0.75); ctx.stroke();
              }
            }
          }
        } else {
          // 修罗：10 枚兽牙 + 雷纹折线
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const p = (r: number, t: number): [number, number] =>
              [Math.cos(a + t) * r, Math.sin(a + t) * r];
            const [ax, ay] = p(88, 0);
            const [bx, by] = p(144, 0.14);
            const [cx2, cy2] = p(124, 0);
            if (layer === "body") {
              const g = ctx.createLinearGradient(ax, ay, bx, by);
              g.addColorStop(0, "rgba(60,20,80,0.2)");
              g.addColorStop(0.6, spec.line);
              g.addColorStop(1, spec.core);
              ctx.fillStyle = g;
            }
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.lineTo(cx2, cy2);
            ctx.closePath();
            layer === "body" ? ctx.fill() : ctx.stroke();
          }
          ctx.lineWidth = layer === "core" ? 0.8 : 2.2;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            ctx.beginPath();
            for (let k = 0; k <= 4; k++) {
              const r = 124 + k * 23;
              const t = a + (k % 2 === 0 ? 0.06 : -0.06);
              const x = Math.cos(t) * r, y = Math.sin(t) * r;
              k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            }
            ctx.stroke();
            if (layer === "core") {
              const ex = Math.cos(a + 0.06) * 216, ey = Math.sin(a + 0.06) * 216;
              ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
        ctx.restore();
      };
      drawEmblem("glow");
      drawEmblem("body");
      drawEmblem("core");

      // 6. 节点：8 颗径向渐变火珠 + 外环
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const x = Math.cos(a) * 208, y = Math.sin(a) * 208;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const bead = ctx.createRadialGradient(x, y, 0, x, y, 15);
        bead.addColorStop(0, spec.core);
        bead.addColorStop(0.3, spec.node);
        bead.addColorStop(1, rgbaAlpha(spec.node, 0));
        ctx.fillStyle = bead;
        ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = spec.core;
        ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    });
  }
}
