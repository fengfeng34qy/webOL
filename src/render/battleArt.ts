/**
 * 生产级战斗舞台：云海悬台 · 星夜问道。
 *
 * 设计目标：
 * - 三层山脊 + 云海 + 月轮 + 光柱构成远景纵深；
 * - 中央石质擂台带透视石纹、刻印法阵、苔痕与水光，作为角色演出的稳定地平面；
 * - 左右残柱/松竹/前景雾框住画面，HUD 上下墨带保证信息可读；
 * - 所有柔边元素用 Canvas 2D 预烘焙，剪影用 Graphics，零外部图片依赖。
 */

import Phaser from "phaser";
import { paintRidge, rng } from "./painterly";
import { canvasTexture } from "./quality";
import { bakeNeidanArrays } from "./neidanArrayArt";
import {
  ensureTitleTextures,
  paintBamboo,
  paintGate,
  paintPine,
  paintSoftVignette,
  spawnFireflies,
  spawnPetals,
} from "./titleArt";

export const BATTLE = {
  W: 960,
  H: 540,
  FLOOR_Y: 180,
  GROUND_Y: 440,
} as const;

export interface BattlePalette {
  sky: [string, string, string, string, string];
  aurora: string;
  moon: string;
  ridgeFar: number;
  ridgeMid: number;
  ridgeNear: number;
  rim: number;
  arenaTop: string;
  arenaBottom: string;
  rune: number;
  lantern: number;
  mist: number;
  petal: number;
}

const PALETTES: Record<number, BattlePalette> = {
  1: {
    sky: ["#02040a", "#061324", "#0a2432", "#123640", "#071015"],
    aurora: "rgba(96,220,200,0.20)",
    moon: "rgba(238,244,224,0.95)",
    ridgeFar: 0x122a36,
    ridgeMid: 0x0b1c26,
    ridgeNear: 0x061018,
    rim: 0x9fe8d8,
    arenaTop: "#1b2d2d",
    arenaBottom: "#050a0c",
    rune: 0x8fe6c8,
    lantern: 0xffa964,
    mist: 0xa8d8d0,
    petal: 0xf0b3c0,
  },
  2: {
    sky: ["#120a14", "#2a1422", "#5a2f34", "#a85a42", "#160c10"],
    aurora: "rgba(255,176,120,0.18)",
    moon: "rgba(255,226,196,0.9)",
    ridgeFar: 0x3a2830,
    ridgeMid: 0x241822,
    ridgeNear: 0x120b10,
    rim: 0xffc08a,
    arenaTop: "#322326",
    arenaBottom: "#100b0e",
    rune: 0xffb06a,
    lantern: 0xffb06a,
    mist: 0xe0c8bc,
    petal: 0xf3c08a,
  },
  3: {
    sky: ["#03030a", "#0b0818", "#1a1330", "#34204a", "#08050c"],
    aurora: "rgba(150,110,255,0.20)",
    moon: "rgba(214,224,250,0.9)",
    ridgeFar: 0x1a1428,
    ridgeMid: 0x0d0a16,
    ridgeNear: 0x06040a,
    rim: 0xb49cff,
    arenaTop: "#181522",
    arenaBottom: "#07050c",
    rune: 0xb98cff,
    lantern: 0xb98cff,
    mist: 0xa9b6d6,
    petal: 0xbca6ff,
  },
};

