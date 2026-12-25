import Phaser from "phaser";

/** 程序化“原画级”背景绘制库：天空渐变 / 山峦剪影 / 云雾漂移 / 星月 / 暗角 / 地面材质 */

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerpColor(a: number, b: number, t: number): number {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  return Phaser.Display.Color.GetColor(
    Math.round(ca.red + (cb.red - ca.red) * t),
    Math.round(ca.green + (cb.green - ca.green) * t),
    Math.round(ca.blue + (cb.blue - ca.blue) * t),
  );
}

/** 垂直天空渐变（1px 行 + 轻微抖动防 banding） */
export function paintSky(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  top: number,
  bottom: number,
  opts: { horizon?: number; glow?: { x: number; y: number; r: number; color: number } } = {},
): void {
  const horizon = opts.horizon ?? 1;
  const r = rng(7);
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, y / (h * horizon));
    const jitter = (r() - 0.5) * 3;
    const c = lerpColor(top, bottom, Math.max(0, Math.min(1, t + jitter / 255)));
    g.fillStyle(c, 1);
    g.fillRect(0, y, w, 1);
  }
  // 地平/光源处的径向暖光（同心圆近似）
  if (opts.glow) {
    const { x, y, r: gr, color } = opts.glow;
    for (let i = 18; i >= 1; i--) {
      g.fillStyle(color, 0.012 * (1 - i / 20));
      g.fillCircle(x, y, gr * (i / 18));
    }
  }
}

/** 远/中景山峦剪影（正弦叠加轮廓） */
export function paintRidge(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  opts: {
    baseY: number;
    amp: number;
    color: number;
    alpha?: number;
    seed?: number;
    freq1?: number;
    freq2?: number;
    /** 山顶轮廓光颜色（不传则无） */
    rim?: number;
    rimAlpha?: number;
    /** 山脚空气雾强度 0..1 */
    haze?: number;
    /** 空气雾从画面底部向上淡出（避免山腰出现横向硬边） */
    hazeBottom?: boolean;
    /** 山脊尖锐度（叠加高频锯齿）0..1 */
    jagged?: number;
  },
): void {
  const rand = rng(opts.seed ?? 1);
  const phase = rand() * Math.PI * 2;
  const f1 = opts.freq1 ?? 0.011;
  const f2 = opts.freq2 ?? 0.005;
  const jag = opts.jagged ?? 0;
  const pts: Array<[number, number]> = [];
  for (let x = 0; x <= w; x += 8) {
    const peak =
      jag > 0
        ? Math.abs(Math.sin(x * 0.047 + phase * 2.3)) * jag * opts.amp * 0.9 +
          Math.abs(Math.sin(x * 0.091 + phase)) * jag * opts.amp * 0.35
        : 0;
    const y =
      opts.baseY -
      Math.sin(x * f1 + phase) * opts.amp -
      Math.cos(x * f2 + phase * 1.7) * opts.amp * 0.6 -
      Math.sin(x * 0.023 + phase * 0.5) * opts.amp * 0.25 -
      peak;
    pts.push([x, y]);
  }
  g.fillStyle(opts.color, opts.alpha ?? 1);
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts) g.lineTo(x, y);
  g.lineTo(w, h);
  g.closePath();
  g.fillPath();

  // 山顶轮廓光：仅提亮峰顶段，避免整条山脊变成"缎带"
  if (opts.rim !== undefined) {
    const rimAlpha = opts.rimAlpha ?? 0.4;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const peak = Math.max(0, Math.min(1, (opts.baseY - (y0 + y1) / 2) / Math.max(1, opts.amp)));
      const a = rimAlpha * peak * peak * peak;
      if (a < 0.02) continue;
      g.lineStyle(1.2, opts.rim, a);
      g.lineBetween(x0, y0 + 0.5, x1, y1 + 0.5);
    }
  }

  // 山脚空气雾：向山体内逐渐加深，柔化层与层之间的边界
  if (opts.haze) {
    const steps = 14;
    const strength = opts.haze;
    if (opts.hazeBottom) {
      const bandH = h - opts.baseY;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        g.fillStyle(0x24344c, strength * (1 - t) * (1 - t) * 0.3);
        g.fillRect(0, h - (i + 1) * (bandH / steps) - 1, w, bandH / steps + 2);
      }
    } else {
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        g.fillStyle(0x24344c, strength * (1 - t) * (1 - t) * 0.34);
        g.fillRect(0, opts.baseY + t * (h - opts.baseY), w, (h - opts.baseY) / steps + 1);
      }
    }
  }
}

