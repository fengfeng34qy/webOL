import Phaser from "phaser";
import { rng } from "../painterly";
import { canvasTexture } from "../quality";
export const KEY = {
  halo: "t_halo",
  cloud: "t_cloud",
  mist: "t_mist",
  ray: "t_ray",
  petal: "t_petal",
  vignette: "t_vignette",
  pine: "t_pine",
  bamboo: "t_bamboo",
  sky: "t_sky_title",
  moon: "t_moon",
} as const;

/** 一次性烘焙标题页所需全部纹理（幂等，可跨场景重启复用） */
export function ensureTitleTextures(scene: Phaser.Scene): void {
  // 天空：垂直渐变 + 地平暖光 + 月侧辉光 + 颗粒
  canvasTexture(scene, KEY.sky, 960, 540, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#03050b");
    sky.addColorStop(0.4, "#060d19");
    sky.addColorStop(0.68, "#0a1525");
    sky.addColorStop(0.85, "#171d2e");
    sky.addColorStop(1, "#080b13");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const horizon = ctx.createRadialGradient(650, 340, 20, 650, 340, 420);
    horizon.addColorStop(0, "rgba(232,201,142,0.1)");
    horizon.addColorStop(0.45, "rgba(196,170,140,0.045)");
    horizon.addColorStop(1, "rgba(196,170,140,0)");
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 0, w, h);

    const moonGlow = ctx.createRadialGradient(700, 120, 10, 700, 120, 260);
    moonGlow.addColorStop(0, "rgba(255,240,205,0.16)");
    moonGlow.addColorStop(0.5, "rgba(220,206,176,0.055)");
    moonGlow.addColorStop(1, "rgba(220,206,176,0)");
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, w, h);

    const rand = rng(913);
    ctx.fillStyle = "rgba(255,255,255,0.028)";
    for (let i = 0; i < 2600; i++) {
      ctx.fillRect(rand() * w, rand() * h, 1, 1);
    }
  });

  // 月盘：径向明暗 + 月海 + 边缘融入夜空
  canvasTexture(scene, KEY.moon, 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 2 - 2;
    const base = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, r * 0.08, cx, cy, r);
    base.addColorStop(0, "#fdf6e0");
    base.addColorStop(0.5, "#f4e8c6");
    base.addColorStop(0.82, "#e7d7b0");
    base.addColorStop(1, "#d9c69c");
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 月海（低对比斑点）
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.filter = "blur(6px)";
    const rand = rng(1201);
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * r * 0.62;
      const m = ctx.createRadialGradient(
        cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0,
        cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.14 + rand() * 0.22),
      );
      m.addColorStop(0, "rgba(176,158,124,0.22)");
      m.addColorStop(1, "rgba(176,158,124,0)");
      ctx.fillStyle = m;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";
    // 边缘压暗，融入夜色
    const edge = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
    edge.addColorStop(0, "rgba(6,9,16,0)");
    edge.addColorStop(0.86, "rgba(6,9,16,0.12)");
    edge.addColorStop(1, "rgba(6,9,16,0.5)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  });

  // 柔和光斑（星、萤火、月晕、灯笼共用）
  canvasTexture(scene, KEY.halo, 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(255,255,255,0.62)");
    g.addColorStop(0.46, "rgba(255,255,255,0.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 云团：多枚径向渐变 + 模糊
  canvasTexture(scene, KEY.cloud, 512, 220, (ctx, w, h) => {
    const rand = rng(91);
    ctx.filter = "blur(7px)";
    for (let i = 0; i < 9; i++) {
      const x = 90 + rand() * 330;
      const y = 108 + (rand() - 0.5) * 66;
      const rx = 72 + rand() * 86;
      const ry = rx * (0.28 + rand() * 0.1);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
      const a = 0.5 + rand() * 0.35;
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.42})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.translate(-x, -y);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.filter = "none";
    void w;
    void h;
  });

  // 雾带：横向扁椭圆 + 大模糊
  canvasTexture(scene, KEY.mist, 640, 220, (ctx, w, h) => {
    ctx.filter = "blur(16px)";
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,0.6)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w * 0.47, h * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.filter = "none";
  });

  // 月下光柱（上窄下宽，向下渐隐）
  canvasTexture(scene, KEY.ray, 360, 640, (ctx, w, h) => {
    ctx.filter = "blur(18px)";
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0.5)");
    g.addColorStop(0.4, "rgba(255,255,255,0.14)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 16, 0);
    ctx.lineTo(w * 0.5 + 16, 0);
    ctx.lineTo(w * 0.5 + 148, h);
    ctx.lineTo(w * 0.5 - 148, h);
    ctx.closePath();
    ctx.fill();
    ctx.filter = "none";
  });

  // 花瓣
  canvasTexture(scene, KEY.petal, 20, 16, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,231,236,0.98)");
    g.addColorStop(0.55, "rgba(246,189,204,0.92)");
    g.addColorStop(1, "rgba(212,148,174,0.78)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.05);
    ctx.bezierCurveTo(w * 0.94, h * 0.28, w * 0.88, h * 0.8, w * 0.5, h * 0.98);
    ctx.bezierCurveTo(w * 0.12, h * 0.8, w * 0.06, h * 0.28, w * 0.5, h * 0.05);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.16);
    ctx.lineTo(w * 0.5, h * 0.84);
    ctx.stroke();
  });

  // 柔和暗角（径向，替代条带式）
  canvasTexture(scene, KEY.vignette, 512, 512, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.16, w / 2, h / 2, w * 0.62);
    g.addColorStop(0, "rgba(4,6,12,0)");
    g.addColorStop(0.62, "rgba(4,6,12,0.24)");
    g.addColorStop(1, "rgba(4,6,12,0.8)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 前景松枝（白色剪影，用 tint 上色）
  canvasTexture(scene, KEY.pine, 480, 320, (ctx, w, h) => {
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineCap = "round";
    // 主枝：从左上出枝，向右下探出
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(-16, 26);
    ctx.bezierCurveTo(90, 48, 168, 96, 268, 92);
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(96, 52);
    ctx.bezierCurveTo(150, 96, 196, 132, 252, 150);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(210, 88);
    ctx.bezierCurveTo(250, 112, 300, 118, 350, 104);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(286, 92);
    ctx.bezierCurveTo(330, 150, 380, 176, 430, 176);
    ctx.stroke();

    // 松针簇
    ctx.filter = "blur(0.9px)";
    const rand = rng(57);
    const clusters: Array<[number, number, number]> = [
      [90, 46, 0.5],
      [170, 84, 0.9],
      [248, 96, 0.4],
      [210, 118, 1.2],
      [320, 104, 0.2],
      [360, 116, 0.9],
      [408, 168, 1.1],
      [280, 140, 1.6],
      [120, 60, 1.4],
    ];
    for (const [cx, cy, base] of clusters) {
      for (let i = 0; i < 16; i++) {
        const a = base + (i / 16) * Math.PI * 2 + rand() * 0.2;
        const len = 20 + rand() * 22;
        ctx.lineWidth = 1.5 + rand() * 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.7);
        ctx.stroke();
      }
    }
    ctx.filter = "none";
    void w;
    void h;
  });

  // 前景竹叶（白色剪影）
  canvasTexture(scene, KEY.bamboo, 460, 420, (ctx, w, h) => {
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineCap = "round";
    // 竹竿
    for (let s = 0; s < 4; s++) {
      const x0 = 40 + s * 62;
      const lean = 30 + s * 26;
      ctx.lineWidth = 7 - s * 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, h + 20);
      ctx.quadraticCurveTo(x0 + lean * 0.4, h * 0.55, x0 + lean, 30 + s * 26);
      ctx.stroke();
      // 竹节
      ctx.lineWidth = 2;
      for (let n = 1; n < 5; n++) {
        const t = n / 5;
        const x = x0 + lean * t * 1.02;
        const y = h + 20 - (h - 10) * t;
        ctx.beginPath();
        ctx.moveTo(x - 9, y);
        ctx.lineTo(x + 9, y - 2);
        ctx.stroke();
      }
    }
    // 竹叶
    ctx.filter = "blur(0.6px)";
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    const rand = rng(77);
    for (let i = 0; i < 30; i++) {
      const bx = 70 + rand() * 340;
      const by = 40 + rand() * 300;
      const ang = -1.9 + rand() * 1.4;
      const len = 34 + rand() * 34;
      const wd = 6 + rand() * 5;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.5, -wd, len, 0);
      ctx.quadraticCurveTo(len * 0.5, wd * 0.55, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.filter = "none";
    void w;
  });
}

/** 天空底图（已烘焙，直接铺图） */
