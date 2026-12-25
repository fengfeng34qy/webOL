/* ============================================================
 * showToast —— 全局公共提示弹窗（深色圆角条 + 金色描边 + 淡入淡出）
 *
 * 任何场景需要弹出一条短暂提示，都调用此函数，不要各自重复实现。
 * 样式统一：屏幕上方居中、深底金边、宋体文字，弹入→停留→淡出，无按钮、无需点击。
 *
 * 用法：
 *   showToast(scene, "战斗胜利 · 银两 +120 · 经验 +80");
 *   showToast(scene, "逃跑失败", { color: "#e0b0a0", duration: 900 });
 *   showToast(scene, "银两不足", { width: 124, height: 28, fontSize: 13, color: "#e06a5a" });
 *
 * 参数 opts（全部可选）：
 *   y         —— 弹窗中心 y 坐标（默认 118，屏幕上方）
 *   width     —— 背景条宽度（默认按文字长度自适应，最小 200）
 *   height    —— 背景条高度（默认 38）
 *   fontSize  —— 字号（默认 14）
 *   color     —— 文字颜色（默认金色 #f0dc9a）
 *   edgeColor —— 描边颜色（默认金 0xd8c084）
 *   duration  —— 停留毫秒（默认 2600，之后淡出）
 *   depth     —— 显示层级（默认 90）
 *   speed     —— 游戏倍速，>1 时动画与停留按倍速加快（默认 1）
 *   onDone    —— 淡出完成回调（可选，用于串联后续流程）
 * ============================================================ */

import Phaser from "phaser";
import { SERIF } from "../ui/theme";

export interface ToastOptions {
  y?: number;
  width?: number;
  height?: number;
  fontSize?: number;
  color?: string;
  edgeColor?: number;
  duration?: number;
  depth?: number;
  speed?: number;
  onDone?: () => void;
}

export function showToast(
  scene: Phaser.Scene,
  text: string,
  opts: ToastOptions = {},
): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      opts.onDone?.();
      resolve();
    };
    showToastImpl(scene, text, opts, done);
  });
}

/** 内部实现：真正创建并播放 toast 动画 */
function showToastImpl(
  scene: Phaser.Scene,
  text: string,
  opts: ToastOptions,
  onComplete: () => void,
): void {
  const {
    y = 118,
    fontSize = 14,
    color = "#f0dc9a",
    edgeColor = 0xd8c084,
    duration = 2600,
    depth = 90,
    speed = 1,
  } = opts;
  const d = (ms: number): number => ms / speed;
  const h = opts.height ?? 38;
  const w = opts.width ?? Math.max(200, text.length * fontSize * 0.75 + 48);

  const c = scene.add.container(480, y).setDepth(depth).setAlpha(0).setScale(0.9);
  const g = scene.add.graphics();
  g.fillStyle(0x0a111b, 0.9);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 5);
  g.lineStyle(1, edgeColor, 0.7);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
  c.add(g);
  const t = scene.add
    .text(0, 0, text, { fontFamily: SERIF, fontSize: `${fontSize}px`, color })
    .setOrigin(0.5);
  c.add(t);

  // 弹入
  scene.tweens.add({
    targets: c,
    alpha: 1,
    scale: 1,
    y: y + 6,
    duration: d(320),
    ease: "Back.easeOut",
  });
  // 停留后淡出
  scene.time.delayedCall(d(duration), () => {
    scene.tweens.add({
      targets: c,
      alpha: 0,
      y: y - 10,
      duration: d(420),
      ease: "Sine.easeIn",
      onComplete: () => {
        c.destroy();
        onComplete();
      },
    });
  });
}
