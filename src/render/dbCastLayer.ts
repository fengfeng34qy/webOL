/**
 * 玄剑娥 DragonBones 角色（待机 `idle` + 施法 `magic`）的 Pixi 透明叠加层。
 *
 * 设计取舍：
 * - 项目主体是 Phaser，整套迁到 Pixi 不划算；因此只在 Phaser canvas 上叠一张透明 Pixi canvas。
 * - 资源含 6.0 数据，当前 Pixi 运行库只认 5.6；结构一致，仅在内存中降版本号后解析。
 * - `Background*` 插槽会在骨架原点重复画一个静态角色，必须隐藏。
 * - 骨架带 `defaultActions: magic`，构建后会自动播放，因此构建完成立即 stop。
 * - 玄剑娥战斗期间常驻显示骨骼角色：待机循环播放，施法临时切 `magic`，播完回 `idle`。
 * - 坐标锚点用 `getLocalBounds()` 实测，不写死偏移，换资源/换尺寸也能对齐脚下。
 * - 战斗数值、其它角色完全不碰；资源异常时回退到原 Phaser 立绘。
 */

import Phaser from "phaser";
import { Application, Assets, type Texture } from "pixi.js";
import { PixiFactory, type DbArmatureDisplay } from "dragonbones-pixijs";
import skeUrl from "../action/hero/xuanjiane/xuanjiane_ske.json?url";
import texJsonUrl from "../action/hero/xuanjiane/xuanjiane_tex.json?url";
import texPngUrl from "../action/hero/xuanjiane/xuanjiane_tex.png?url";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, overlayCameraTranslate, QUALITY_CHANGE_EVENT, syncCanvasLayer } from "./quality";
import type { HitRect } from "./standee";

const DB_NAME = "xuanjiane";
const ARMATURE_NAME = "armature1";
const IDLE_ANIM = "idle";
const MAGIC_ANIM = "magic";
/** magic 为 30 帧 @30fps，单次约 1 秒；idle 数据自带 playTimes=0，循环播放 */
const MAGIC_MS = 1000;
/** 资源异常时兜底比例（正常走 getLocalBounds 实测） */
const FALLBACK_SCALE = 0.055;
/** 资源自带的背景插槽：会在骨架原点多画一个静态角色 */
const BACKGROUND_SLOTS = [
  "Background",
  "Background-(1)",
  "Background-(2)",
  "Background-(3)",
  "Background-(4)",
];

/** 骨骼角色锚点：由 ActorRig 每帧从 Phaser 显示对象换算 */
export interface DbCastAnchorOpts {
  /** 目标脚下世界坐标（Phaser 逻辑坐标） */
  x: number;
  feetY: number;
  /** 立绘显示高度，用于等比缩放骨骼动画 */
  height: number;
  flipX: boolean;
  /** 战斗速度倍率，动画按同等倍率播放 */
  speed: number;
  /** 入场淡入等场景透明度 */
  alpha?: number;
}

export interface DbCastPlayOpts extends DbCastAnchorOpts {
  /** magic 播完回调（常驻待机模式下一般不需要） */
  onDone?: () => void;
}

export class DbCastLayer {
  private readonly container: HTMLElement;
  private readonly phaserCanvas: HTMLCanvasElement;
  private app: Application | null = null;
  private display: DbArmatureDisplay | null = null;
  private ready = false;
  private failed = false;
  private initTask: Promise<void> | null = null;
  private finishTimer = 0;
  private onDone: (() => void) | null = null;
  /** 当前骨骼动画模式：无 / 常驻待机 / 单次施法 */
  private mode: "none" | "idle" | "magic" = "none";
  /** 是否请求了常驻待机（资源未就绪时先登记，加载完自动启动） */
  private idleRequested = false;
  /** 最近一次锚点，供每帧同步与资源就绪后启动待机使用 */
  private anchor: DbCastAnchorOpts | null = null;
  /** 缓存骨架本地包围盒，避免每次施法重算 */
  private bounds: { x: number; y: number; width: number; height: number } | null = null;
  private readonly handleResize = (): void => this.syncPosition();

  constructor(container: HTMLElement, phaserCanvas: HTMLCanvasElement) {
    this.container = container;
    this.phaserCanvas = phaserCanvas;
  }

