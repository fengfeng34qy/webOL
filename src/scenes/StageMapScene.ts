import Phaser from "phaser";
import { CHAPTERS, isLevelUnlocked, type LevelDef } from "../data/chapters";
import { sessionProvider, sessionHero, unitVitals, type GameSessionState } from "../state/session";
import { sessionService } from "../systems/sessionService";
import { PLAYER_UNITS, CLASSES, expToNext } from "../data/units";
import { audio } from "../audio/AudioManager";
import {
  ensureBrightMapTextures, brightPaperKey, brightSunKey, brightCloudKey,
  paintBrightRidge, paintBrightGate, paintBrightPine, paintBrightPavilion, paintBrightPath, makeBrightNode,
  paintBrightManor, paintBrightShop, paintBrightArchway, paintBrightPagoda,
  paintBrightWillow, paintBrightCityWall, paintBrightLanternLine,
} from "../render/mapArtBright";
import { showToast } from "../render/toast";
import { SERIF } from "../ui/theme";
import { applyCameraViewport, LOGICAL_HEIGHT, LOGICAL_WIDTH, QUALITY_CHANGE_EVENT, setBattleViewport } from "../render/quality";
import { openCharacterPanelInk, PET_IDLE_CHANGED, type CharacterPanelInkHandle } from "./CharacterPanelInk";
import { openSettings } from "./SettingsPanel";
import { equipmentUI } from "../systems/equipmentUI";
import {
  ensureTitleTextures,
  paintSoftVignette,
  spawnFireflies,
} from "../render/titleArt";
import {
  MAP,
  ensureMapTextures,
  makeInkButton,
  paintScroll,
  type NodeView,
} from "../render/mapArt";
import { unitAvatarKey, unitPortraitKey } from "../render/standee";

const ROW_Y = 442;

/** 底部聊天栏几何：改 CHAT_BAR_H 即可，带顶/中线/输入框顶自动派生 */
const CHAT_BAR_H = 52;
const CHAT_BAR_TOP = LOGICAL_HEIGHT - CHAT_BAR_H;        // 488
const CHAT_BAR_MID_Y = CHAT_BAR_TOP + CHAT_BAR_H / 2;    // 514
const CHAT_TAG_H = 26;
const CHAT_INPUT_TOP = CHAT_BAR_MID_Y - CHAT_TAG_H / 2;  // 501
// 画内坐标映射：原画卷 (56,54,848,432) 拉伸铺满全屏 (0,0,960,540)
const SX = 960 / 848;
const SY = 540 / 432;
const sx = (x: number): number => Math.round((x - 56) * SX);
const sy = (y: number): number => Math.round((y - 54) * SY);
const NODE_X = sx(632);
const NODE_Y = sy(290);

type Fadeable =
  | Phaser.GameObjects.Container
  | Phaser.GameObjects.Text
  | Phaser.GameObjects.Image
  | Phaser.GameObjects.Graphics;

export class StageMapScene extends Phaser.Scene {
  private session!: GameSessionState;
  private characterPanels = new Map<string, CharacterPanelInkHandle>();
  private unsubscribeSession: (() => void) | null = null;
  private statusBars = new Map<string, {
    exp: Phaser.GameObjects.Graphics;
    hp: Phaser.GameObjects.Graphics;
    mp: Phaser.GameObjects.Graphics;
  }>();
  /** 右上角头像区对象（container 与 hot/barHot zone），供局部刷新时销毁重建 */
  private statusPanelObjects: Phaser.GameObjects.GameObject[] = [];
  private chapterIndex = 0;
  /** 当前章节的关卡节点（数据驱动，一关一个） */
  private nodes: Array<{ level: LevelDef; view: NodeView }> = [];
  private leaving = false;
  private reduced = false;
  private pending: Array<{ obj: Fadeable; delay: number; alpha: number }> = [];
  /** 战斗胜利后带回来的奖励提示（含召唤兽经验） */
  private victoryToast: { gold: number; exp: number; petExp?: number } | null = null;
  /** 战斗失败后带回来的安慰银两提示 */
  private defeatToast: { gold: number } | null = null;
  /** 原生聊天输入框（绝对定位，随 canvas 缩放同步） */
  private chatInput: HTMLInputElement | null = null;
  private readonly handleWindowResize = (): void => this.syncChatInputPos();
  private readonly preventContextMenu = (event: MouseEvent): void => event.preventDefault();

  constructor() {
    super("StageMap");
  }

  init(data: { victoryToast?: { gold: number; exp: number; petExp?: number }; defeatToast?: { gold: number } }): void {
    this.session = sessionProvider.start();
    this.chapterIndex = Math.min(this.session.chapterId - 1, CHAPTERS.length - 1);
    this.leaving = false;
    this.pending = [];
    this.victoryToast = data.victoryToast ?? null;
    this.defeatToast = data.defeatToast ?? null;
  }

