/**
 * 单张立绘的程序化动作骨架：逻辑位置留在 root，呼吸/蓄力/挥砍/受击/倒地全部作用在 body。
 * body 原点在脚底，因此旋转与压缩都围绕落脚点，避免“整个人绕中心转”的廉价感。
 */

import Phaser from "phaser";
import {
  addStandee,
  hasPoseTex,
  hasUnitSeq,
  unitPoseKey,
  unitSeqKey,
  unitTexKey,
  type Standee,
} from "./standee";
import { getDbCastLayer, type DbCastAnchorOpts } from "./dbCastLayer";

export type StrikeKind = "slash" | "heavy" | "pounce";

export interface RigOpts {
  height: number;
  flipX: boolean;
  feetY: number;
  speed: () => number;
}

const reduceMotion = (): boolean =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export class ActorRig {
  readonly body: Phaser.GameObjects.Container;
  readonly standee: Standee;
  readonly shadow: Phaser.GameObjects.Ellipse;
  private idleTw?: Phaser.Tweens.Tween;
  private readonly unitId: string;
  private pose: "idle" | "charge" | "attack" = "idle";
  /** 姿态切换的交叉淡化覆盖层（保持主 image 对象身份不变，避免特效引用失效） */
  private poseOverlay?: Phaser.GameObjects.Image;
  private poseTween?: Phaser.Tweens.Tween;
  private dead = false;
  /** 已彻底销毁：异步补间/定时器回调据此跳过，避免访问已释放的显示对象 */
  private destroyed = false;
  private readonly reduced = reduceMotion();
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly feetY: number;
  private readonly speed: () => number;
  /** 玄剑娥是否正在用 DragonBones 骨骼角色替代原立绘 */
  private dbActive = false;
  /** body 上承载的“表演”补间，便于统一打断 */
  private actionTws: Phaser.Tweens.Tween[] = [];
  /** 刀光/法阵等挂在 root 上的临时对象与补间 */
  private effects: Phaser.GameObjects.GameObject[] = [];
  private effectTws: Phaser.Tweens.Tween[] = [];

  constructor(scene: Phaser.Scene, root: Phaser.GameObjects.Container, o: RigOpts & { unitId: string }) {
    this.scene = scene;
    this.root = root;
    this.feetY = o.feetY;
    this.speed = o.speed;
    this.unitId = o.unitId;

    // 地面投影先入 root，保证在立绘下方
    this.shadow = scene.add
      .ellipse(0, o.feetY + o.height * 0.015, o.height * 0.62, o.height * 0.14, 0x000000, 0.36)
      .setOrigin(0.5, 0.5);
    root.add(this.shadow);

    this.body = scene.add.container(0, o.feetY);
    root.add(this.body);
    const standee = addStandee(scene, this.body, 0, 0, o.unitId, {
      height: o.height,
      flipX: o.flipX,
      shadow: false,
    });
    if (!standee) {
      // 理论上只在纹理缺失时走到这里，调用方会回退程序化小人
      this.standee = {
        image: scene.add.image(0, 0, "__MISSING").setVisible(false),
        shadow: null,
        baseScale: 1,
        feetY: 0,
        height: o.height,
      };
    } else {
      this.standee = standee;
      this.standee.shadow = this.shadow;
    }

    // 玄剑娥战斗期间用常驻骨骼待机替代立绘；资源不可用时自动回退原动作。
    if (this.unitId === "xuanjiane" && getDbCastLayer().showIdle(this.dbAnchor())) {
      this.dbActive = true;
      this.body.setVisible(false);
    } else {
      this.startIdle();
    }
  }

  get image(): Phaser.GameObjects.Image {
    return this.standee.image;
  }

  /** 当前是否由 DragonBones 骨骼角色显示（用于抑制原立绘闪白/残影） */
  get usesDbCast(): boolean {
    return this.dbActive;
  }

  /** 从 Phaser 站位换算骨骼角色锚点；body 的位移/淡入也一并带上 */
  private dbAnchor(): DbCastAnchorOpts {
    return {
      x: this.root.x + this.body.x,
      feetY: this.root.y + this.body.y,
      height: this.standee.height * this.body.scaleY,
      // 骨骼素材默认朝左、立绘默认朝右，两者朝向相反，故取反以面向敌方
      flipX: !this.standee.image.flipX,
      speed: this.speed(),
      alpha: this.body.alpha,
    };
  }

  /** 每帧同步骨骼角色位置，保证入场、冲刺、场景移动时与 Phaser 角色一致 */
  syncDbCast(): void {
    if (!this.dbActive || this.destroyed || this.dead) return;
    getDbCastLayer().updateAnchor(this.dbAnchor());
  }

  /** 计算某姿态帧纹理对应的缩放，保持角色显示高度恒定 */
  private scaleForKey(key: string): number {
    const src = this.scene.textures.get(key).getSourceImage() as HTMLImageElement | undefined;
    return src && src.height ? this.standee.height / src.height : this.standee.image.scaleY;
  }

  /**
   * 切换立绘姿态帧：idle 常态 / charge 蓄力 / attack 出招。
   * 用交叉淡化过渡（新帧覆盖层淡入 → 主图换帧 → 移除覆盖层），避免硬切跳变。
   * 主 image 对象身份保持不变，确保 fx 的残影/闪白引用有效。
   */
  setPose(pose: "idle" | "charge" | "attack"): void {
    if (this.pose === pose) return;
    let key = unitTexKey(this.unitId);
    if (pose !== "idle" && hasPoseTex(this.scene, this.unitId, pose)) {
      key = unitPoseKey(this.unitId, pose);
    }
    this.pose = pose;

    const main = this.standee.image;
    if (main.texture.key === key) return;

    // 若上次过渡未完成：立即收尾到上一次目标，再开始新的
    if (this.poseTween) {
      this.poseTween.remove();
      this.poseTween = undefined;
      if (this.poseOverlay?.active) this.poseOverlay.destroy();
      this.poseOverlay = undefined;
    }

    const newScale = this.scaleForKey(key);

    // 减少动态效果时直接切换，不做过渡
    if (this.reduced) {
      main.setTexture(key).setScale(newScale);
      return;
    }

    const img = main;
    const overlay = this.scene.add
      .image(img.x, img.y, key)
      .setOrigin(img.originX, img.originY)
      .setScale(newScale)
      .setFlipX(img.flipX)
      .setAlpha(0)
      .setDepth(img.depth + 1);
    this.body.add(overlay);
    this.poseOverlay = overlay;

    this.poseTween = this.scene.tweens.add({
      targets: overlay,
      alpha: 1,
      duration: this.d(150),
      ease: "Sine.easeIn",
      onComplete: () => {
        // rig 可能已在过渡期间被销毁（切换角色/场景），此时 overlay 已随 body 释放
        if (this.destroyed || !overlay.active) return;
        // 覆盖层已完全不透明，此刻换主图纹理不可见，实现无跳变切换
        img.setTexture(key).setScale(newScale);
        overlay.destroy();
        if (this.poseOverlay === overlay) this.poseOverlay = undefined;
        this.poseTween = undefined;
      },
    });
  }

  /**
   * 播放弓手放箭动作序列（逐帧连贯动画，非切片/非简单换图）。
   * 在放弦帧（第4帧）触发 onRelease 发射箭矢，播完回常态。
   * 若该角色无序列帧则回退到 drawBow/releaseBow。
   */
  playArrowSequence(dir: number, onRelease: () => void): Promise<void> {
    if (!hasUnitSeq(this.scene, this.unitId, 5)) {
      return this.drawBow(dir).then(() => {
        onRelease();
        return this.releaseBow(dir);
      });
    }
    this.stopIdle();
    this.stopAction();
    if (this.poseTween) {
      this.poseTween.remove();
      this.poseTween = undefined;
    }
    if (this.poseOverlay) {
      if (this.poseOverlay.active) this.poseOverlay.destroy();
      this.poseOverlay = undefined;
    }

    const main = this.standee.image;
    const idleKey = unitTexKey(this.unitId);
    const frames = [1, 2, 3, 4, 5];
    // 每帧停留时长：搭箭→半拉→满弓(稍长蓄势)→放弦(短)→收势
    const durs = [95, 115, 145, 70, 165];
    // 时长下限：战斗 4× 速度时避免帧缩到十几毫秒造成抖动
    const T = (ms: number): number => Math.max(this.d(ms), 16);

    if (this.reduced) {
      onRelease();
      main.setTexture(idleKey).setScale(this.scaleForKey(idleKey));
      this.pose = "idle";
      this.startIdle();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let i = 0;
      const showFrame = (frame: number): void => {
        const key = unitSeqKey(this.unitId, frame);
        main.setTexture(key).setScale(this.scaleForKey(key));
        this.pose = "idle"; // 序列直接管理纹理，避免 setPose 误判为同一姿态而跳过
      };
      // 交叉淡化到下一帧：覆盖层淡入 → 主图换帧 → 移除覆盖层（主图身份始终不变，fx 引用安全）
      const fadeTo = (nextFrame: number, done: () => void): void => {
        const key = unitSeqKey(this.unitId, nextFrame);
        const overlay = this.scene.add
          .image(main.x, main.y, key)
          .setOrigin(main.originX, main.originY)
          .setScale(this.scaleForKey(key))
          .setFlipX(main.flipX)
          .setAlpha(0)
          .setDepth(main.depth + 1);
        this.body.add(overlay);
        const tw = this.scene.tweens.add({
          targets: overlay,
          alpha: 1,
          duration: T(55),
          ease: "Sine.easeIn",
          onComplete: () => {
            // 切换角色/场景会 destroy rig 并释放 body（含 overlay），
            // 此时排队的回调不能再碰已销毁对象，否则访问 sys 报错
            if (this.destroyed || !overlay.active) return;
            main.setTexture(key).setScale(this.scaleForKey(key));
            overlay.destroy();
            done();
          },
        });
        this.trackTween(tw);
      };

      const step = (): void => {
        // rig 已销毁则立即终止整条序列，不再调度后续补间/定时器
        if (this.destroyed) {
          resolve();
          return;
        }
        if (this.dead || i >= frames.length) {
          if (this.destroyed) { resolve(); return; }
          main.setTexture(idleKey).setScale(this.scaleForKey(idleKey));
          this.pose = "idle";
          this.startIdle();
          resolve();
          return;
        }

        // 身体微补间：每一帧给轻微缩放/位移，模拟中间帧，消除 7.7fps 顿挫。
        // 满弓帧(i=2)额外后仰蓄力，让动作张力在 92px 小尺寸下也能看出。
        const charging = i === 2;
        this.scene.tweens.add({
          targets: this.body,
          scaleX: charging ? 0.96 : 1 + (i % 2 === 0 ? 0.012 : -0.01),
          scaleY: charging ? 1.04 : 1 + (i % 2 === 0 ? -0.01 : 0.012),
          x: charging ? -dir * 4 : 0,
          y: this.feetY - (charging ? 3 : 0),
          duration: T(90),
          ease: "Sine.easeInOut",
          yoyo: true,
        });

        const applyAndAdvance = (): void => {
          if (this.destroyed) { resolve(); return; }
          // 放弦帧：发射箭 + 明显前冲脉冲（蓄力越久回弹越强）
          if (i === 3) {
            onRelease();
            this.scene.tweens.add({
              targets: this.body,
              x: dir * 11,
              scaleX: 1.09,
              scaleY: 0.96,
              duration: T(110),
              ease: "Quad.easeOut",
              yoyo: true,
            });
          }
          const delay = T(durs[i]);
          i++;
          this.scene.time.delayedCall(delay, step);
        };

        if (i === 0) {
          showFrame(frames[0]);
          applyAndAdvance();
        } else {
          fadeTo(frames[i], applyAndAdvance);
        }
      };
      step();
    });
  }

  get isDead(): boolean {
    return this.dead;
  }

  private d(ms: number): number {
    return ms / this.speed();
  }

  private clearEffects(): void {
    for (const tw of this.effectTws) tw.remove();
    this.effectTws = [];
    for (const e of this.effects) {
      if (e.active) e.destroy();
    }
    this.effects = [];
  }

  private trackEffect<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.effects.push(obj);
    return obj;
  }

  private trackTween(tw: Phaser.Tweens.Tween): Phaser.Tweens.Tween {
    this.effectTws.push(tw);
    return tw;
  }

  private stopAction(): void {
    for (const tw of this.actionTws) tw.remove();
    this.actionTws = [];
    this.scene.tweens.killTweensOf(this.body);
    this.clearEffects();
  }

  private tween(
    to: Phaser.Types.Tweens.TweenBuilderConfig["props"],
    duration: number,
    ease = "Sine.easeOut",
    yoyo = false,
  ): Promise<void> {
    return new Promise((resolve) => {
      const tw = this.scene.tweens.add({
        targets: this.body,
        ...to,
        duration: this.d(duration),
        ease,
        yoyo,
        onComplete: () => resolve(),
      });
      this.actionTws.push(tw);
    });
  }

  startIdle(): void {
    if (this.dead || this.dbActive) return;
    this.stopIdle();
    this.body.setPosition(0, this.feetY).setRotation(0).setScale(1).setAlpha(1);
    if (this.reduced) return;
    // 复合待机：呼吸起伏（脚底锚点不位移）+ 重心左右转移 + 轻微重心倾斜。
    // 全部作用于整张立绘，无切片、无附加装饰，因此不产生接缝毛边。
    this.idleTw = this.scene.tweens.add({
      targets: this.body,
      y: this.feetY - 2.5,
      x: { from: -1.2, to: 1.2 },
      rotation: { from: -0.014, to: 0.014 },
      scaleX: { from: 0.995, to: 1.008 },
      scaleY: { from: 1.006, to: 0.992 },
      duration: 1750 + Math.random() * 250,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  stopIdle(): void {
    if (this.idleTw) {
      this.idleTw.remove();
      this.idleTw = undefined;
    }
    this.scene.tweens.killTweensOf(this.body);
  }

  /** 入场：从场外压步走入，落到自己的站位。 */
  enter(dir: number): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopIdle();
    this.stopAction();
    this.body.setPosition(dir * 42, this.feetY + 6).setAlpha(0).setScale(0.95);
    return this.tween(
      { x: 0, y: this.feetY, alpha: 1, scaleX: 1, scaleY: 1 },
      420,
      "Cubic.easeOut",
    ).then(() => this.startIdle());
  }

  /** 前摇：重心后撤、身体压缩；重击幅度更大。 */
  async windup(dir: number, amount: number): Promise<void> {
    this.stopIdle();
    this.stopAction();
    this.setPose("charge");
    const a = (this.reduced ? 0.45 : 1) * amount;
    await this.tween(
      {
        x: -dir * 11 * a,
        y: this.feetY + 4 * a,
        rotation: Phaser.Math.DegToRad(-dir * 8 * a),
        scaleX: 1 + 0.05 * a,
        scaleY: 1 - 0.075 * a,
      },
      150,
      "Sine.easeIn",
    );
  }

  /** 挥击/突进：上身向前甩出，脚底留在地面。 */
  strike(dir: number, kind: StrikeKind, variant = 0): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopIdle();
    this.stopAction();
    this.setPose("attack");
    const a = this.reduced ? 0.45 : 1;
    const heavy = kind === "heavy";
    const pounce = kind === "pounce";
    const swing = variant % 2 === 0 ? 1 : -0.72;
    return this.tween(
      {
        x: dir * (pounce ? 22 : heavy ? 20 : 15) * a,
        y: this.feetY - (pounce ? 24 : heavy ? 10 : 6) * a,
        rotation: Phaser.Math.DegToRad(dir * (pounce ? 24 : heavy ? 17 : 13) * a * swing),
        scaleX: 1 + (heavy ? 0.11 : 0.08) * a,
        scaleY: 1 - (heavy ? 0.1 : 0.065) * a,
      },
      110,
      "Back.easeOut",
    );
  }

  /**
   * 武器轨迹：在角色胸前甩出一道月牙刀光。
   * 挂在 root 上而不是 body 上，避免被身体的压缩/旋转拉扁。
   */
  weaponArc(
    dir: number,
    kind: StrikeKind | "thrust" = "slash",
    color = 0xffe6a8,
    reach?: number,
  ): void {
    if (this.dead) return;
    const heavy = kind === "heavy";
    const r = reach ?? (heavy ? 64 : 50);
    const arc = heavy ? 1.5 : 1.12;
    const g = this.scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    const cx = dir * 6;
    const cy = -this.standee.height * 0.3;
    const draw = (rad: number, wid: number, alpha: number, tint: number): void => {
      g.fillStyle(tint, alpha);
      g.beginPath();
      g.arc(cx, cy, rad, -arc / 2, arc / 2, false);
      g.arc(cx, cy, Math.max(1, rad - wid), arc / 2, -arc / 2, true);
      g.closePath();
      g.fillPath();
    };
    draw(r + r * 0.18, r * 0.34, 0.16, color);
    draw(r, r * 0.26, 0.42, color);
    draw(r - r * 0.1, r * 0.08, 0.82, 0xffffff);
    g.rotation = -dir * arc * 0.45;
    g.setScale(0.82);
    this.root.add(g);
    this.trackEffect(g);
    const tw = this.scene.tweens.add({
      targets: g,
      rotation: dir * arc * 0.55,
      scale: 1.16,
      alpha: 0,
      duration: this.d(heavy ? 260 : 190),
      ease: "Cubic.easeOut",
      onComplete: () => g.destroy(),
    });
    this.trackTween(tw);
  }

  /** 施法：离地悬浮、身体后仰，释放时轻微前送。 */
  async cast(dir: number, ultimate: boolean): Promise<void> {
    if (this.dead) return;
    this.stopIdle();
    this.stopAction();
    this.setPose("charge");

    // 玄剑娥：骨骼角色常驻显示，施法时临时切 magic，播完自动回 idle。
    // 资源不可用时 dbActive=false，保持原有程序化施法动作。
    if (this.dbActive) {
      getDbCastLayer().play({ ...this.dbAnchor() });
    }

    const a = this.reduced ? 0.45 : 1;
    await this.tween(
      {
        x: -dir * 3 * a,
        y: this.feetY - (ultimate ? 13 : 8) * a,
        rotation: Phaser.Math.DegToRad(-dir * (ultimate ? 5 : 3) * a),
        scaleX: 1 + 0.035 * a,
        scaleY: 1 + 0.02 * a,
      },
      ultimate ? 260 : 190,
      "Sine.easeOut",
    );
  }

  /** 释放瞬间：从蓄力位向前回弹。 */
  releaseCast(dir: number): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopAction();
    return this.tween(
      {
        x: dir * 5,
        y: this.feetY - 2,
        rotation: Phaser.Math.DegToRad(dir * 3),
        scaleX: 1.02,
        scaleY: 0.98,
      },
      90,
      "Quad.easeOut",
    );
  }

  /** 施法法阵：脚下双环 + 刻度 + 竖直灵光，绝技更强。 */
  castGlyph(dir: number, ultimate: boolean, color = 0x9fe8d8): void {
    if (this.dead) return;
    const a = this.reduced ? 0.5 : 1;
    const g = this.scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    const rx = ultimate ? 46 : 34;
    const ry = ultimate ? 15 : 11;
    g.lineStyle(1.4, color, 0.72);
    g.strokeEllipse(0, 0, rx * 2, ry * 2);
    g.lineStyle(0.8, 0xffffff, 0.34);
    g.strokeEllipse(0, 0, rx * 1.6, ry * 1.6);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const x = Math.cos(ang) * rx;
      const y = Math.sin(ang) * ry;
      g.lineBetween(x, y, x * 1.13, y * 1.13);
    }
    g.setScale(0.7).setAlpha(0);
    this.root.addAt(g, 1);
    this.trackEffect(g);
    const tw = this.scene.tweens.add({
      targets: g,
      alpha: 0.92 * a,
      scale: 1,
      duration: this.d(180),
      ease: "Cubic.easeOut",
      onComplete: () => {
        const tw2 = this.scene.tweens.add({
          targets: g,
          alpha: 0,
          scale: 1.26,
          rotation: dir * 0.6,
          duration: this.d(ultimate ? 520 : 360),
          ease: "Sine.easeIn",
          onComplete: () => g.destroy(),
        });
        this.trackTween(tw2);
      },
    });
    this.trackTween(tw);

    const ray = this.scene.add
      .image(0, -this.standee.height * 0.5, "t_ray")
      .setScale(ultimate ? 0.55 : 0.38, ultimate ? 1.2 : 0.9)
      .setTint(color)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.root.addAt(ray, 1);
    this.trackEffect(ray);
    const tw3 = this.scene.tweens.add({
      targets: ray,
      alpha: 0.5 * a,
      scaleX: ray.scaleX * 1.16,
      duration: this.d(200),
      yoyo: true,
      hold: this.d(ultimate ? 260 : 120),
      onComplete: () => ray.destroy(),
    });
    this.trackTween(tw3);
  }

  /** 拉弓：侧身后仰；松开时箭出。 */
  async drawBow(dir: number): Promise<void> {
    if (this.dead) return;
    this.stopIdle();
    this.stopAction();
    this.setPose("charge");
    await this.tween(
      {
        x: -dir * 8,
        rotation: Phaser.Math.DegToRad(-dir * 8),
        scaleX: 1 - 0.035,
        scaleY: 1 + 0.022,
      },
      180,
      "Sine.easeIn",
    );
  }

  releaseBow(dir: number): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopAction();
    this.setPose("attack");
    return this.tween(
      {
        x: dir * 6,
        rotation: Phaser.Math.DegToRad(dir * 5),
        scaleX: 1.05,
        scaleY: 0.96,
      },
      90,
      "Back.easeOut",
    );
  }

  /** 受击：向受力反方向折身，脚底不滑。 */
  hurt(dir: number, power: number): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopIdle();
    this.stopAction();
    const a = Math.min(1.8, Math.max(0.55, power)) * (this.reduced ? 0.5 : 1);
    return this.tween(
      {
        x: -dir * 8 * a,
        y: this.feetY + 1.5,
        rotation: Phaser.Math.DegToRad(-dir * 9 * a),
        scaleX: 1 + 0.03 * a,
        scaleY: 1 - 0.06 * a,
      },
      75,
      "Power2.out",
    );
  }

  /** 倒地：绕脚底倒下，保留 root 上的血条/名字淡出由场景处理。 */
  die(dir: number): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.dead = true;
    this.stopIdle();
    this.stopAction();
    if (this.dbActive) {
      getDbCastLayer().finish();
      this.dbActive = false;
    }
    this.shadow.setAlpha(0.18);
    return this.tween(
      {
        x: -dir * 12,
        y: this.feetY + 3,
        rotation: Phaser.Math.DegToRad(-dir * 74),
        scaleX: 0.94,
        scaleY: 0.94,
        alpha: 0,
      },
      360,
      "Power2.in",
    );
  }

  /** 后摇回位，并恢复呼吸。 */
  recover(ms = 190): Promise<void> {
    if (this.dead) return Promise.resolve();
    this.stopIdle();
    this.stopAction();
    this.setPose("idle");
    return this.tween(
      { x: 0, y: this.feetY, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1 },
      ms,
      "Sine.easeOut",
    ).then(() => this.startIdle());
  }

  /** 冲刺压近的纵深变化（不再直接改 image，避免与动作抢补间）。 */
  lunge(on: boolean): void {
    if (this.dead) return;
    this.scene.tweens.add({
      targets: this.body,
      scaleX: on ? 1.055 : 1,
      scaleY: on ? 1.055 : 1,
      duration: this.d(100),
      ease: on ? "Back.easeOut" : "Sine.easeOut",
    });
  }

  /** 彻底销毁：停所有补间、清特效、释放显示对象。复用型面板切换角色时调用。 */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopIdle();
    this.stopAction();
    if (this.dbActive) {
      getDbCastLayer().finish();
      this.dbActive = false;
    }
    this.poseTween?.remove();
    this.poseTween = undefined;
    // active 守卫：对象可能已随场景关闭被释放，避免二次 destroy 报错
    if (this.poseOverlay?.active) this.poseOverlay.destroy();
    this.poseOverlay = undefined;
    if (this.body.active) this.body.destroy();
    if (this.shadow.active) this.shadow.destroy();
  }
}

export function createActorRig(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  unitId: string,
  opts: RigOpts,
): ActorRig | null {
  if (!scene.textures.exists(`unit_${unitId}`)) return null;
  return new ActorRig(scene, root, { ...opts, unitId });
}