  /** 懒加载：首次进入战斗时才创建 Pixi 画布与解析资源 */
  init(): Promise<void> {
    if (this.initTask) return this.initTask;
    this.initTask = this.setup().catch((err: unknown) => {
      console.warn("[仙途] DragonBones 角色层初始化失败，回退原立绘动作：", err);
      this.ready = false;
      this.failed = true;
    });
    return this.initTask;
  }

  private async setup(): Promise<void> {
    const app = new Application();
    await app.init({
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
      preference: "webgl",
    });
    // 画布常驻但透明（不要 display:none，否则 clientWidth=0 会让相机同步失效）
    app.canvas.style.cssText = "position:absolute;pointer-events:none;z-index:3;";
    this.container.appendChild(app.canvas);
    this.app = app;
    this.syncPosition();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener(QUALITY_CHANGE_EVENT, this.handleResize);

    const [ske, atlasJson, atlasTexture] = await Promise.all([
      fetch(skeUrl).then((r) => {
        if (!r.ok) throw new Error(`ske HTTP ${r.status}`);
        return r.json() as Promise<Record<string, unknown>>;
      }),
      fetch(texJsonUrl).then((r) => {
        if (!r.ok) throw new Error(`tex json HTTP ${r.status}`);
        return r.json() as Promise<Record<string, unknown>>;
      }),
      Assets.load<Texture>(texPngUrl),
    ]);

    // 当前 Pixi 运行库最高只认 5.6；6.0 数据结构一致，仅在内存中降级版本号。
    ske.version = "5.6";
    const factory = PixiFactory.factory;
    factory.parseDragonBonesData(ske, DB_NAME);
    factory.parseTextureAtlasData(atlasJson, atlasTexture, DB_NAME);

    const display = factory.buildArmatureDisplay(ARMATURE_NAME, DB_NAME);
    if (!display) throw new Error("buildArmatureDisplay 返回 null");
    // 隐藏资源自带的静态背景角色，否则施法时会看到两个人
    for (const name of BACKGROUND_SLOTS) {
      const slot = display.armature.getSlot(name);
      if (slot) slot.displayIndex = -1;
    }
    // defaultActions 会自动播放 magic，立刻停掉；由 showIdle/play 控制播放
    display.animation.stop();
    // 在绑定姿态下量一次包围盒，之后按此锚点对齐脚下，避免写死偏移
    this.bounds = this.measureBounds(display);
    display.visible = false;
    app.stage.addChild(display as unknown as import("pixi.js").Container);
    this.display = display;
    this.failed = false;
    this.ready = true;
    // 资源可能在角色创建后才加载完，此时补上已请求的待机动画
    if (this.idleRequested) this.activateIdle();
  }

  /** 画布与 Phaser canvas 对齐（FIT 模式 / 窗口缩放 / 密度变化） */
  private syncPosition(): void {
    if (!this.app) return;
    syncCanvasLayer(this.app.canvas, this.phaserCanvas);
  }