  create(): void {
    this.statusBars.clear();
    this.unsubscribeSession?.();
    // 从战斗返回时恢复 960×540 宽屏视口
    setBattleViewport(false);
    applyCameraViewport(this.cameras.main);
    this.reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.game.canvas.addEventListener("contextmenu", this.preventContextMenu);
    audio.playBgm("calm");
    audio.bindScene(this);
    ensureTitleTextures(this);
    ensureMapTextures(this);
    ensureBrightMapTextures(this);
    this.cameras.main.fadeIn(420, 240, 248, 224);

    this.drawOuter();
    const scroll = paintScroll(this, brightPaperKey());
    this.drawLandscape();
    this.buildUi();
    this.unsubscribeSession = sessionProvider.subscribe(() => this.refreshStatusBars());
    this.events.on(PET_IDLE_CHANGED, this.refreshStatusPanels, this);

    // Option/Alt+W：打开主角人物面板（与战斗场景同键位习惯）
    // 用 e.code 判断物理键位——macOS 上 Option+W 的 e.key 是死键字符（如 ´），不是 "w"
    this.input.keyboard?.on("keydown-W", (e: KeyboardEvent) => {
      if (!e.altKey || e.repeat) return;
      // 聊天/角色名输入框聚焦时不拦截，避免干扰输入
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.id === "chat-input" || active.id === "hero-name-input" || active.tagName === "INPUT")) return;
      if (this.leaving || !this.scene.isActive()) return;
      e.preventDefault();
      const heroId = sessionHero(this.session).id;
      const existing = this.characterPanels.get(heroId);
      if (existing) {
        existing.destroy(); // 二次按下关闭面板
        this.characterPanels.delete(heroId);
      } else {
        this.openCharacterPanel(heroId);
      }
    });

    // 明亮覆纸：随卷轴展开逐渐显出城景
    const veil = this.add
      .rectangle(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, MAP.w, MAP.h, 0xeef8dc, 1)
      .setDepth(19);
    if (this.reduced) {
      veil.destroy();
    } else {
      this.tweens.add({
        targets: veil,
        alpha: 0,
        delay: 260,
        duration: 900,
        ease: "Sine.easeInOut",
        onComplete: () => veil.destroy(),
      });
    }

    this.playReveal();

    // 卷轴展开
    scroll.paper.setScale(0.015, 1);
    if (this.reduced) {
      scroll.paper.setScale(1, 1);
    } else {
      this.tweens.add({
        targets: scroll.paper,
        scaleX: 1,
        duration: 680,
        ease: "Cubic.easeOut",
      });
    }

    if (this.victoryToast) {
      this.showVictoryToast(this.victoryToast.gold, this.victoryToast.exp, this.victoryToast.petExp ?? this.victoryToast.exp);
      this.victoryToast = null;
    }
    if (this.defeatToast) {
      this.showDefeatToast(this.defeatToast.gold);
      this.defeatToast = null;
    }
  }

  /** 胜利结算提示：复用公共 showToast，分别显示主角与召唤兽获得的经验 */
  private showVictoryToast(gold: number, exp: number, petExp: number): void {
    audio.play("chime");
    const text = `战斗胜利你获得经验 ${exp}，银两 ${gold}，召唤兽获得${petExp}经验`;
    showToast(this, text, { width: Math.max(360, text.length * 14 + 48), duration: 3200 });
  }

  /** 战斗失败回地图：复用公共 showToast，提示失败与安慰银两 */
  private showDefeatToast(gold: number): void {
    showToast(this, `战斗失败！· 银两 +${gold}`, {
      color: "#e0b0a0", edgeColor: 0xa8382c, duration: 3200,
    });
  }

  /* ---------------- 画外 ---------------- */

  /** 画外装饰与标题已移除：地图铺满全屏，不再区分画内画外 */
  private drawOuter(): void {}

  /* ---------------- 画卷内的山门地景 ---------------- */

  private drawLandscape(): void {
    // 暖阳（替代淡月）
    const sunX = sx(806);
    const sunY = sy(118);
    this.add.image(sunX, sunY, brightSunKey()).setDisplaySize(120 * SX, 120 * SY).setAlpha(0.95).setDepth(4);

    // 圆润青山丘
    const far = this.add.graphics().setPosition(MAP.x, 0).setDepth(5);
    paintBrightRidge(far, MAP.w, sy(232), 30 * SY, 0xb8dce0, 61, 0xd8f0e4);
    paintBrightRidge(far, MAP.w, sy(290), 24 * SY, 0x8ecfa8, 72, 0xb8e8c0);
    const ground = this.add.graphics().setPosition(MAP.x, 0).setDepth(6);
    paintBrightRidge(ground, MAP.w, sy(360), 14 * SY, 0x74c47c, 84, 0x9ad98e);

    // 圆润白云（飘动）
    const clouds: Array<[number, number, number]> = [[200, 120, 1.0], [470, 86, 0.72], [700, 170, 0.85]];
    clouds.forEach(([ox, oy, sc], i) => {
      const x = sx(ox);
      const y = sy(oy);
      const im = this.add.image(x, y, brightCloudKey()).setDisplaySize(120 * SX * sc, 52 * SY * sc).setAlpha(0.9).setDepth(6);
      if (!this.reduced) {
        this.tweens.add({ targets: im, x: x + 30, duration: 14000 + i * 4000, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      }
    });

    // 远景宝塔（山丘之后、街市之前）
    const pg = this.add.graphics().setDepth(7);
    paintBrightPagoda(pg, sx(520), sy(282), 0.72);

    // 长安城建筑群：城墙与城门楼 → 牌坊 → 府邸/商铺 → 柳树 → 灯笼串
    const land = this.add.graphics().setDepth(8);
    const gy = sy(358);
    // 城墙左右两段与城门楼拼接
    paintBrightCityWall(land, sx(-40), gy, sx(112) - sx(-40), 0.62);
    paintBrightCityWall(land, sx(248), gy, sx(340) - sx(248), 0.62);
    paintBrightGate(this, sx(180), gy, 0.78, 8);
    // 街口石牌坊
    paintBrightArchway(land, sx(330), gy + 2, 0.6);
    // 路北侧府邸与商铺
    paintBrightManor(land, sx(742), sy(360), 0.58);
    paintBrightShop(land, sx(410), sy(356), 0.66, 0);
    paintBrightShop(land, sx(472), sy(358), 0.6, 1);
    paintBrightShop(land, sx(536), sy(356), 0.62, 2);
    // 垂柳与松树、凉亭点景
    paintBrightWillow(land, sx(636), sy(358), 0.62);
    paintBrightPine(land, sx(300), sy(356), 0.92);
    paintBrightPavilion(land, sx(452), sy(350), 0.78);
    // 街市灯笼串
    paintBrightLanternLine(land, sx(346), sx(606), gy - 52, 7, 0.72);

    // 街巷石板路
    const path = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(sx(250), sy(356)),
      new Phaser.Math.Vector2(sx(430), sy(364)),
      new Phaser.Math.Vector2(sx(592), sy(324)),
    );
    const pathG = this.add.graphics().setDepth(9);
    paintBrightPath(pathG, path, 22);

    if (!this.reduced) {
      const dot = this.add
        .image(sx(280), sy(348), "t_halo")
        .setScale(0.07)
        .setTint(0xffe6a8)
        .setAlpha(0.8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(10);
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: 4200,
        repeat: -1,
        ease: "Sine.easeInOut",
        onUpdate: (tw) => {
          const p = path.getPoint(tw.getValue() ?? 0);
          dot.setPosition(p.x, p.y);
        },
      });
    }

    // 白鹤
    const cranes: Array<[number, number, number]> = [
      [720, 182, 0.95],
      [772, 160, 0.75],
      [740, 212, 0.62],
    ];
    for (const [ox, oy, s] of cranes) {
      const x = sx(ox);
      const y = sy(oy);
      const crane = this.add
        .image(x, y, "m_crane")
        .setScale(s)
        .setTint(0xffffff)
        .setAlpha(0.95)
        .setDepth(11);
      if (!this.reduced) {
        this.tweens.add({
          targets: crane,
          x: x + 26,
          y: y - 8,
          duration: 9000 + s * 3000,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
        this.tweens.add({
          targets: crane,
          scaleY: s * 1.18,
          duration: 1300,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      }
    }

    // 玉印节点：数据驱动，一关一个，按关卡序列沿祭坛右上方的弧线排布
    const levels = CHAPTERS[this.chapterIndex].levels;
    this.nodes = [];
    const positions = this.layoutNodes(levels.length);
    // 节点间连线：表示关卡推进顺序（画在节点下层）
    if (positions.length > 1) {
      const link = this.add.graphics().setDepth(11);
      link.lineStyle(2, 0xffffff, 0.75);
      for (let i = 0; i < positions.length - 1; i++) {
        const a = positions[i];
        const b = positions[i + 1];
        link.beginPath();
        link.moveTo(a.x + 30, a.y);
        link.lineTo(b.x - 30, b.y);
        link.strokePath();
        link.fillStyle(0xd8c084, 0.7);
        link.fillCircle((a.x + b.x) / 2, (a.y + b.y) / 2, 2.4);
      }
    }
    levels.forEach((level, i) => {
      const pos = positions[i];
      const unlocked = isLevelUnlocked(level.id, this.session.clearedLevelIds);
      const view = makeBrightNode(
        this,
        pos.x,
        pos.y,
        level.id,
        level.name,
        {
          cleared: this.session.clearedLevelIds.includes(level.id),
          stars: this.session.levelStars[level.id] ?? 0,
          locked: !unlocked,
        },
        12,
      );
      this.nodes.push({ level, view });

      if (this.reduced) {
        view.container.setScale(1).setAlpha(1);
      } else {
        view.container.setScale(0.6).setAlpha(0);
        this.tweens.add({
          targets: view.container,
          scale: 1,
          alpha: 1,
          delay: 700 + i * 90,
          duration: 560,
          ease: "Back.easeOut",
        });
      }
      view.zone.on("pointerover", () => {
        if (!unlocked) return;
        audio.play("hover");
        view.label.setColor("#8a4a10");
        view.hint.setColor("#2f5a34");
        this.tweens.add({ targets: view.container, scale: 1.07, duration: 160, ease: "Cubic.easeOut" });
        view.halo.setAlpha(0.75);
      });
      view.zone.on("pointerout", () => {
        if (!unlocked) return;
        view.label.setColor("#5a3a18");
        view.hint.setColor("#3a5f40");
        this.tweens.add({ targets: view.container, scale: 1, duration: 160, ease: "Cubic.easeIn" });
        view.halo.setAlpha(0.35);
      });
      view.zone.on("pointerdown", () => {
        if (!unlocked) {
          audio.play("page");
          this.pushNodeTip(view, "前路未通 · 先过前一关");
          return;
        }
        this.enterLevel(level, view);
      });
    });

    if (!this.reduced) {
      // 每个已解锁节点的玉印光环呼吸；未解锁节点保持暗淡
      for (const n of this.nodes) {
        if (n.view.halo.alpha <= 0) continue;
        this.tweens.add({
          targets: n.view.halo,
          alpha: 0.16,
          scale: 1.22,
          duration: 2200,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
          delay: 1400,
        });
      }
      spawnFireflies(this, { x: NODE_X, y: NODE_Y + 6, r: 74, count: 9, depth: 15, seed: 41 });
    }

    // 纸面暗角
    this.add
      .image(480, MAP.y + MAP.h / 2, "t_vignette")
      .setDisplaySize(MAP.w, MAP.h)
      .setAlpha(0.14)
      .setDepth(18);
  }

  /**
   * 关卡节点布局：单关沿用祭坛原位；多关从祭坛向右沿轻微上凸弧线排开。
   * 第一个节点固定在祭坛处 (NODE_X, NODE_Y)，保持既有美术构图；
   * 其余节点等距右排，y 用正弦做小幅起伏，避免一条僵硬直线。
   */
  private layoutNodes(count: number): Array<{ x: number; y: number }> {
    if (count <= 0) return [];
    if (count === 1) return [{ x: NODE_X, y: NODE_Y }];
    const startX = NODE_X;
    const endX = sx(828); // 原卷轴右边界内留余量映射后的位置，容纳节点热区与文字
    const step = (endX - startX) / (count - 1);
    return Array.from({ length: count }, (_, i) => ({
      x: Math.round(startX + step * i),
      y: Math.round(NODE_Y - 24 * SY * Math.sin((Math.PI * i) / (count - 1))),
    }));
  }

  /** 锁定节点点击提示：在节点上方短暂浮出一行字，不阻塞其它交互 */
  private pushNodeTip(view: NodeView, text: string): void {
    const tip = this.add
      .text(view.container.x, view.container.y - 52, text, {
        fontFamily: SERIF,
        fontSize: "12px",
        color: "#6b4426",
        backgroundColor: "#fff6dcee",
        padding: { x: 8, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);
    this.tweens.add({
      targets: tip,
      alpha: 1,
      y: tip.y - 12,
      duration: 180,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.tweens.add({
          targets: tip,
          alpha: 0,
          delay: 900,
          duration: 260,
          onComplete: () => tip.destroy(),
        });
      },
    });
  }

  /* ---------------- UI ---------------- */

  /** 销毁右上角头像区旧对象，避免局部刷新时残留 tween/交互/数据条 */
  private clearStatusPanels(): void {
    for (const obj of this.statusPanelObjects) this.tweens.killTweensOf(obj);
    this.pending = this.pending.filter((p) => !this.statusPanelObjects.includes(p.obj));
    for (const obj of this.statusPanelObjects) obj.destroy();
    this.statusPanelObjects = [];
    this.statusBars.clear();
  }

  /** 局部刷新右上角头像区（参战/待机切换后调用，无场景重启、无淡入白屏） */
  private refreshStatusPanels(): void {
    if (!this.scene.isActive()) return;
    this.clearStatusPanels();
    this.buildStatusPanels(false);
  }

  /** 构建右上角头像区（主角 + 参战召唤兽 / 默认头像）。animate=false 用于局部刷新，无淡入白屏。 */
  private buildStatusPanels(animate: boolean): void {
    // 右上角角色面板：头像 + 三行数据条（绿=经验 / 红=血 / 蓝=蓝）
    // 无边框；血/蓝满格显示。点击头像打开古风属性面板。
    // 官方口径：只显示参战召唤兽；人物恒显示，多宠仅显示 idle=false 者。
    const heroUnit = this.session.units.find((u) => u.kind === "hero");
    const activePets = this.session.units.filter((u) => u.kind === "pet" && !u.idle);
    const displayUnits = heroUnit ? [heroUnit, ...activePets] : [...activePets];
    displayUnits.forEach((u, i) => {
      const def = PLAYER_UNITS[u.unitId];
      const cls = CLASSES[def?.classId ?? "xian"];
      const expPct = Math.min(1, u.exp / expToNext(u.level));
      const vitals = unitVitals(this.session, u.unitId);
      const hpPct = vitals.maxHp > 0 ? vitals.hp / vitals.maxHp : 0;
      const mpPct = vitals.maxMp > 0 ? vitals.mp / vitals.maxMp : 0;

      // 锚点：两组并排（头像在左、数据条在右），主角贴右上角，召唤兽在其左侧
      const px = 850 - i * 138;
      const py = 24;
      const barX = 26; // 两组的条都朝右
      const c = this.add.container(px, py).setDepth(32);
      this.statusPanelObjects.push(c);

      // 方形头像（深色方底 + 职业色方框 + 高清头像/文字兜底）
      const ring = this.add.graphics();
      ring.fillStyle(0xfff6dc, 1);
      ring.fillRoundedRect(-24, -24, 48, 48, 5);
      c.add(ring);
      const avatarKey = unitAvatarKey(u.unitId);
      const portraitKey = unitPortraitKey(u.unitId);
      const imageKey = this.textures.exists(avatarKey) ? avatarKey : portraitKey;
      if (this.textures.exists(imageKey)) {
        c.add(this.add.image(0, 0, imageKey).setDisplaySize(44, 44));
      } else {
        c.add(this.add.text(0, 0, (def?.name ?? u.unitId).slice(0, 1), {
          fontFamily: 'serif', fontSize: '18px', color: '#6b4426',
        }).setOrigin(0.5));
      }
      const rim = this.add.graphics();
      rim.lineStyle(1.8, cls.color, 0.95);
      rim.strokeRoundedRect(-23, -23, 46, 46, 4);
      c.add(rim);

      // 三行数据条：绿经验 / 红血 / 蓝蓝（条旁无数值）
      const fills = {
        exp: this.add.graphics(),
        hp: this.add.graphics(),
        mp: this.add.graphics(),
      };
      this.statusBars.set(u.unitId, fills);
      const bars: Array<{ pct: number; color: number; fill: Phaser.GameObjects.Graphics }> = [
        { pct: expPct, color: 0x6fc47a, fill: fills.exp },
        { pct: hpPct, color: 0xd35a4a, fill: fills.hp },
        { pct: mpPct, color: 0x5a9ad3, fill: fills.mp },
      ];
      bars.forEach((bar, bi) => {
        // 三条无缝相接，紧贴头像右缘
        const by = -12 + bi * 12;
        const track = this.add.graphics();
        track.fillStyle(0xfff6dc, 0.92);
        track.fillRect(barX, by - 6, 84, 12);
        track.lineStyle(1, 0xc9963c, 0.5);
        track.strokeRect(barX + 0.5, by - 5.5, 83, 11);
        c.add(track);
        bar.fill.fillStyle(bar.color, 0.98);
        bar.fill.fillRect(barX, by - 6, 84 * bar.pct, 12);
        c.add(bar.fill);
        if (bi === 0) return;
        const stat = bi === 1 ? "hp" : "mp";
        const barHot = this.add
          .zone(px + barX + 42, py + by, 84, 12)
          .setDepth(33)
          .setInteractive({ useHandCursor: true });
        this.statusPanelObjects.push(barHot);
        barHot.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          pointer.event.stopPropagation();
          if (!pointer.rightButtonDown()) return;
          if (sessionService.autoUseHealingItem(u.unitId, stat)) {
            const healed = sessionService.lastHealing;
            showToast(this, healed
              ? `${def?.name ?? u.unitId}使用${healed.itemName}，恢复${healed.amount}点${stat === "hp" ? "气血" : "法力"}`
              : "已使用药品");
          } else {
            showToast(this, sessionService.lastError ?? "当前无法使用药品", { color: "#e0b0a0" });
          }
        });
      });

      if (animate) this.queue(c, 460 + i * 90, 1);
      else c.setAlpha(1);

      // 点击头像（主角/召唤兽共用）打开古风属性面板，点谁看谁
      const hot = this.add.zone(px, py, 48, 56).setDepth(33).setInteractive({ useHandCursor: true });
      this.statusPanelObjects.push(hot);
      hot.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (pointer.leftButtonDown()) this.openCharacterPanel(u.unitId);
      });
    });

    // 无参战召唤兽：显示默认召唤兽头像 + 空数据条（位于人物左侧）
    // 头像可点击 → 打开待机召唤兽的属性面板，在里面点"参战"即可恢复出战
    if (activePets.length === 0) {
      const px = 850 - displayUnits.length * 138;
      const py = 24;
      const c = this.add.container(px, py).setDepth(32);
      this.statusPanelObjects.push(c);
      const ring = this.add.graphics();
      ring.fillStyle(0xfff6dc, 1);
      ring.fillRoundedRect(-24, -24, 48, 48, 5);
      c.add(ring);
      // 默认头像：雪团（唯一召唤兽模板），保持原色以便识别
      const fallbackKey = unitAvatarKey("xuetuan");
      if (this.textures.exists(fallbackKey)) {
        c.add(this.add.image(0, 0, fallbackKey).setDisplaySize(44, 44));
      } else {
        c.add(this.add.text(0, 0, "宠", {
          fontFamily: 'serif', fontSize: '18px', color: '#6b4426',
        }).setOrigin(0.5));
      }
      const rim = this.add.graphics();
      rim.lineStyle(1.8, 0x8a8a8a, 0.9);
      rim.strokeRoundedRect(-23, -23, 46, 46, 4);
      c.add(rim);
      // 三条空数据条（灰白轨道，无填充）
      const barX = 26;
      for (let bi = 0; bi < 3; bi += 1) {
        const by = -12 + bi * 12;
        const track = this.add.graphics();
        track.fillStyle(0xbdbdbd, 0.9);
        track.fillRect(barX, by - 6, 84, 12);
        track.lineStyle(1, 0x8a8a8a, 0.5);
        track.strokeRect(barX + 0.5, by - 5.5, 83, 11);
        c.add(track);
      }
      if (animate) this.queue(c, 460 + displayUnits.length * 90, 1);
      else c.setAlpha(1);

      // 点击默认头像 → 打开待机召唤兽面板（若有），供玩家切换为参战
      const idlePet = this.session.units.find((u) => u.kind === "pet" && u.idle);
      if (idlePet) {
        const hot = this.add.zone(px, py, 48, 56).setDepth(33).setInteractive({ useHandCursor: true });
      this.statusPanelObjects.push(hot);
        hot.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          pointer.event.stopPropagation();
          if (pointer.leftButtonDown()) this.openCharacterPanel(idlePet.unitId);
        });
      }
    }
  }

  private refreshStatusBars(): void {
    for (const unit of this.session.units) {
      const fills = this.statusBars.get(unit.unitId);
      if (!fills) continue;
      const vitals = unitVitals(this.session, unit.unitId);
      const values = [
        { pct: Math.min(1, unit.exp / expToNext(unit.level)), color: 0x6fc47a, fill: fills.exp },
        { pct: vitals.maxHp > 0 ? vitals.hp / vitals.maxHp : 0, color: 0xd35a4a, fill: fills.hp },
        { pct: vitals.maxMp > 0 ? vitals.mp / vitals.maxMp : 0, color: 0x5a9ad3, fill: fills.mp },
      ];
      values.forEach((bar, index) => {
        bar.fill.clear();
        bar.fill.fillStyle(bar.color, 0.98);
        bar.fill.fillRect(26, -18 + index * 12, 84 * bar.pct, 12);
      });
    }
  }

  private buildUi(): void {
    // 左上角地图名牌：固定显示"长安城"（大话2式深色底条 + 金色宋体地名）
    const mapTag = this.add.container(4, 4).setDepth(32);
    const tagBg = this.add.graphics();
    tagBg.fillStyle(0xfff6dc, 0.94);
    tagBg.fillRoundedRect(0, 0, 96, 26, 4);
    tagBg.lineStyle(1, 0xc9963c, 0.9);
    tagBg.strokeRoundedRect(0.5, 0.5, 95, 25, 4);
    const tagText = this.add.text(10, 13, "长安城", {
      fontFamily: SERIF, fontSize: "14px", color: "#6b4426",
    }).setOrigin(0, 0.5);
    mapTag.add([tagBg, tagText]);

    // const chapter = CHAPTERS[this.chapterIndex];

    // const eyebrow = this.add
    //   .text(96, 82, "第 一 卷", {
    //     fontFamily: SERIF,
    //     fontSize: "11px",
    //     letterSpacing: 3,
    //     color: "#7d8fa6",
    //   })
    //   .setDepth(31);
    // this.queue(eyebrow, 260, 0.95);

    // const title = this.add
    //   .text(94, 98, chapter.title.replace(/^第.+?章 · /, ""), {
    //     fontFamily: SERIF,
    //     fontSize: "34px",
    //     fontStyle: "bold",
    //     color: "#f0e3bc",
    //   })
    //   .setDepth(31);
    // this.queue(title, 300, 1);

    // const sub = this.add
    //   .text(98, 148, `${chapter.subtitle} · 共 ${chapter.levels.length} 关`, {
    //     fontFamily: SERIF,
    //     fontSize: "12px",
    //     color: "#6f83a2",
    //   })
    //   .setDepth(31);
    // this.queue(sub, 360, 0.9);

    // const seal = makeSealTag(this, 268, 120, "试炼", 31);
    // seal.setScale(1.8);
    // this.queue(seal as unknown as Fadeable, 420, 1);
    // this.tweens.add({ targets: seal, scale: 1, duration: 380, delay: 460, ease: "Back.easeOut" });

    this.buildStatusPanels(true);

    // 操作
    const back = makeInkButton(this, MAP.x + MAP.w - 26, ROW_Y, "回标题", () => this.leave(), {
      align: "right",
      width: 64,
    });
    this.queue(back.container, 760, 1);

    // 多章节翻页（当前仅 1 章时不显示）
    if (CHAPTERS.length > 1) this.buildChapterSwitch();

    // 底部聊天栏：频道标签 + 真实输入框
    this.buildChatBar();

    paintSoftVignette(this, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0.16, 29);
  }

  /** 底部聊天栏：仿大话2 的“当前”频道 + 真实输入框 */
  private buildChatBar(): void {
    const bandTop = CHAT_BAR_TOP; // 底栏米色带顶部（保持满铺到底边 540）
    const y = CHAT_BAR_MID_Y; // 操作元素中线，位于底栏正中，上下居中

    // 底栏深色横条
    const band = this.add.graphics().setDepth(30);
    band.fillStyle(0xfff2d2, 0.96);
    band.fillRect(0, bandTop, LOGICAL_WIDTH, LOGICAL_HEIGHT - bandTop);
    band.lineStyle(1, 0xc9963c, 0.55);
    band.lineBetween(0, bandTop, LOGICAL_WIDTH, bandTop);

    // “当前”频道标签：与输入框同款底色/边框，视觉上严丝合缝
    const tag = this.add.graphics().setDepth(31);
    tag.fillStyle(0xf6e0ae, 1);
    tag.fillRoundedRect(12, y - CHAT_TAG_H / 2, 56, CHAT_TAG_H, 3);
    tag.lineStyle(1, 0xc9963c, 0.95);
    tag.strokeRoundedRect(12.5, y - CHAT_TAG_H / 2 + 0.5, 55, CHAT_TAG_H - 1, 3);
    this.add.text(40, y, "当前", {
      fontFamily: SERIF, fontSize: "13px", color: "#6b4426",
    }).setOrigin(0.5).setDepth(32);

    // 真实输入框：原生 HTML input，位置由 syncChatInputPos 按 canvas 缩放实时同步
    const input = document.getElementById("chat-input") as HTMLInputElement | null;
    if (input) {
      this.chatInput = input;
      window.addEventListener("resize", this.handleWindowResize);
      window.addEventListener(QUALITY_CHANGE_EVENT, this.handleWindowResize);
      input.style.display = "block";
      this.syncChatInputPos();
      // 回车发送：用公共 toast 显示发言
      input.onkeydown = (e: KeyboardEvent) => {
        if (e.key === "Enter") {
          const msg = input.value.trim();
          if (msg) {
            showToast(this, msg, { width: Math.max(200, msg.length * 15 + 48), duration: 1800 });
            input.value = "";
          }
          input.blur();
        }
      };
    }
    // 底栏右侧功能按钮：仿大话2「物品 / 系统」入口，靠画布右缘排列
    this.buildBarButtons(y);

    // 场景被暂停/休眠（切到其他场景）时隐藏输入框，恢复时再显示
    this.events.on(Phaser.Scenes.Events.PAUSE, () => {
      if (this.chatInput) this.chatInput.style.display = "none";
    });
    this.events.on(Phaser.Scenes.Events.SLEEP, () => {
      if (this.chatInput) this.chatInput.style.display = "none";
    });
    this.events.on(Phaser.Scenes.Events.RESUME, () => {
      if (this.chatInput) this.chatInput.style.display = "block";
    });
    this.events.on(Phaser.Scenes.Events.WAKE, () => {
      if (this.chatInput) this.chatInput.style.display = "block";
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      const panels = [...this.characterPanels.values()];
      this.characterPanels.clear();
      panels.forEach((panel) => panel.destroy());
      this.unsubscribeSession?.();
      this.unsubscribeSession = null;
      this.events.off(PET_IDLE_CHANGED, this.refreshStatusPanels, this);
      this.statusPanelObjects = [];
      this.statusBars.clear();
      window.removeEventListener("resize", this.handleWindowResize);
      window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleWindowResize);
      this.game.canvas.removeEventListener("contextmenu", this.preventContextMenu);
      if (this.chatInput) {
        this.chatInput.style.display = "none";
        this.chatInput.onkeydown = null;
        this.chatInput = null;
      }
    });
  }

  /**
   * 底栏右侧功能按钮：仿大话2 客户端底栏的「物品 / 系统」入口。
   * 道具 → 打开物品栏；设置 → 打开音量设置（音乐/音效/静音）。
   * 按钮紧贴画布右缘，与左侧聊天输入框同处一条底栏。
   */
  private buildBarButtons(y: number): void {
    const rightEdge = LOGICAL_WIDTH - 12;
    const gap = 10;
    const btnW = 52;
    const btnH = CHAT_TAG_H;

    const makeButton = (label: string, cx: number, onClick: () => void): void => {
      const x0 = cx - btnW / 2;
      const y0 = y - btnH / 2;
      const g = this.add.graphics().setDepth(32);
      const paint = (hover: boolean): void => {
        g.clear();
        g.fillStyle(hover ? 0xf6d68a : 0xfff6dc, 1);
        g.fillRoundedRect(x0, y0, btnW, btnH, 3);
        g.lineStyle(1, hover ? 0xb8862e : 0xc9963c, 1);
        g.strokeRoundedRect(x0 + 0.5, y0 + 0.5, btnW - 1, btnH - 1, 3);
      };
      paint(false);
      this.add.text(cx, y, label, {
        fontFamily: SERIF, fontSize: "13px", color: "#6b4426",
      }).setOrigin(0.5).setDepth(33);
      const zone = this.add.zone(cx, y, btnW, btnH)
        .setInteractive({ useHandCursor: true }).setDepth(34);
      zone.on("pointerover", () => paint(true));
      zone.on("pointerout", () => paint(false));
      zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        onClick();
      });
    };

    // 从右往左排列：设置贴右缘，道具在其左侧
    makeButton("设置", rightEdge - btnW / 2, () => openSettings(this));
    makeButton("道具", rightEdge - btnW / 2 - btnW - gap, () => equipmentUI.toggle(this.game));
  }

  private openCharacterPanel(unitId: string): void {
    const existing = this.characterPanels.get(unitId);
    if (existing) {
      existing.bringToFront();
      return;
    }
    const panel = openCharacterPanelInk(this, this.session, unitId, () => {
      this.characterPanels.delete(unitId);
    });
    this.characterPanels.set(unitId, panel);
  }

  /**
   * 把原生输入框同步到画布坐标系：canvas 用 FIT 缩放并居中，
   * 游戏内 (69, CHAT_INPUT_TOP) 需按 canvas 实际缩放/偏移换算成 CSS 位置，窗口变化时跟随。
   */
  private syncChatInputPos(): void {
    const input = this.chatInput;
    if (!input) return;
    const canvas = this.game.canvas;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / LOGICAL_WIDTH;
    const scaleY = rect.height / LOGICAL_HEIGHT;
    const host = canvas.parentElement?.getBoundingClientRect();
    const hostLeft = host?.left ?? 0;
    const hostTop = host?.top ?? 0;
    // 游戏坐标：紧贴"当前"标签右侧(x=69)、同高起点(CHAT_INPUT_TOP)、宽360高 CHAT_TAG_H
    // 画布在 offsetParent(game-container) 内居中留黑边，需加上画布自身偏移
    input.style.left = `${(rect.left - hostLeft) + 69 * scaleX}px`;
    input.style.top = `${(rect.top - hostTop) + CHAT_INPUT_TOP * scaleY}px`;
    input.style.width = `${360 * scaleX}px`;
    input.style.height = `${CHAT_TAG_H * scaleY}px`;
    input.style.fontSize = `${13 * scaleX}px`;
  }

  /** 窗口或 FIT 画布尺寸变化时同步输入框位置 */
  private buildChapterSwitch(): void {
    const x = 520;
    const y = 92;
    const prev = this.add
      .text(x - 10, y, "‹", { fontFamily: SERIF, fontSize: "20px", color: "#8fa6c0" })
      .setOrigin(0.5)
      .setDepth(31)
      .setInteractive({ useHandCursor: this.chapterIndex > 0 });
    const next = this.add
      .text(x + 160, y, "›", { fontFamily: SERIF, fontSize: "20px", color: "#8fa6c0" })
      .setOrigin(0.5)
      .setDepth(31)
      .setInteractive({ useHandCursor: this.chapterIndex < CHAPTERS.length - 1 });
    const name = this.add
      .text(x + 75, y, CHAPTERS[this.chapterIndex].title, {
        fontFamily: SERIF,
        fontSize: "13px",
        color: "#8fa6c0",
      })
      .setOrigin(0.5)
      .setDepth(31);
    const switchTo = (i: number): void => {
      if (i < 0 || i >= CHAPTERS.length || this.leaving) return;
      this.chapterIndex = i;
      if (!sessionService.setChapter(CHAPTERS[i].id)) return;
      this.leaving = true;
      this.cameras.main.fadeOut(240, 4, 6, 13);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.restart({});
      });
    };
    prev.on("pointerdown", () => switchTo(this.chapterIndex - 1));
    next.on("pointerdown", () => switchTo(this.chapterIndex + 1));
    this.queue(prev, 640, 0.9);
    this.queue(next, 640, 0.9);
    this.queue(name, 640, 0.9);
  }

  /* ---------------- 展开编排 ---------------- */

  private queue(obj: Fadeable, delay: number, alpha: number): void {
    if (this.reduced) {
      obj.setAlpha(alpha);
      return;
    }
    obj.setAlpha(0);
    this.pending.push({ obj, delay, alpha });
  }

  private playReveal(): void {
    if (this.reduced) return;
    for (const p of this.pending) {
      this.tweens.add({
        targets: p.obj,
        alpha: p.alpha,
        delay: 320 + p.delay,
        duration: 560,
        ease: "Sine.easeOut",
      });
    }
  }

  /* ---------------- 交互 ---------------- */

  private enterLevel(level: LevelDef, view?: NodeView): void {
    if (this.leaving) return;
    this.leaving = true;
    // 进入关卡时禁用所有节点交互，避免退场动画期间重复点击
    for (const n of this.nodes) n.view.zone.disableInteractive();
    audio.play("page");
    this.cameras.main.flash(110, 236, 220, 170);
    if (view) {
      this.tweens.add({
        targets: view.container,
        scale: 1.35,
        alpha: 0.6,
        duration: 260,
        ease: "Cubic.easeIn",
      });
    }
    this.time.delayedCall(180, () => {
      this.cameras.main.fadeOut(360, 4, 6, 13);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        // 点击关卡直接进入战斗，不再播放战前对话
        this.scene.start("Battle", { levelId: level.id });
      });
    });
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    audio.play("page");
    this.cameras.main.fadeOut(360, 4, 6, 13);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start("Title");
    });
  }
}
