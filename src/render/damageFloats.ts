import Phaser from "phaser";
/* ============================================================
 * DamageFloats —— 统一的掉血飘字层（DOM 顶层）
 *
 * 所有单位、所有技能共用这一套飘字。DOM 浮层 z-index 6，浮在 Three
 * 特效层（冰封/粒子）之上，避免被 WebGL canvas 遮挡。
 *
 * 时间由外部驱动（BattleScene.update 传 delta * speed），因此：
 *   - 倍速 1×/2×/4× 自动对齐
 *   - Phaser scene.pause() 时 update 停止 → 飘字自动暂停
 * ============================================================ */

import { overlayCameraTranslate, QUALITY_CHANGE_EVENT, syncCanvasLayer } from "./quality";

interface Float {
  el: HTMLDivElement;
  life: number;
  duration: number;
  x: number;
  y: number;
  stack: number;
  fontSize: number;
  color: string;
}

const FLOAT_DURATION = 1100;
const HOLD_RATIO = 0.28;
const RISE_DISTANCE = 36;
const NORMAL_FONT_SIZE = 18;
const CRIT_FONT_SIZE = 22;
const STACK_LINE_HEIGHT = 20;

export class DamageFloats {
  private layer: HTMLDivElement;
  private items: Float[] = [];
  private readonly W: number;
  private readonly H: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly handleResize = (): void => this.syncPosition();

  constructor(container: HTMLElement, gameWidth: number, gameHeight: number) {
    this.W = gameWidth;
    this.H = gameHeight;
    this.canvas = container.querySelector("canvas")!;
    this.layer = document.createElement("div");
    this.layer.style.cssText =
      "position:absolute;pointer-events:none;z-index:6;overflow:hidden;";
    container.appendChild(this.layer);
    this.syncPosition();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
  }

  private syncPosition(): void {
    syncCanvasLayer(this.layer, this.canvas);
    for (const item of this.items) this.applyStyle(item);
  }

  syncCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    this.layer.style.transform = overlayCameraTranslate(camera, this.layer);
  }

  /** 生成一个飘字。坐标用 Phaser 逻辑坐标（0..W, 0..H） */
  spawn(x: number, y: number, amount: number, crit: boolean): void {
    this.spawnText(x, y, crit ? `致命-${amount}` : `-${amount}`, crit ? CRIT_FONT_SIZE : NORMAL_FONT_SIZE, "#ff0000");
  }

  spawnHeal(x: number, y: number, amount: number): void {
    this.spawnText(x, y, `+${amount}`, NORMAL_FONT_SIZE, "#74e08a");
  }

  private spawnText(x: number, y: number, text: string, fontSize: number, color: string): void {
    const el = document.createElement("div");
    el.textContent = text;
    const usedStacks = new Set(
      this.items
        .filter((item) => Math.abs(item.x - x) < 36 && Math.abs(item.y - y) < 54)
        .map((item) => item.stack),
    );
    let stack = 0;
    while (usedStacks.has(stack)) stack++;
    const item: Float = {
      el,
      life: 0,
      duration: FLOAT_DURATION,
      x,
      y,
      stack,
      fontSize,
      color,
    };
    this.applyStyle(item);
    this.layer.appendChild(el);
    this.items.push(item);
  }

  private applyStyle(item: Float): void {
    const unit = this.layer.clientWidth / this.W;
    const outline = Math.max(1, unit);
    item.el.style.cssText = [
      "position:absolute",
      `left:${(item.x / this.W) * 100}%`,
      `top:${(item.y / this.H) * 100}%`,
      "transform:translate(-50%,-50%)",
      `font:700 ${item.fontSize * unit}px Arial,"Microsoft YaHei","PingFang SC",sans-serif`,
      `color:${item.color}`,
      "line-height:1",
      "white-space:nowrap",
      "text-shadow:" +
        `${outline}px ${outline}px 0 #000,` +
        `${-outline}px ${outline}px 0 #000,` +
        `${outline}px ${-outline}px 0 #000,` +
        `${-outline}px ${-outline}px 0 #000`,
      "will-change:transform",
    ].join(";");
    this.applyTransform(item, unit);
  }

  private applyTransform(item: Float, unit: number): void {
    const p = Math.min(item.life / item.duration, 1);
    const moveP = Math.max(0, (p - HOLD_RATIO) / (1 - HOLD_RATIO));
    const stackOffset = -item.stack * STACK_LINE_HEIGHT * unit;
    const rise = -RISE_DISTANCE * unit * moveP * moveP;
    item.el.style.transform = `translate(-50%,-50%) translateY(${stackOffset + rise}px)`;
  }

  /** 由 BattleScene.update 调用，dt 已按游戏速度缩放；暂停时 update 不跑 → 飘字停住 */
  update(dt: number): void {
    const unit = this.layer.clientWidth / this.W;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i];
      f.life += dt;
      this.applyTransform(f, unit);
      if (f.life >= f.duration) {
        f.el.remove();
        this.items.splice(i, 1);
      }
    }
  }

  /** 场景重启/退出时清空 */
  clear(): void {
    for (const f of this.items) f.el.remove();
    this.items.length = 0;
  }
  destroy(): void {
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    this.clear();
    this.layer.remove();
  }
}