/** 中景楼阁/塔剪影（简单几何拼装） */
export function paintPagoda(
  g: Phaser.GameObjects.Graphics,
  x: number,
  groundY: number,
  scale: number,
  color: number,
): void {
  g.fillStyle(color, 1);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const y = groundY - i * 22 * scale;
    const halfW = (34 - i * 6) * scale;
    // 檐（外挑梯形）
    g.beginPath();
    g.moveTo(x - halfW - 8 * scale, y);
    g.lineTo(x + halfW + 8 * scale, y);
    g.lineTo(x + halfW, y - 12 * scale);
    g.lineTo(x - halfW, y - 12 * scale);
    g.closePath();
    g.fillPath();
    // 墙体
    g.fillRect(x - halfW * 0.7, y - 20 * scale, halfW * 1.4, 8 * scale);
  }
  // 塔刹
  g.fillRect(x - 2 * scale, groundY - tiers * 22 * scale - 14 * scale, 4 * scale, 16 * scale);
}

/** 树/灌木剪影（圆簇） */
export function paintTreeClump(
  g: Phaser.GameObjects.Graphics,
  x: number,
  groundY: number,
  scale: number,
  color: number,
  seed = 3,
): void {
  const rand = rng(seed + Math.floor(x));
  g.fillStyle(color, 1);
  const n = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const cx = x + (rand() - 0.5) * 34 * scale;
    const cy = groundY - (14 + rand() * 22) * scale;
    const r = (10 + rand() * 12) * scale;
    g.fillCircle(cx, cy, r);
  }
  g.fillRect(x - 2 * scale, groundY - 20 * scale, 4 * scale, 22 * scale);
}

/** 地面：垂直渐变 + 噪点/碎石材质 */
export function paintGround(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  opts: { topY: number; top: number; bottom: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 11);
  const steps = Math.max(1, Math.floor(h - opts.topY));
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    g.fillStyle(lerpColor(opts.top, opts.bottom, t), 1);
    g.fillRect(0, opts.topY + i, w, 1);
  }
  // 碎石/苔点
  for (let i = 0; i < w / 4; i++) {
    const x = rand() * w;
    const y = opts.topY + 6 + rand() * (h - opts.topY - 10);
    const s = 1 + rand() * 2.5;
    const c = lerpColor(opts.top, 0xffffff, rand() * 0.25);
    g.fillStyle(c, 0.12 + rand() * 0.18);
    g.fillEllipse(x, y, s * 2.4, s);
  }
  // 地平线亮边
  g.fillStyle(0xffffff, 0.06);
  g.fillRect(0, opts.topY, w, 2);
}

/** 星空（含闪烁 tween） */
export function paintStars(
  scene: Phaser.Scene,
  opts: { count: number; w: number; h: number; maxY?: number; seed?: number },
): void {
  const rand = rng(opts.seed ?? 21);
  const maxY = opts.maxY ?? opts.h * 0.55;
  for (let i = 0; i < opts.count; i++) {
    const x = rand() * opts.w;
    const y = rand() * maxY;
    const s = rand() < 0.85 ? 2 : 3;
    const star = scene.add
      .rectangle(x, y, s, s, 0xffffff, 0.3 + rand() * 0.6)
      .setDepth(1);
    scene.tweens.add({
      targets: star,
      alpha: 0.12 + rand() * 0.2,
      duration: 900 + rand() * 1800,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
      delay: rand() * 1500,
    });
  }
}

/** 月亮 + 光晕 */
export function paintMoon(
  scene: Phaser.Scene,
  x: number,
  y: number,
  r: number,
  opts: { color?: number; glowColor?: number; depth?: number; halo?: number } = {},
): void {
  const depth = opts.depth ?? 1;
  const g = scene.add.graphics().setDepth(depth);
  const glow = opts.glowColor ?? 0xbfd4e8;
  const halo = opts.halo ?? 1;
  const rings = 16;
  for (let i = rings; i >= 1; i--) {
    g.fillStyle(glow, 0.024);
    g.fillCircle(x, y, r + i * r * 0.22 * halo);
  }
  g.fillStyle(opts.color ?? 0xf2ecd8, 1);
  g.fillCircle(x, y, r);
  // 月海斑点
  g.fillStyle(0xd8d2bc, 0.7);
  g.fillCircle(x - r * 0.3, y - r * 0.15, r * 0.28);
  g.fillCircle(x + r * 0.2, y + r * 0.3, r * 0.2);
}

/** 太阳/光源辉光（无实体圆盘，如落霞） */
export function paintGlow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  color: number,
  opts: { depth?: number; rings?: number } = {},
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(opts.depth ?? 1);
  const rings = opts.rings ?? 18;
  for (let i = rings; i >= 1; i--) {
    g.fillStyle(color, 0.028);
    g.fillCircle(x, y, radius * (i / rings));
  }
  g.fillStyle(color, 0.14);
  g.fillCircle(x, y, radius * 0.3);
  return g;
}

/** 云层：程序纹理 + 横向漂移（多层视差） */
export function ensureCloudTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists("bg_cloud")) return;
  const g = scene.add.graphics();
  g.fillStyle(0xffffff, 1);
  g.fillEllipse(70, 50, 80, 34);
  g.fillEllipse(120, 44, 96, 40);
  g.fillEllipse(170, 52, 76, 30);
  g.fillEllipse(100, 56, 120, 26);
  g.generateTexture("bg_cloud", 230, 80);
  g.destroy();
}

