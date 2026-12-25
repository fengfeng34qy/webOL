import Phaser from "phaser";
import { canvasTexture } from "../quality";
import { seededRng } from "../../shared/random";
import { MAP } from "../mapArt";
export const KEY = { paperBright: "m_paper_bright", sun: "m_sun", cloud: "m_cloud_bright" } as const;

/** 二次贝塞尔采样为点列（Phaser Graphics 无 quadraticCurveTo） */
export function quadPoints(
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
    const rand = seededRng(2026);
    const drawHill = (baseY: number, amp: number, color: string, seed: number): void => {
      const r = seededRng(seed);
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
