import Phaser from "phaser";
/* ============================================================
 * SpellSeqFxLayer —— 法术序列帧特效叠层（大话2 原版特效）
 *
 * 特效定义来自 src/data/spellFx.json（由 dhxy2_spell_showcase.html
 * 的 FX 数组导出），按 game skillId 索引。每个法术是一条逐帧序列，
 * 帧数据 [x,y,w,h,rot,dx,dy] 对应贴图集中的一个矩形，rot=1 时需
 * 先把矩形顺时针旋转 90° 还原，再落到 (dx,dy)。
 *
 * 与 threeFx / dbCastLayer 一样：透明 canvas 叠在 Phaser canvas 上，
 * 由 BattleScene 每帧驱动 update(dt)/render()，相机与缩放同步。
 * 时间由外部传 scaled delta，倍速自动对齐；scene.pause 时自动停。
 *
 * 播放模式由 def.fullscreen / def.stack 决定：
 * - fullscreen=true（新版 54 帧）：一份特效等比居中播放，保持原版画面比例；
 * - stack=false：一份特效按目标包围盒自适应缩放，覆盖目标群；
 * - stack=true（老版 17 帧，缺省）：每个目标各播一份，允许叠加。
 * ============================================================ */
import spellFxData from "../data/spellFx.json";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, overlayCameraTranslate, QUALITY_CHANGE_EVENT, syncCanvasLayer } from "./quality";

const W = LOGICAL_WIDTH;
const H = LOGICAL_HEIGHT;
/** 叠加模式（老版特效）单目标缩放；整体覆盖模式按目标包围盒自适应 */
const FX_SCALE = 0.55;
/** 整体覆盖模式：在目标包围盒外留白，避免边缘目标落在特效之外 */
const COVER_MARGIN = 60;
/** 整体覆盖模式缩放上限，避免单个特效被过度放大 */
const MAX_COVER_SCALE = 0.8;

/** 单帧：[图集x, 图集y, 宽, 高, 旋转标记, 目标x, 目标y] */
type Frame = [number, number, number, number, number, number, number];

interface SpellFxDef {
  name: string;
  sourceId: string;
  tex: string;
  w: number;
  h: number;
  tw: number;
  th: number;
  frameMs: number;
  frames: Frame[];
  /** true=一份特效铺满整个战斗画面 */
  fullscreen?: boolean;
  /** true=每目标一份可叠加（老版）；false=整体一份覆盖目标群 */
  stack?: boolean;
}

/** 特效库：忽略 _note 元信息字段 */
const LIB = spellFxData as unknown as Record<string, SpellFxDef | string>;

function getDef(skillId: string): SpellFxDef | null {
  const def = LIB[skillId];
  return def && typeof def !== "string" && Array.isArray(def.frames) ? def : null;
}

/** 命中帧结算时刻（当前按 54 帧新版测定；切换老版 17 帧时需重新校准） */
export const SPELL_FX_IMPACT_MS: Record<string, number> = { tianzhudimie: 210 };

interface PlayItem {
  def: SpellFxDef;
  img: HTMLImageElement;
  x: number;
  y: number;
  /** 特效画布中心相对目标点的偏移（向上，让雷从目标头顶落下） */
  anchorY: number;
  /** 当前播放项的绘制缩放 */
  scale: number;
  elapsed: number;
  done: boolean;
}