function bakeSky(scene: Phaser.Scene, id: number, p: BattlePalette): void {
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

function bakeArena(scene: Phaser.Scene, id: number, p: BattlePalette): void {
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

function bakeForeground(scene: Phaser.Scene, id: number, p: BattlePalette): void {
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

function bakeRune(scene: Phaser.Scene): void {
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

function bakeLightPool(scene: Phaser.Scene): void {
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

function bakeHudBands(scene: Phaser.Scene): void {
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

function bakeSwash(scene: Phaser.Scene): void {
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

function bakeDim(scene: Phaser.Scene): void {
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

function paintCloudSea(scene: Phaser.Scene, p: BattlePalette, depthBase: number): void {
  const bands = [
    { y: 196, alpha: 0.13, tint: p.mist, speed: 128000, scaleX: 2.6, scaleY: 0.52 },
    { y: 226, alpha: 0.1, tint: p.mist, speed: 98000, scaleX: 3.4, scaleY: 0.64 },
    { y: 258, alpha: 0.06, tint: p.mist, speed: 76000, scaleX: 4.4, scaleY: 0.76 },
  ];
  bands.forEach((b, idx) => {
    const imgW = 512 * b.scaleX;
    const span = imgW * 0.72;
    const total = span * 3;
    const imgs: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < 3; i++) {
      const img = scene.add
        .image(-imgW + i * span, b.y, "t_cloud")
        .setScale(b.scaleX, b.scaleY)
        .setTint(b.tint)
        .setAlpha(b.alpha)
        .setDepth(depthBase + idx);
      imgs.push(img);
    }
    scene.tweens.add({
      targets: imgs,
      x: `+=${total}`,
      duration: b.speed,
      repeat: -1,
      ease: "Linear",
    });
  });
}

function paintMoonRays(scene: Phaser.Scene, p: BattlePalette, reduced: boolean): void {
  const spec: Array<[number, number, number]> = [
    [-0.3, 1.5, 0.045],
    [-0.08, 1.9, 0.065],
    [0.16, 1.3, 0.04],
  ];
  for (const [angle, scale, alpha] of spec) {
    const ray = scene.add
      .image(166, 96, "t_ray")
      .setOrigin(0.5, 0.01)
      .setScale(scale)
      .setRotation(angle)
      .setTint(p.rim)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9.01);
    if (!reduced) {
      scene.tweens.add({
        targets: ray,
        rotation: angle + Phaser.Math.DegToRad(2.2),
        alpha: alpha * 0.62,
        duration: 7600 + scale * 2600,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
  }
}

function paintPillar(
  scene: Phaser.Scene,
  x: number,
  topY: number,
  bottomY: number,
  p: BattlePalette,
  depth: number,
  flip: boolean,
  reduced: boolean,
): void {
  const g = scene.add.graphics().setDepth(depth);
  const w = 26;
  g.fillStyle(0x03070a, 0.96);
  g.fillRect(x - w / 2, topY, w, bottomY - topY);
  g.fillTriangle(x - w / 2, topY, x + w / 2, topY + 8, x + w / 2, topY + 26);
  g.fillRect(x - w * 0.95, bottomY - 15, w * 1.9, 15);
  g.fillRect(x - w * 0.8, topY + 34, w * 1.6, 6);
  // 内侧轮廓光
  g.lineStyle(1.4, p.rim, 0.16);
  const edgeX = flip ? x - w / 2 : x + w / 2;
  g.lineBetween(edgeX, topY + 12, edgeX, bottomY - 18);
  // 苔痕
  const rand = rng(Math.floor(x) + 77);
  g.fillStyle(0x2b4a3b, 0.3);
  for (let i = 0; i < 5; i++) {
    g.fillEllipse(x + (rand() - 0.5) * w, bottomY - 22 - rand() * 80, 8 + rand() * 12, 3 + rand() * 4);
  }

  const lx = x + (flip ? -18 : 18);
  const ly = topY + 48;
  const halo = scene.add
    .image(lx, ly, "t_halo")
    .setScale(0.18)
    .setTint(p.lantern)
    .setAlpha(0.55)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(depth + 1);
  scene.add.rectangle(lx, ly, 6, 10, 0xffc07a, 0.9).setDepth(depth + 1);
  if (!reduced) {
    scene.tweens.add({
      targets: halo,
      alpha: 0.3,
      scale: 0.21,
      duration: 1900 + Math.random() * 1200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }
}

function spawnMotes(scene: Phaser.Scene, p: BattlePalette, reduced: boolean): void {
  if (reduced) return;
  const rand = rng(991);
  for (let i = 0; i < 16; i++) {
    const x = 80 + rand() * 260;
    const y = 130 + rand() * 240;
    const dot = scene.add
      .image(x, y, "t_halo")
      .setScale(0.018 + rand() * 0.028)
      .setTint(p.rune)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9.45);
    scene.tweens.add({
      targets: dot,
      alpha: { from: 0, to: 0.24 + rand() * 0.3 },
      y: y - 30 - rand() * 60,
      x: x + (rand() - 0.5) * 30,
      duration: 3000 + rand() * 3600,
      yoyo: true,
      repeat: -1,
      delay: rand() * 2600,
      ease: "Sine.easeInOut",
    });
  }
}

export interface BattleStageOpts {
  chapterId: number;
  reducedMotion: boolean;
}

/** 铺陈战斗舞台；单位与 HUD 由 BattleScene 继续添加。 */
export function paintBattleStage(scene: Phaser.Scene, o: BattleStageOpts): void {
  const id = o.chapterId >= 1 && o.chapterId <= 3 ? o.chapterId : 1;
  const p = PALETTES[id];
  const reduced = o.reducedMotion;

  // ---- 天空 / 月轮 ----
  scene.add.image(0, 0, `b2_sky_${id}`).setOrigin(0).setDepth(0);
  const halo = scene.add
    .image(166, 110, "t_halo")
    .setScale(0.95)
    .setTint(0xdcc79b)
    .setAlpha(0.22)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(2);
  scene.add.image(166, 110, "t_moon").setDisplaySize(62, 62).setAlpha(0.92).setDepth(3);
  scene.add
    .image(166, 134, "t_cloud")
    .setScale(1.15, 0.42)
    .setTint(0x6d87a6)
    .setAlpha(0.28)
    .setDepth(2);
  if (!reduced) {
    scene.tweens.add({
      targets: halo,
      alpha: 0.15,
      scale: 1.04,
      duration: 5200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  // ---- 三层山脊 ----
  const far = scene.add.graphics().setDepth(4);
  paintRidge(far, BATTLE.W, BATTLE.H, {
    baseY: 196,
    amp: 44,
    color: p.ridgeFar,
    rim: p.rim,
    rimAlpha: 0.2,
    seed: 11 + id,
    haze: 0.52,
  });
  const mid = scene.add.graphics().setDepth(5);
  paintRidge(mid, BATTLE.W, BATTLE.H, {
    baseY: 238,
    amp: 30,
    color: p.ridgeMid,
    rim: p.rim,
    rimAlpha: 0.12,
    seed: 27 + id,
    haze: 0.42,
  });
  const near = scene.add.graphics().setDepth(6);
  paintRidge(near, BATTLE.W, BATTLE.H, {
    baseY: 286,
    amp: 22,
    color: p.ridgeNear,
    rim: p.rim,
    rimAlpha: 0.07,
    seed: 39 + id,
    haze: 0.32,
  });

  // ---- 云海 / 山门：压在擂台远端，单位仍在其前方 ----
  paintMoonRays(scene, p, reduced);
  paintGate(scene, 812, 238, 0.95, 0x08141a, 9.02);
  paintCloudSea(scene, p, 9.05);

  // ---- 擂台 ----
  scene.add.image(0, BATTLE.FLOOR_Y, `b2_arena_${id}`).setOrigin(0).setDepth(9);
  const pool = scene.add
    .image(480, 432, "b2_lightpool")
    .setScale(1.7, 0.95)
    .setTint(p.rune)
    .setAlpha(0.16)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.2);
  const rune = scene.add
    .image(480, 430, "b2_rune")
    .setScale(1.25)
    .setAlpha(0.15)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.3);
  if (!reduced) {
    scene.tweens.add({
      targets: rune,
      rotation: Math.PI * 2,
      duration: 60000,
      repeat: -1,
      ease: "Linear",
    });
    scene.tweens.add({
      targets: rune,
      alpha: 0.1,
      scale: 1.29,
      duration: 3600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    scene.tweens.add({
      targets: pool,
      alpha: 0.11,
      scaleX: 1.78,
      duration: 4200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  // ---- 后景雾 ----
  scene.add
    .image(480, 330, "t_mist")
    .setDisplaySize(1120, 120)
    .setTint(p.mist)
    .setAlpha(0.15)
    .setDepth(9.6);

  // ---- 侧柱 / 前景 ----
  paintPillar(scene, 38, 158, 470, p, 30, false, reduced);
  paintPillar(scene, 922, 158, 470, p, 30, true, reduced);
  scene.add.image(0, 300, `b2_fg_${id}`).setOrigin(0).setDepth(32).setAlpha(0.96);
  paintPine(scene, -18, 96, 0.42, 31);
  paintBamboo(scene, 978, 516, 0.72, 31);
  scene.add
    .image(480, 506, "t_mist")
    .setDisplaySize(1220, 132)
    .setTint(p.mist)
    .setAlpha(0.1)
    .setDepth(34);

  paintSoftVignette(scene, BATTLE.W, BATTLE.H, id === 3 ? 0.86 : 0.78, 40);

  // ---- 氛围粒子 ----
  if (!reduced) {
    spawnPetals(scene, { w: BATTLE.W, h: BATTLE.H, count: 10, depth: 18, seed: 501 + id });
    spawnFireflies(scene, { x: 812, y: 356, r: 130, count: 12, depth: 9.7, seed: 77 + id });
    spawnFireflies(scene, { x: 150, y: 380, r: 90, count: 7, depth: 9.7, seed: 177 + id });
    spawnMotes(scene, p, reduced);
  }
}

/** 天光在角色脚下的冷/暖光池。 */
export function addGroundPool(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number,
  alpha = 0.13,
): void {
  scene.add
    .image(x, y, "t_halo")
    .setScale(0.55, 0.2)
    .setTint(color)
    .setAlpha(alpha)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(9.5);
}

export function dimTexture(): string {
  return "b_dim";
}

export function swashTexture(): string {
  return "b_swash";
}

export function paletteFor(chapterId: number): BattlePalette {
  return PALETTES[chapterId] ?? PALETTES[1];
}
