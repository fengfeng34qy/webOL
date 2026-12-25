import Phaser from "phaser";
import { KEY } from "./textures";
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
