import Phaser from "phaser";
import { canvasTexture } from "./quality";

/** 世界地图（青云山门图）专用美术：夜墨卷轴、墨色地景、玉印节点、UI 元件 */

/** 世界地图区域：铺满整个画布 */
export const MAP = { x: 0, y: 0, w: 960, h: 540 } as const;

const KEY = {
  paper: "m_paper",
  crane: "m_crane",
} as const;

function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ensureMapTextures(scene: Phaser.Scene): void {
  // 夜墨纸面：冷青底 + 纤维 + 墨晕 + 四边焦墨
  canvasTexture(scene, KEY.paper, MAP.w, MAP.h, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, w * 0.2, h);
    base.addColorStop(0, "#0e1d2b");
    base.addColorStop(0.55, "#0b1825");
    base.addColorStop(1, "#08121d");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // 右上月光透纸
    const glow = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, w * 0.5);
    glow.addColorStop(0, "rgba(214,199,160,0.1)");
    glow.addColorStop(1, "rgba(214,199,160,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const rand = rnd(613);
    // 纸纤维
    for (let i = 0; i < 420; i++) {
      const y = rand() * h;
      const x = rand() * w;
      const len = 10 + rand() * 90;
      ctx.strokeStyle = `rgba(226,236,244,${0.006 + rand() * 0.016})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rand() - 0.5) * 2);
      ctx.stroke();
    }
    // 墨晕
    ctx.filter = "blur(26px)";
    for (let i = 0; i < 7; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 60 + rand() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(4,10,18,0.35)");
      g.addColorStop(1, "rgba(4,10,18,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.filter = "none";

    // 四边焦墨
    const edge = 34;
    const sides: Array<[number, number, number, number, number, number]> = [
      [0, 0, w, edge, 0, 0],
      [0, h - edge, w, edge, 0, h],
    ];
    for (const [x, y, ww, hh, , gy0] of sides) {
      const g = ctx.createLinearGradient(0, gy0, 0, gy0 === 0 ? edge : h - edge);
      g.addColorStop(0, "rgba(2,6,12,0.72)");
      g.addColorStop(1, "rgba(2,6,12,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, ww, hh);
    }
    for (const [gx0] of [
      [0],
      [w],
    ] as Array<[number]>) {
      const g = ctx.createLinearGradient(gx0, 0, gx0 === 0 ? edge : w - edge, 0);
      g.addColorStop(0, "rgba(2,6,12,0.68)");
      g.addColorStop(1, "rgba(2,6,12,0)");
      ctx.fillStyle = g;
      ctx.fillRect(gx0 === 0 ? 0 : w - edge, 0, edge, h);
    }
  });

  // 木轴：横向渐变 + 纵向木纹


  // 白鹤剪影
  canvasTexture(scene, KEY.crane, 52, 30, (ctx) => {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineCap = "round";
    // 身体
    ctx.beginPath();
    ctx.ellipse(24, 16, 9, 4.4, -0.08, 0, Math.PI * 2);
    ctx.fill();
    // 颈与喙
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(31, 14);
    ctx.quadraticCurveTo(38, 9, 43, 5);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(43, 5);
    ctx.lineTo(48, 5.6);
    ctx.stroke();
    // 双翼
    ctx.beginPath();
    ctx.moveTo(24, 12);
    ctx.quadraticCurveTo(13, -2, 2, 8);
    ctx.quadraticCurveTo(14, 8, 24, 14);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, 14);
    ctx.quadraticCurveTo(15, 25, 4, 24);
    ctx.quadraticCurveTo(15, 18, 24, 14);
    ctx.fill();
    // 尾
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 17);
    ctx.lineTo(7, 22);
    ctx.stroke();
  });
}

/* ---------------- 卷轴 ---------------- */

export interface ScrollParts {
  paper: Phaser.GameObjects.Image;
}

export function paintScroll(scene: Phaser.Scene, paperKey: string = KEY.paper): ScrollParts {
  const cx = MAP.x + MAP.w / 2;
  const cy = MAP.y + MAP.h / 2;

  // 投影
  const shadow = scene.add.graphics().setDepth(1);
  for (let i = 6; i >= 1; i--) {
    shadow.fillStyle(0x01030a, 0.05);
    shadow.fillRoundedRect(MAP.x - i * 4, MAP.y - i * 3 + 6, MAP.w + i * 8, MAP.h + i * 6, 8);
  }

  const paper = scene.add
    .image(cx, cy, paperKey)
    .setDisplaySize(MAP.w, MAP.h)
    .setDepth(2);

  return { paper };

}

export interface NodeView {
  container: Phaser.GameObjects.Container;
  halo: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  hint: Phaser.GameObjects.Text;
  zone: Phaser.GameObjects.Zone;
}

export interface InkButton {
  container: Phaser.GameObjects.Container;
  setLabel: (s: string) => void;
}

export function makeInkButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: { size?: number; width?: number; align?: "left" | "right" } = {},
): InkButton {
  const size = opts.size ?? 15;
  const width = opts.width ?? 74;
  const align = opts.align ?? "left";
  const c = scene.add.container(x, y).setDepth(31);

  const text = scene.add
    .text(align === "left" ? 0 : -width, 0, label, {
      fontFamily: '"Songti SC","STSong","Noto Serif SC",serif',
      fontSize: `${size}px`,
      color: "#a8bbd0",
    })
    .setOrigin(0, 0.5);
  const line = scene.add
    .rectangle(align === "left" ? 0 : -width, size * 0.9, width, 1, 0xe8d9a0, 0.6)
    .setOrigin(0, 0.5)
    .setScale(0, 1);
  const zone = scene.add
    .zone(align === "left" ? width / 2 : -width / 2, 0, width + 24, size + 20)
    .setInteractive({ useHandCursor: true });
  c.add([text, line, zone]);

  zone.on("pointerover", () => {
    text.setColor("#f3e6bf");
    scene.tweens.add({ targets: line, scaleX: 1, duration: 200, ease: "Cubic.easeOut" });
  });
  zone.on("pointerout", () => {
    text.setColor("#a8bbd0");
    scene.tweens.add({ targets: line, scaleX: 0, duration: 160, ease: "Cubic.easeIn" });
  });
  zone.on("pointerdown", onClick);

  return { container: c, setLabel: (s: string) => text.setText(s) };
}

export function makeSealTag(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  depth = 31,
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y).setDepth(depth).setRotation(-0.06);
  const g = scene.add.graphics();
  g.fillStyle(0xa8382c, 0.92);
  g.fillRoundedRect(-16, -16, 32, 32, 2);
  g.lineStyle(1.2, 0xf0dcc0, 0.5);
  g.strokeRoundedRect(-12, -12, 24, 24, 1.5);
  const chars = [...text];
  const t1 = scene.add
    .text(0, -6, chars[0] ?? "", { fontFamily: '"Songti SC",serif', fontSize: "11px", color: "#f6e9d2" })
    .setOrigin(0.5);
  const t2 = scene.add
    .text(0, 7, chars[1] ?? "", { fontFamily: '"Songti SC",serif', fontSize: "11px", color: "#f6e9d2" })
    .setOrigin(0.5);
  c.add([g, t1, t2]);
  return c;
}
