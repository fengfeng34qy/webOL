import Phaser from "phaser";
import { rng } from "./painterly";
import { canvasTexture } from "./quality";

/**
 * 标题页专用美术资源与绘制工具。
 * 关键思路：云、雾、月晕、光柱、花瓣、松竹等"柔边"元素用 Canvas 2D 渐变 + 模糊
 * 预烘焙成纹理，避免 Phaser Graphics 硬边导致的廉价感；仅剪影类用 Graphics。
 */

export const SERIF = '"Songti SC","STSong","Noto Serif SC","SimSun","Source Han Serif SC",serif';

const KEY = {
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
export function paintTitleSky(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, KEY.sky).setOrigin(0).setDisplaySize(w, h).setDepth(0);
}

/** 星空：柔光小点 + 慢闪 */
export function paintStarfield(
  scene: Phaser.Scene,
  opts: { w: number; h: number; count?: number; maxY?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 21);
  const count = opts.count ?? 90;
  const maxY = opts.maxY ?? opts.h * 0.55;
  for (let i = 0; i < count; i++) {
    const x = rand() * opts.w;
    const y = rand() * rand() * maxY;
    const s = 0.018 + rand() * 0.034;
    const star = scene.add
      .image(x, y, KEY.halo)
      .setScale(s)
      .setTint(rand() < 0.78 ? 0xdfeaff : 0xf7e6c4)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.14 + rand() * 0.42)
      .setDepth(1);
    scene.tweens.add({
      targets: star,
      alpha: 0.08 + rand() * 0.18,
      duration: 1100 + rand() * 2400,
      yoyo: true,
      repeat: -1,
      delay: rand() * 2000,
      ease: "Sine.easeInOut",
    });
  }
}