export function driftClouds(
  scene: Phaser.Scene,
  opts: {
    w: number;
    y: number;
    count: number;
    alpha?: number;
    scale?: number;
    speedSec?: number;
    depth?: number;
  },
): void {
  ensureCloudTexture(scene);
  const rand = rng(31);
  for (let i = 0; i < opts.count; i++) {
    const scale = (opts.scale ?? 1) * (0.7 + rand() * 0.9);
    const c = scene.add
      .image(-100 - rand() * opts.w, opts.y + (rand() - 0.5) * 70, "bg_cloud")
      .setAlpha((opts.alpha ?? 0.1) * (0.6 + rand() * 0.8))
      .setScale(scale)
      .setDepth(opts.depth ?? 2);
    const dur = (opts.speedSec ?? 70) * (0.7 + rand() * 0.6) * 1000;
    scene.tweens.add({
      targets: c,
      x: opts.w + 160,
      duration: dur,
      delay: -rand() * dur,
      repeat: -1,
      onRepeat: () => {
        c.y = opts.y + (rand() - 0.5) * 70;
      },
    });
  }
}

/** 贴地雾带（半透明白色扁椭圆缓慢平移） */
export function driftMist(
  scene: Phaser.Scene,
  opts: { w: number; y: number; count: number; alpha?: number; depth?: number },
): void {
  const rand = rng(41);
  for (let i = 0; i < opts.count; i++) {
    const w = 220 + rand() * 320;
    const h = 26 + rand() * 30;
    const g = scene.add.graphics().setDepth(opts.depth ?? 3);
    g.fillStyle(0xdfeaf2, 1);
    g.fillEllipse(0, 0, w, h);
    g.fillEllipse(-w * 0.3, h * 0.1, w * 0.5, h * 0.7);
    g.fillEllipse(w * 0.3, h * 0.08, w * 0.55, h * 0.75);
    g.setAlpha(opts.alpha ?? 0.1);
    g.x = -w - rand() * opts.w;
    g.y = opts.y + (rand() - 0.5) * 34;
    const dur = (90 + rand() * 70) * 1000;
    scene.tweens.add({
      targets: g,
      x: opts.w + w,
      duration: dur,
      delay: -rand() * dur,
      repeat: -1,
      onRepeat: () => {
        g.y = opts.y + (rand() - 0.5) * 34;
      },
    });
  }
}

/** 四边暗角（渐变条带叠加） */
export function paintVignette(
  scene: Phaser.Scene,
  w: number,
  h: number,
  opts: { strength?: number; band?: number; depth?: number } = {},
): void {
  const strength = opts.strength ?? 0.55;
  const band = opts.band ?? 110;
  const steps = 12;
  const g = scene.add.graphics().setDepth(opts.depth ?? 40);
  for (let i = 0; i < steps; i++) {
    const t = 1 - i / steps;
    const a = strength * t * t;
    const bh = band / steps;
    g.fillStyle(0x04060c, a);
    g.fillRect(0, i * bh, w, bh + 1); // top
    g.fillRect(0, h - (i + 1) * bh, w, bh + 1); // bottom
  }
  for (let i = 0; i < steps; i++) {
    const t = 1 - i / steps;
    const a = strength * 0.8 * t * t;
    const bw = (band * 0.7) / steps;
    g.fillStyle(0x04060c, a);
    g.fillRect(i * bw, 0, bw + 1, h); // left
    g.fillRect(w - (i + 1) * bw, 0, bw + 1, h); // right
  }
}

/** 萤火/妖气粒子（缓慢上升的发光小点） */
export function ambientParticles(
  scene: Phaser.Scene,
  opts: {
    w: number;
    h: number;
    count: number;
    color: number;
    yMin?: number;
    yMax?: number;
    depth?: number;
    alpha?: number;
    seed?: number;
  },
): void {
  const rand = rng(opts.seed ?? 51);
  for (let i = 0; i < opts.count; i++) {
    const p = scene.add
      .rectangle(rand() * opts.w, opts.yMin ?? opts.h * 0.4 + rand() * (opts.h * 0.5), 3, 3, opts.color, 0)
      .setDepth(opts.depth ?? 5);
    const targetA = (opts.alpha ?? 0.5) * (0.5 + rand() * 0.5);
    const rise = 40 + rand() * 90;
    scene.tweens.add({
      targets: p,
      y: p.y - rise,
      alpha: targetA,
      duration: 2200 + rand() * 2600,
      delay: rand() * 3000,
      repeat: -1,
      repeatDelay: rand() * 1200,
      onRepeat: () => {
        p.x = rand() * opts.w;
        p.y = (opts.yMin ?? opts.h * 0.4) + rand() * (opts.h * 0.55);
      },
      onYoyo: true,
      ease: "Sine.easeInOut",
    });
  }
}
