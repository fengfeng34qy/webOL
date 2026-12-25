/**
 * 浮层面板公共骨架：
 *  - 按逻辑坐标 (px,py,w,h) 创建等比缩放容器（视觉中心不动）
 *  - 接入 raisePanel 置顶 / 点击置顶 / 场景 SHUTDOWN 自动销毁 / destroy 幂等
 *  - 统一右上关闭按钮（圆底 X / 无底 ✕）、整面板拖拽、会话刷新订阅
 */
import Phaser from "phaser";
import { bindPanelRaiseOnPointerDown, raisePanel } from "../scenes/panelOrder";
import { bindSessionRefresh } from "../scenes/panelLifecycle";
import { SERIF, TEXT_GOLD, UI_FONT } from "./theme";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { clamp } from "../shared/math";

export interface PanelKitOptions {
  scene: Phaser.Scene;
  /** 逻辑坐标（未缩放）下的面板左上角与宽高 */
  px: number;
  py: number;
  w: number;
  h: number;
  scale?: number;
  depth?: number;
  /** 置顶后回调（调用方用来同步子面板 / 提示层深度） */
  onRaise?: (depth: number) => void;
  onDestroy?: () => void;
}

export interface CloseButtonOpts {
  hitSize?: number;
  fontSize?: string;
}

export interface PanelKit {
  scene: Phaser.Scene;
  root: Phaser.GameObjects.Container;
  getDepth(): number;
  isDestroyed(): boolean;
  raise(): number;
  /** 注册销毁清理（逆序执行） */
  onCleanup(fn: () => void): void;
  /** 会话变化自动刷新，销毁时自动退订 */
  refreshOnSession(fn: () => void): void;
  /** 右上角关闭按钮并注册关闭热区；返回热区 */
  addCloseButton(x: number, y: number, style?: "circle" | "glyph", opts?: CloseButtonOpts): Phaser.GameObjects.Zone;
  /** 把关闭按钮重新提到面板最顶层（内容层重建后调用） */
  bringCloseToTop(): void;
  /** 整面板可拖拽（限制在画布内） */
  enableDrag(opts?: { onDragStart?: () => void }): Phaser.GameObjects.Zone;
  destroy(): void;
}

export function createPanel(opts: PanelKitOptions): PanelKit {
  const { scene, px, py, w, h } = opts;
  const scale = opts.scale ?? 0.82;
  const root = scene.add
    .container((px + w / 2) * (1 - scale), (py + h / 2) * (1 - scale))
    .setScale(scale)
    .setDepth(opts.depth ?? 300);
  let depth = raisePanel(root);
  let destroyed = false;
  const cleanups: Array<() => void> = [];
  const closeObjs: Phaser.GameObjects.GameObject[] = [];

  const stopRaise = bindPanelRaiseOnPointerDown(scene, root, () => {
    depth = raisePanel(root);
    opts.onRaise?.(depth);
  });
  cleanups.push(stopRaise);

  const kit: PanelKit = {
    scene,
    root,
    getDepth: () => depth,
    isDestroyed: () => destroyed,
    raise: () => {
      depth = raisePanel(root);
      opts.onRaise?.(depth);
      return depth;
    },
    onCleanup: (fn) => {
      cleanups.push(fn);
    },
    refreshOnSession: (fn) => {
      cleanups.push(bindSessionRefresh(() => {
        if (!destroyed) fn();
      }, () => destroyed));
    },
    addCloseButton: (x, y, style = "circle", o = {}) => {
      if (style === "circle") {
        const g = scene.add.graphics();
        g.fillStyle(0x101010, 1);
        g.fillCircle(x, y, 10);
        g.lineStyle(2, 0xc8b98a, 1);
        g.strokeCircle(x, y, 10);
        const t = scene.add.text(x, y, "X", {
          fontFamily: UI_FONT, fontSize: o.fontSize ?? "12px", color: "#f2e8d6", fontStyle: "bold",
        }).setOrigin(0.5);
        root.add([g, t]);
        closeObjs.push(g, t);
      } else {
        const t = scene.add.text(x, y, "✕", {
          fontFamily: SERIF, fontSize: o.fontSize ?? "16px", color: TEXT_GOLD,
        }).setOrigin(0.5);
        root.add(t);
        closeObjs.push(t);
      }
      const zone = scene.add.zone(x, y, o.hitSize ?? 26, o.hitSize ?? 26)
        .setInteractive({ useHandCursor: true });
      zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        kit.destroy();
      });
      root.add(zone);
      closeObjs.push(zone);
      return zone;
    },
    bringCloseToTop: () => {
      for (const obj of closeObjs) root.bringToTop(obj);
    },
    enableDrag: (o = {}) => {
      const dragZone = scene.add.zone(px + w / 2, py + h / 2, w, h)
        .setInteractive({ useHandCursor: true });
      root.add(dragZone);
      scene.input.setDraggable(dragZone);
      dragZone.on("pointerdown", (p: Phaser.Input.Pointer) => p.event.stopPropagation());
      if (o.onDragStart) dragZone.on("dragstart", o.onDragStart);
      dragZone.on("drag", (_p: Phaser.Input.Pointer, dragX: number, dragY: number) => {
        root.x = clamp(dragX - dragZone.x * scale, -px * scale, LOGICAL_WIDTH - (px + w) * scale);
        root.y = clamp(dragY - dragZone.y * scale, -py * scale, LOGICAL_HEIGHT - (py + h) * scale);
      });
      return dragZone;
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      for (const fn of cleanups.splice(0).reverse()) fn();
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, kit.destroy);
      root.destroy(true);
      opts.onDestroy?.();
    },
  };

  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, kit.destroy);
  return kit;
}

/** 浮层面板对外句柄（销毁 + 置顶深度） */
export interface PanelHandle {
  destroy(): void;
  setDepth(depth: number): void;
}