/** 月亮：外晕 + 月盘 + 横渡云丝 */
export function paintMoonCluster(
  scene: Phaser.Scene,
  x: number,
  y: number,
  r: number,
  reduceMotion = false,
): void {
  const halo = scene.add
    .image(x, y, KEY.halo)
    .setScale((r * 7.5) / 128)
    .setTint(0xdcc79b)
    .setAlpha(0.26)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(2);
  if (!reduceMotion) {
    scene.tweens.add({
      targets: halo,
      alpha: 0.18,
      scale: halo.scale * 1.05,
      duration: 5200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  scene.add.image(x, y, KEY.moon).setDisplaySize(r * 2, r * 2).setDepth(3);

  // 横渡云丝
  const veilA = scene.add
    .image(x - 40, y + 12, KEY.cloud)
    .setScale(1.45, 0.6)
    .setTint(0x6d87a6)
    .setAlpha(0.42)
    .setDepth(4);
  const veilB = scene.add
    .image(x + 60, y - 18, KEY.cloud)
    .setScale(0.9, 0.34)
    .setTint(0x94a8bd)
    .setAlpha(0.22)
    .setDepth(4);
  scene.add
    .image(x - 6, y + r * 0.92, KEY.mist)
    .setDisplaySize(r * 3.6, r * 0.7)
    .setTint(0x8199b5)
    .setAlpha(0.3)
    .setRotation(-0.04)
    .setDepth(4);

  if (!reduceMotion) {
    scene.tweens.add({
      targets: veilA,
      x: x + 26,
      alpha: 0.2,
      duration: 21000,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    scene.tweens.add({
      targets: veilB,
      x: x + 6,
      alpha: 0.32,
      duration: 15000,
      yoyo: true,
      repeat: -1,
      delay: 2600,
      ease: "Sine.easeInOut",
    });
  }
}

interface Band {
  y: number;
  alpha: number;
  tint: number;
  speed: number;
  scaleX: number;
  scaleY: number;
}

/** 云海：4 层视差云带，首尾相接循环漂移 */
export function paintCloudSea(scene: Phaser.Scene, _w: number, h: number, depthBase = 9): void {
  const bands: Band[] = [
    { y: h * 0.79, alpha: 0.07, tint: 0x7f97b6, speed: 150, scaleX: 2.4, scaleY: 0.66 },
    { y: h * 0.868, alpha: 0.1, tint: 0x93aac4, speed: 108, scaleX: 3.2, scaleY: 0.8 },
    { y: h * 0.948, alpha: 0.2, tint: 0xa9c2d6, speed: 72, scaleX: 4.4, scaleY: 0.98 },
  ];
  bands.forEach((b, idx) => {
    const imgW = 512 * b.scaleX;
    const span = imgW * 0.72;
    const total = span * 3;
    const imgs: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < 3; i++) {
      const img = scene.add
        .image(-imgW + i * span, b.y, KEY.cloud)
        .setScale(b.scaleX, b.scaleY)
        .setTint(b.tint)
        .setAlpha(b.alpha)
        .setDepth(depthBase + idx);
      imgs.push(img);
    }
    scene.tweens.add({
      targets: imgs,
      x: `+=${total}`,
      duration: b.speed * 1000,
      repeat: -1,
      ease: "Linear",
      onRepeat: () => {
        for (const img of imgs) img.x -= total;
      },
    });
  });
}

/** 月下光柱：以月亮为顶点缓慢摇摆 */
export function paintLightShafts(
  scene: Phaser.Scene,
  x: number,
  y: number,
  depth = 12,
  reduceMotion = false,
): void {
  const spec: Array<[number, number, number, number]> = [
    [-0.34, 1.5, 0.055, 0.03],
    [-0.12, 1.9, 0.08, 0.04],
    [0.14, 1.3, 0.05, 0.024],
  ];
  for (const [angle, scale, alpha, dAlpha] of spec) {
    const ray = scene.add
      .image(x, y, KEY.ray)
      .setOrigin(0.5, 0.01)
      .setScale(scale)
      .setRotation(angle)
      .setTint(0xd9c79b)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(depth);
    if (!reduceMotion) {
      scene.tweens.add({
        targets: ray,
        angle: angle + Phaser.Math.DegToRad(2.4),
        alpha: dAlpha,
        duration: 8000 + scale * 3000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
  }
}

/** 柔和暗角 */
export function paintSoftVignette(
  scene: Phaser.Scene,
  w: number,
  h: number,
  alpha = 0.72,
  depth = 40,
): void {
  scene.add.image(w / 2, h / 2, KEY.vignette).setDisplaySize(w * 1.02, h * 1.02).setAlpha(alpha).setDepth(depth);
}

/** 前景松枝（左上） */
export function paintPine(scene: Phaser.Scene, x: number, y: number, scale: number, depth = 30): void {
  scene.add.image(x, y, KEY.pine).setOrigin(0, 0).setScale(scale).setTint(0x060a12).setAlpha(0.97).setDepth(depth);
}

/** 前景竹（右下） */
export function paintBamboo(scene: Phaser.Scene, x: number, y: number, scale: number, depth = 31): void {
  scene.add
    .image(x, y, KEY.bamboo)
    .setOrigin(1, 1)
    .setScale(scale)
    .setTint(0x05080f)
    .setAlpha(0.96)
    .setDepth(depth);
}

/** 中景仙门牌坊剪影（含两盏暖灯） */
export function paintGate(
  scene: Phaser.Scene,
  x: number,
  groundY: number,
  scale: number,
  color: number,
  depth = 7,
): void {
  const g = scene.add.graphics().setDepth(depth);
  g.fillStyle(color, 1);

  const bay = 30 * scale;
  const pillarW = 7 * scale;
  const bodyH = 46 * scale;

  // 三开间：立柱
  for (const px of [-bay * 1.6, -bay * 0.55, bay * 0.55, bay * 1.6]) {
    g.fillRect(x + px - pillarW / 2, groundY - bodyH - 12 * scale, pillarW, bodyH + 12 * scale);
  }
  // 主梁
  g.fillRect(x - bay * 1.9, groundY - bodyH - 20 * scale, bay * 3.8, 8 * scale);
  // 次梁
  g.fillRect(x - bay * 1.55, groundY - bodyH - 2 * scale, bay * 3.1, 5 * scale);
  // 匾额
  g.fillStyle(0x0f1c2e, 1);
  g.fillRect(x - bay * 0.95, groundY - bodyH - 16 * scale, bay * 1.9, 13 * scale);

  // 檐：两重翘角飞檐（折线近似）
  const eave = (yTop: number, half: number, rise: number): void => {
    g.fillStyle(color, 1);
    g.beginPath();
    g.moveTo(x - half, yTop);
    g.lineTo(x - half * 0.62, yTop - rise);
    g.lineTo(x - half * 0.3, yTop - rise * 0.55);
    g.lineTo(x + half * 0.3, yTop - rise * 0.55);
    g.lineTo(x + half * 0.62, yTop - rise);
    g.lineTo(x + half, yTop);
    g.lineTo(x + half * 0.8, yTop + 4 * scale);
    g.lineTo(x - half * 0.8, yTop + 4 * scale);
    g.closePath();
    g.fillPath();
  };
  eave(groundY - bodyH - 22 * scale, bay * 2.05, 14 * scale);
  eave(groundY - bodyH - 40 * scale, bay * 1.35, 12 * scale);
  // 顶脊
  g.fillRect(x - 2 * scale, groundY - bodyH - 58 * scale, 4 * scale, 20 * scale);

  // 灯笼
  for (const lx of [-bay * 0.55, bay * 0.55]) {
    const l = scene.add
      .image(x + lx, groundY - bodyH + 6 * scale, KEY.halo)
      .setScale(0.2 * scale)
      .setTint(0xffa457)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(depth + 1);
    scene.tweens.add({
      targets: l,
      alpha: 0.34,
      duration: 2200 + Math.random() * 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }
}

/** 落花：缓慢飘落 + 横向摇曳，触底重生 */
export function spawnPetals(
  scene: Phaser.Scene,
  opts: { w: number; h: number; count?: number; depth?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 303);
  const count = opts.count ?? 22;
  const depth = opts.depth ?? 20;
  for (let i = 0; i < count; i++) {
    const p = scene.add
      .image(rand() * opts.w, rand() * opts.h - opts.h, KEY.petal)
      .setScale(0.24 + rand() * 0.3)
      .setAlpha(0.24 + rand() * 0.36)
      .setAngle(rand() * 360)
      .setDepth(depth);
    const fall = 11000 + rand() * 7000;
    const drift = (rand() - 0.5) * 140;
    p.x += drift;
    scene.tweens.add({
      targets: p,
      rotation: p.rotation + (rand() < 0.5 ? -1 : 1) * (2.4 + rand() * 2),
      duration: fall,
      repeat: -1,
    });
    scene.tweens.add({
      targets: p,
      x: `+=${40 + rand() * 40}`,
      duration: 2400 + rand() * 1600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    const fallTween = scene.tweens.add({
      targets: p,
      y: opts.h + 40,
      duration: fall,
      repeat: -1,
      ease: "Linear",
      onRepeat: () => {
        p.y = -30 - rand() * 120;
        p.x = rand() * opts.w;
      },
    });
    fallTween.seek(rand() * fall);
  }
}

/** 萤火：月下、立绘周围缓缓上升的光点 */
export function spawnFireflies(
  scene: Phaser.Scene,
  opts: { x: number; y: number; r: number; count?: number; depth?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 707);
  const count = opts.count ?? 14;
  for (let i = 0; i < count; i++) {
    const p = scene.add
      .image(opts.x + (rand() - 0.5) * opts.r * 2, opts.y + (rand() - 0.5) * opts.r, KEY.halo)
      .setScale(0.035 + rand() * 0.05)
      .setTint(0xffe6a8)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(opts.depth ?? 21);
    const dur = 2800 + rand() * 3200;
    scene.tweens.add({
      targets: p,
      alpha: { from: 0, to: 0.45 + rand() * 0.4 },
      y: p.y - (30 + rand() * 70),
      x: p.x + (rand() - 0.5) * 50,
      duration: dur,
      yoyo: true,
      repeat: -1,
      repeatDelay: rand() * 2200,
      delay: rand() * 2600,
      ease: "Sine.easeInOut",
    });
  }
}

/** 偶发流星 */
export function scheduleShootingStars(
  scene: Phaser.Scene,
  opts: { w: number; h: number; depth?: number },
): void {
  const spawn = (): void => {
    const x = 120 + Math.random() * (opts.w * 0.55);
    const y = 30 + Math.random() * (opts.h * 0.2);
    const len = 60 + Math.random() * 60;
    const g = scene.add.graphics().setDepth(opts.depth ?? 2).setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(1.5, 0xe9f2ff, 0.9);
    g.lineBetween(x, y, x - len, y - len * 0.42);
    g.lineStyle(3.5, 0x9fc4e8, 0.16);
    g.lineBetween(x, y, x - len * 1.1, y - len * 0.46);
    scene.tweens.add({
      targets: g,
      alpha: 0,
      x: 90,
      y: 38,
      duration: 620,
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
    scene.time.delayedCall(7000 + Math.random() * 8000, spawn);
  };
  scene.time.delayedCall(2500 + Math.random() * 3000, spawn);
}

/** 竖排诗句：逐字返回 Text 数组，便于逐字入场 */
export function verticalPoem(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: { size?: number; gap?: number; color?: string; depth?: number } = {},
): Phaser.GameObjects.Text[] {
  const size = opts.size ?? 17;
  const gap = opts.gap ?? 30;
  return [...text].map((ch, i) =>
    scene.add
      .text(x, y + i * gap, ch, {
        fontFamily: SERIF,
        fontSize: `${size}px`,
        color: opts.color ?? "#7f93ac",
      })
      .setOrigin(0.5)
      .setDepth(opts.depth ?? 50)
      .setAlpha(0),
  );
}

/** 朱红印章（带内框与双行字） */
export function makeSeal(
  scene: Phaser.Scene,
  x: number,
  y: number,
  depth = 51,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y).setDepth(depth).setRotation(-0.07);
  const g = scene.add.graphics();
  g.fillStyle(0xa8382c, 0.95);
  g.fillRoundedRect(-23, -23, 46, 46, 3);
  g.lineStyle(1.5, 0xf0dcc0, 0.55);
  g.strokeRoundedRect(-18, -18, 36, 36, 2);
  const t1 = scene.add
    .text(0, -8, "仙", { fontFamily: SERIF, fontSize: "15px", color: "#f6e9d2" })
    .setOrigin(0.5);
  const t2 = scene.add
    .text(0, 10, "途", { fontFamily: SERIF, fontSize: "15px", color: "#f6e9d2" })
    .setOrigin(0.5);
  c.add([g, t1, t2]);
  return c;
}
