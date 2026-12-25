import Phaser from "phaser";
import { KEY } from "./textures";
import { rng } from "../painterly";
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

export interface Band {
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