/** 按配置把某个 skillId 的特效等比居中 / 贴目标播放，返回是否成功发起。 */
export class SpellSeqFxLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private phaserCanvas: HTMLCanvasElement;
  private items: PlayItem[] = [];
  /** 贴图按路径缓存，多个法术共用图集时只加载一次 */
  private images = new Map<string, HTMLImageElement>();
  private readonly handleResize = (): void => this.syncPosition();

  constructor(container: HTMLElement, phaserCanvas: HTMLCanvasElement) {
    this.phaserCanvas = phaserCanvas;
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = H;
    // z-index 4：在 Phaser 立绘之上、Three 粒子层(z5)与飘字(z6)之下
    this.canvas.style.cssText = "position:absolute;pointer-events:none;z-index:4;display:none;";
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    this.syncPosition();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
  }

  private syncPosition(): void {
    syncCanvasLayer(this.canvas, this.phaserCanvas);
  }

  syncCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    this.canvas.style.transform = overlayCameraTranslate(camera, this.canvas);
  }

  /** 取（并懒加载）贴图。资源缺失时返回 null，调用方回退原特效。 */
  private getImage(tex: string): HTMLImageElement | null {
    // public/assets 下文件打包后位于站点根，运行时用相对路径 assets/ 前缀
    const src = `assets/${tex}`;
    let img = this.images.get(src);
    if (!img) {
      img = new Image();
      img.src = src;
      this.images.set(src, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  /**
   * 播放法术特效。
   * - fullscreen=true：一份特效等比居中播放（中心对齐屏幕中心，保持原版比例）；
   * - stack=false：一份特效覆盖全部目标，中心取目标包围盒中心；
   * - stack=true（缺省）：每个目标点各播一份，允许叠加。
   * @param skillId 技能 id（对应 spellFx.json 的键）
   * @param targets 目标脚底世界坐标（Phaser 逻辑坐标）
   * @returns 是否找到定义并发起（贴图未加载完时登记，加载完成后自动绘制）
   */
  play(skillId: string, targets: Array<{ x: number; y: number }>): boolean {
    const def = getDef(skillId);
    if (!def) return false;
    // 按贴图路径去重：同一图集只登记一次加载等待
    const img = this.getImage(def.tex);
    const image = img ?? this.images.get(`assets/${def.tex}`)!;

    if (def.fullscreen) {
      // 等比居中：取完整放入画面的最大缩放，保持原版 640×479 比例不变形、不裁切
      const scale = Math.min(W / def.w, H / def.h);
      this.items.push({
        def,
        img: image,
        x: W / 2,
        y: H / 2,
        anchorY: 0,
        scale,
        elapsed: 0,
        done: false,
      });
    } else if (def.stack === false) {
      if (targets.length) {
        const xs = targets.map((t) => t.x);
        const ys = targets.map((t) => t.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        // 按目标群包围盒自适应：宽高都留出边距，保证目标都在特效覆盖范围内
        const scale = Math.min(
          MAX_COVER_SCALE,
          Math.max(
            FX_SCALE,
            (maxX - minX + COVER_MARGIN) / def.w,
            (maxY - minY + COVER_MARGIN) / def.h,
          ),
        );
        this.items.push({
          def,
          img: image,
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2,
          // 特效画布中心对齐目标群身体中心（脚底往上约 44）
          anchorY: -44,
          scale,
          elapsed: 0,
          done: false,
        });
      }
    } else {
      // 老版特效：每目标一份，叠加是预期表现
      for (const t of targets) {
        this.items.push({
          def,
          img: image,
          x: t.x,
          y: t.y,
          anchorY: -44,
          scale: FX_SCALE,
          elapsed: 0,
          done: false,
        });
      }
    }
    this.canvas.style.display = "block";
    return true;
  }

  /** 由 BattleScene 每帧调用，dt 已按游戏速度缩放 */
  update(dt: number): void {
    if (!this.items.length) return;
    for (const it of this.items) {
      it.elapsed += dt;
      const total = it.def.frames.length * it.def.frameMs;
      if (it.elapsed >= total) it.done = true;
    }
    this.items = this.items.filter((it) => !it.done);
    if (!this.items.length) this.canvas.style.display = "none";
  }

  /** 每帧渲染（在 Phaser 场景 update 之后调用） */
  render(): void {
    if (!this.items.length) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const it of this.items) {
      const img = it.img;
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const def = it.def;
      const fi = Math.min(
        Math.floor(it.elapsed / def.frameMs),
        def.frames.length - 1,
      );
      this.drawFrame(ctx, img, def.frames[fi], it.x, it.y + it.anchorY, def.w, def.h, it.scale);
    }
  }

  /**
   * 按展馆同样规则绘制一帧。
   * 展馆用 fx.w×fx.h 的画布，切片画在画布内的 (dx,dy)（左上角基准）；
   * 这里把整张特效画布的中心对准目标点 (cx,cy)，故切片左上角 = (dx - canvasW/2, dy - canvasH/2)。
   * 注意不能用切片自身宽高 w/h 做对齐——54 帧版很多切片 w < canvasW，会横向错位。
   */
  private drawFrame(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    frame: Frame,
    cx: number,
    cy: number,
    canvasW: number,
    canvasH: number,
    scale: number,
  ): void {
    const [x, y, w, h, rot, dx, dy] = frame;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    // 切片相对目标点的位置：画布内偏移 (dx,dy) 减去画布半宽高
    const ox = dx - canvasW / 2;
    const oy = dy - canvasH / 2;
    if (!rot) {
      ctx.drawImage(img, x, y, w, h, ox, oy, w, h);
    } else {
      // 旋转帧：绕切片自身中心逆时针转 90° 还原（与展馆一致）
      ctx.translate(ox + w / 2, oy + h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(img, x, y, h, w, -h / 2, -w / 2, h, w);
    }
    ctx.restore();
  }

  /** 立即中断并隐藏（切场景 / 退出战斗时调用） */
  stop(): void {
    this.items.length = 0;
    this.canvas.style.display = "none";
  }

  destroy(): void {
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    this.stop();
    this.images.clear();
    this.canvas.remove();
  }

  get active(): boolean {
    return this.items.length > 0;
  }

  /** 当前播放项的最大剩余时长（毫秒，1x 速度），供战斗结束前等待特效播完 */
  get remainingMs(): number {
    let max = 0;
    for (const it of this.items) {
      max = Math.max(max, it.def.frames.length * it.def.frameMs - it.elapsed);
    }
    return Math.max(0, max);
  }
}

/** 单例：跨战斗场景复用同一张画布与已加载贴图 */
let shared: SpellSeqFxLayer | null = null;

export function getSpellSeqFx(): SpellSeqFxLayer {
  if (!shared) {
    const canvas = document.querySelector<HTMLCanvasElement>("#game-container canvas");
    const parent = canvas?.parentElement ?? document.body;
    shared = new SpellSeqFxLayer(parent, canvas ?? document.createElement("canvas"));
  }
  return shared;
}