  /**
   * 跟随 Phaser 相机（战斗场景有 setZoom(density) 与拖动位移）。
   * 与 threeFx / damageFloats 使用同一套换算，保证骨骼动画与立绘落在同一世界坐标。
   */
  syncCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    if (!this.app || !this.app.canvas) return;
    this.app.canvas.style.transform = overlayCameraTranslate(camera, this.app.canvas);
  }

  /**
   * 请求常驻待机。资源未就绪时先登记锚点，加载完成后自动启动；
   * 返回 false 表示资源已确定不可用，调用方应继续用原立绘。
   */
  showIdle(opts: DbCastAnchorOpts): boolean {
    if (this.failed) return false;
    this.idleRequested = true;
    this.anchor = opts;
    if (this.ready) this.activateIdle();
    return true;
  }

  /** 每帧更新骨骼角色锚点，保证入场/移动/缩放后仍与 Phaser 站位一致 */
  updateAnchor(opts: DbCastAnchorOpts): void {
    this.anchor = opts;
    if (this.mode !== "none") this.applyAnchor(opts);
  }

  /** 播放一次施法动画；资源未就绪时返回 false，由调用方回退原动作 */
  play(opts: DbCastPlayOpts): boolean {
    if (!this.ready || !this.app || !this.display) return false;
    const display = this.display;
    // 打断上一次 magic 时不隐藏角色；若已请求待机，稍后自动切回 idle
    this.clearTimer();
    const prevDone = this.onDone;
    this.onDone = null;
    prevDone?.();

    this.anchor = opts;
    this.applyAnchor(opts);
    const speed = Math.max(0.25, opts.speed || 1);
    this.mode = "magic";
    display.visible = true;
    display.animation.timeScale = speed;
    display.animation.play(MAGIC_ANIM, 1);
    this.onDone = opts.onDone ?? null;
    this.finishTimer = window.setTimeout(() => this.finishMagic(), MAGIC_MS / speed + 80);
    return true;
  }

  /** 切回循环待机（magic 播完 / 资源加载完成后调用） */
  private activateIdle(): void {
    if (!this.ready || !this.display) return;
    this.clearTimer();
    const display = this.display;
    this.mode = "idle";
    display.visible = true;
    this.applyAnchor(this.anchor);
    display.animation.timeScale = Math.max(0.25, this.anchor?.speed || 1);
    // playTimes=0 表示无限循环；idle 资源自身也声明了 playTimes=0
    display.animation.play(IDLE_ANIM, 0);
  }

  /** magic 播完：回 idle（若仍请求常驻），否则隐藏骨骼层并回调恢复立绘 */
  private finishMagic(): void {
    this.clearTimer();
    const cb = this.onDone;
    this.onDone = null;
    this.mode = "none";
    if (this.idleRequested && this.display) this.activateIdle();
    else if (this.display) this.display.visible = false;
    cb?.();
  }

  /** 把锚点换算到 Pixi 显示对象：包围盒底部对齐脚下，水平中心对齐 unit 中心 */
  private applyAnchor(opts: DbCastAnchorOpts | null): void {
    const display = this.display;
    if (!display || !opts) return;
    const bounds = this.bounds ?? this.measureBounds(display);
    const scale = bounds && bounds.height > 0
      ? Math.max(0.01, opts.height / bounds.height)
      : FALLBACK_SCALE;
    const centerX = bounds ? bounds.x + bounds.width / 2 : 0;
    const bottomY = bounds ? bounds.y + bounds.height : 0;
    const sx = opts.flipX ? -scale : scale;
    display.scale.set(sx, scale);
    display.x = opts.x - sx * centerX;
    display.y = opts.feetY - scale * bottomY;
    display.alpha = opts.alpha ?? 1;
  }

  /**
   * 骨骼角色当前可见区域（世界坐标），供战斗点击按形象命中。
   * 与 applyAnchor 同一套锚点：水平中心对齐 opts.x，包围盒底部对齐 opts.feetY。
   */
  hitRect(padX = 4, padY = 4): HitRect | null {
    if (!this.display || !this.anchor || !this.bounds) return null;
    const { x, feetY, height } = this.anchor;
    const scale = height / this.bounds.height;
    return {
      centerX: x,
      centerY: feetY - height / 2,
      halfWidth: this.bounds.width * scale / 2 + padX,
      halfHeight: height / 2 + padY,
    };
  }

  /** 读取骨架本地包围盒（隐藏背景插槽后，只剩真正的角色） */
  private measureBounds(display: DbArmatureDisplay): { x: number; y: number; width: number; height: number } | null {
    try {
      const b = (display as unknown as { getLocalBounds(): { x: number; y: number; width: number; height: number } }).getLocalBounds();
      if (b && b.height > 0 && b.width > 0) {
        this.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
      return this.bounds;
    } catch {
      return null;
    }
  }

  private clearTimer(): void {
    if (this.finishTimer) {
      window.clearTimeout(this.finishTimer);
      this.finishTimer = 0;
    }
  }

  /** 场景退出：停止骨骼动画并隐藏画布内容，资源与单例保留复用 */
  finish(): void {
    this.clearTimer();
    this.idleRequested = false;
    this.anchor = null;
    this.mode = "none";
    if (this.display) {
      this.display.animation.stop();
      this.display.visible = false;
    }
    const cb = this.onDone;
    this.onDone = null;
    cb?.();
  }

  destroy(): void {
    this.finish();
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    if (this.display) {
      this.display.animation.stop();
      this.display.destroy();
      this.display = null;
    }
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    this.ready = false;
    this.failed = false;
    this.initTask = null;
    this.bounds = null;
  }
}

/** 单实例：跨战斗场景复用同一张 Pixi 画布和同一份骨骼资源 */
let shared: DbCastLayer | null = null;

export function getDbCastLayer(): DbCastLayer {
  if (!shared) {
    const canvas = document.querySelector<HTMLCanvasElement>("#game-container canvas");
    const parent = canvas?.parentElement ?? document.body;
    shared = new DbCastLayer(parent, canvas ?? document.createElement("canvas"));
  }
  return shared;
}
