import Phaser from "phaser";
import { createInitialSession, sessionHero, sessionProvider, validateSession } from "../state/session";
import { listRoles, saveUserSession, type RoleSummary } from "../state/sessionStore";
import { getAccountId, getCurrentRoleId, nextRoleId, setCurrentRoleId } from "../state/roleStore";
import { audio } from "../audio/AudioManager";
import { currentDensity, LOGICAL_HEIGHT, LOGICAL_WIDTH, QUALITY_CHANGE_EVENT } from "../render/quality";
import { openSettings } from "./SettingsPanel";
import { paintRidge } from "../render/painterly";
import {
  CLASSES, heroRaceOf, heroUnitById, heroUnitsForRace,
  type HeroRace,
} from "../data/units";
import { unitTexKey, unitAvatarKey } from "../render/standee";
import { SERIF } from "../ui/theme";
import { spellCategorySummary } from "../data/skills";
import {
  ensureTitleTextures,
  makeSeal,
  paintCloudSea,
  paintGate,
  paintLightShafts,
  paintMoonCluster,
  paintPine,
  paintSoftVignette,
  paintStarfield,
  paintTitleSky,
  scheduleShootingStars,
  spawnFireflies,
  spawnPetals,
  verticalPoem,
} from "../render/titleArt";

const MOON = { x: 706, y: 112, r: 50 };
const HERO = { x: 724, feetY: 512, height: 344 };
const HERO_RACES: readonly HeroRace[] = ["human", "mo", "xian"];

const NAME_INPUT = { x: 152, y: 391, width: 220, height: 32 };
const HERO_SURNAMES = [
  "云", "玄", "清", "凌", "叶", "沈", "顾", "苏", "白", "楚",
  "萧", "林", "江", "陆", "秦", "谢", "温", "夜", "月", "星",
] as const;
const HERO_GIVEN_NAMES = [
  "清尘", "云舒", "无涯", "惊鸿", "凌霄", "望舒", "疏影", "青霜",
  "承夜", "栖霞", "照雪", "长歌", "明川", "若竹", "秋水", "星遥",
  "御风", "听澜", "知微", "念初", "子墨", "安然", "景行", "怀瑾",
] as const;

function randomHeroName(current: string): string {
  let name = current;
  while (name === current) {
    const surname = HERO_SURNAMES[Math.floor(Math.random() * HERO_SURNAMES.length)];
    const given = HERO_GIVEN_NAMES[Math.floor(Math.random() * HERO_GIVEN_NAMES.length)];
    name = `${surname}${given}`;
  }
  return name;
}

export class TitleScene extends Phaser.Scene {
  private leaving = false;
  private reduced = false;
  private selectedRace: HeroRace = "xian";
  private selectedUnitId = "xuanjiane";
  private heroNameInput: HTMLInputElement | null = null;
  private readonly handleWindowResize = (): void => this.syncNameInputPos();
  private heroLayer: Phaser.GameObjects.Container | null = null;
  private heroTweens: Phaser.Tweens.Tween[] = [];
  private enterError: Phaser.GameObjects.Text | null = null;
  /** 官方风格面板容器：首页角色列表 / 创建角色二选一，非空表示正在显示 */
  private rolePanel: Phaser.GameObjects.Container | null = null;
  private creatingRole = false;
  private roleListPending: Promise<void> | null = null;
  /** 创建页状态：选中的职业/角色由 selectedRace/selectedUnitId 承载 */
  private roleList: RoleSummary[] = [];
  /** 姓名输入框当前锚点（首页隐藏，创建页显示） */
  private nameInputAnchor = { ...NAME_INPUT };
  /** 创建页描述刷新回调（头像切换时更新职业/法术描述） */
  private refreshCreateDesc: (() => void) | null = null;

  constructor() {
    super("Title");
  }

  create(): void {
    const w = LOGICAL_WIDTH, h = LOGICAL_HEIGHT;
    this.cameras.main.setOrigin(0, 0).setZoom(currentDensity()).setScroll(0, 0);
    this.leaving = false;
    const initialSession = sessionProvider.start();
    this.selectedRace = heroRaceOf(initialSession);
    this.selectedUnitId = sessionHero(initialSession).id;
    this.heroNameInput = null;
    this.heroLayer = null;
    this.heroTweens = [];
    this.enterError = null;
    this.rolePanel = null;
    this.creatingRole = false;
    this.roleList = [];
    this.refreshCreateDesc = null;
    this.nameInputAnchor = { ...NAME_INPUT };
    this.reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    audio.ensure();
    audio.playBgm("calm");
    audio.bindScene(this, { hover: true });
    ensureTitleTextures(this);
    this.cameras.main.fadeIn(800, 4, 6, 13);

    // ---------- 天幕 ----------
    const sky = paintTitleSky(this, w, h);
    sky.setAlpha(0);
    this.tweens.add({ targets: sky, alpha: 1, duration: 900, ease: "Sine.easeOut" });

    paintStarfield(this, { w, h, count: 92, maxY: h * 0.55 });
    paintMoonCluster(this, MOON.x, MOON.y, MOON.r, this.reduced);

    // ---------- 山峦（空气透视 + 轮廓光） ----------
    const far = this.add.graphics().setDepth(5);
    paintRidge(far, w, h, {
      baseY: h * 0.575, amp: 32, color: 0x111c30, seed: 11, freq1: 0.008, freq2: 0.004,
      rim: 0x9db2cc, rimAlpha: 0.22, haze: 0.22, jagged: 0.32,
    });
    paintRidge(far, w, h, {
      baseY: h * 0.645, amp: 46, color: 0x0c1626, seed: 22, freq1: 0.011, freq2: 0.005,
      rim: 0x9db2cc, rimAlpha: 0.1, haze: 0.12, jagged: 0.45,
    });

    const mid = this.add.graphics().setDepth(6);
    paintRidge(mid, w, h, {
      baseY: h * 0.722, amp: 38, color: 0x081120, seed: 33, freq1: 0.013, freq2: 0.006,
      rim: 0x8fa3bd, rimAlpha: 0.14, haze: 0.12, jagged: 0.3,
    });
    paintGate(this, 514, h * 0.875, 1.0, 0x081120, 6);

    const near = this.add.graphics().setDepth(8);
    paintRidge(near, w, h, {
      baseY: h * 0.86, amp: 24, color: 0x04070d, seed: 44, freq1: 0.017, freq2: 0.008,
      jagged: 0.22,
    });

    // ---------- 云海 + 月光 ----------
    paintLightShafts(this, MOON.x, MOON.y, 12, this.reduced);
    paintCloudSea(this, w, h, 9);

    if (!this.reduced) scheduleShootingStars(this, { w, h, depth: 2 });

    // ---------- 主角（右侧逆光） ----------
    this.buildHero();

    // ---------- 前景框景 ----------
    paintPine(this, -52, -58, 0.74, 30);

    spawnPetals(this, { w, h, count: this.reduced ? 0 : 12, depth: 20, seed: 303 });
    if (!this.reduced) spawnFireflies(this, { x: HERO.x, y: 392, r: 132, count: 14, depth: 21 });

    this.add
      .image(240, 528, "t_mist")
      .setDisplaySize(620, 120)
      .setTint(0x9fb6c9)
      .setAlpha(0.14)
      .setDepth(22);

    paintSoftVignette(this, w, h, 0.82, 40);

    // ---------- UI ----------
    this.buildUi();

    // ---------- 极慢推镜 ----------
    if (!this.reduced) {
      const push = { zoom: 1.035 };
      const applyPush = (): void => {
        this.cameras.main.setZoom(push.zoom * currentDensity());
        this.cameras.main.setScroll(
          (w / 2) * (push.zoom - 1) / push.zoom,
          (h / 2) * (push.zoom - 1) / push.zoom,
        );
      };
      applyPush();
      this.tweens.add({
        targets: push,
        zoom: 1.0,
        duration: 26000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
        onUpdate: applyPush,
      });
    }

    if (!this.reduced) {
      this.time.delayedCall(900, () => audio.play("chime"));
    }
  }

  private buildHero(): void {
    for (const tween of this.heroTweens) tween.remove();
    this.heroTweens = [];
    this.heroLayer?.destroy(true);
    this.heroLayer = null;

    const layer = this.add.container(0, 0).setDepth(13);
    this.heroLayer = layer;
    const addHeroTween = (
      config: Phaser.Types.Tweens.TweenBuilderConfig,
    ): Phaser.Tweens.Tween => {
      const tween = this.tweens.add(config);
      this.heroTweens.push(tween);
      return tween;
    };

    const { x, feetY, height } = HERO;
    const unit = heroUnitById(this.selectedUnitId) ?? heroUnitsForRace(this.selectedRace)[0];
    const heroColor = CLASSES[unit.classId!].color;
    const key = unitTexKey(unit.id);
    const source = this.textures.exists(key) ? this.textures.get(key).getSourceImage() : null;
    const width = source
      ? height * (source.width / source.height)
      : height * 0.55;

    // 身后光晕
    const halo = this.add
      .image(x + 6, feetY - height * 0.52, "t_halo")
      .setScale((height * 1.1) / 128, (height * 1.25) / 128)
      .setTint(heroColor)
      .setAlpha(0.22)
      .setBlendMode(Phaser.BlendModes.ADD);
    layer.add(halo);
    if (!this.reduced) {
      addHeroTween({
        targets: halo,
        alpha: 0.14,
        duration: 4200,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }

    // 地面投影
    layer.add(this.add.ellipse(x, feetY + 2, width * 0.58, 22, 0x010308, 0.55));

    if (!source) {
      layer.add(this.add.ellipse(x, feetY - height * 0.4, width * 0.5, height * 0.55, 0x0c1420, 1));
      return;
    }

    // 逆光剪影（比本体略大，作为轮廓光）
    layer.add(this.add
      .image(x, feetY, key)
      .setOrigin(0.5, 1)
      .setDisplaySize(width * 1.03, height * 1.015)
      .setTint(0xffd79c)
      .setAlpha(0.1)
      .setBlendMode(Phaser.BlendModes.ADD));

    const hero = this.add
      .image(x, feetY, key)
      .setOrigin(0.5, 1)
      .setDisplaySize(width, height)
      .setTint(0xc6d4e4);
    layer.add(hero);
    hero.setAlpha(0);
    hero.x += 18;
    addHeroTween({
      targets: hero,
      alpha: 1,
      x,
      duration: 950,
      delay: 280,
      ease: "Cubic.easeOut",
    });
    if (!this.reduced) {
      addHeroTween({
        targets: hero,
        scaleY: hero.scaleY * 1.008,
        scaleX: hero.scaleX * 0.997,
        duration: 3400,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }

    // 剑锋寒光
    const glint = this.add
      .image(x + width * 0.3, feetY - height * 0.62, "t_halo")
      .setScale(0.11)
      .setTint(0xfff3cf)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    layer.add(glint);
    if (!this.reduced) {
      addHeroTween({
        targets: glint,
        alpha: 0.85,
        duration: 180,
        yoyo: true,
        hold: 120,
        repeat: -1,
        repeatDelay: 4200,
        ease: "Sine.easeOut",
      });
    }

    // 脚边流雾
    layer.add(this.add
      .image(x, feetY - 2, "t_mist")
      .setDisplaySize(width * 1.25, 58)
      .setTint(0xb9cfdf)
      .setAlpha(0.22));
  }

  private buildUi(): void {
    const w = LOGICAL_WIDTH;

    // 小标题
    const eyebrow = this.add
      .text(152, 116, "第 一 卷 · 青 云 初 试", {
        fontFamily: SERIF,
        fontSize: "13px",
        color: "#647a95",
      })
      .setOrigin(0, 0.5)
      .setAlpha(0)
      .setDepth(50);
    this.tweens.add({ targets: eyebrow, alpha: 0.85, duration: 700, delay: 900 });

    // 主标题（柔和金色底光 + 深色投影 + 实字）
    const glow = this.add
      .image(262, 190, "t_halo")
      .setScale(3.4, 1.15)
      .setTint(0xd9b872)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(48);
    this.tweens.add({ targets: glow, alpha: 0.14, duration: 900, delay: 460 });
    const back = this.add
      .text(154, 189, "仙途", {
        fontFamily: SERIF,
        fontSize: "96px",
        fontStyle: "bold",
        color: "#2a2114",
      })
      .setOrigin(0, 0.5)
      .setAlpha(0)
      .setDepth(49);
    const front = this.add
      .text(152, 186, "仙途", {
        fontFamily: SERIF,
        fontSize: "96px",
        fontStyle: "bold",
        color: "#f6ebcc",
        stroke: "#241c10",
        strokeThickness: 1.5,
      })
      .setOrigin(0, 0.5)
      .setAlpha(0)
      .setDepth(50);
    for (const [i, t] of [back, front].entries()) {
      t.y += 12;
      this.tweens.add({
        targets: t,
        alpha: 1,
        y: 186,
        duration: 780,
        delay: 480 + i * 60,
        ease: "Cubic.easeOut",
      });
    }

    // 副标题
    const sub = this.add
      .text(154, 262, "云 海 千 峰   ·   一 剑 问 道", {
        fontFamily: SERIF,
        fontSize: "16px",
        color: "#93a9c4",
      })
      .setOrigin(0, 0.5)
      .setAlpha(0)
      .setDepth(50);
    this.tweens.add({ targets: sub, alpha: 0.95, duration: 800, delay: 860 });

    // 印章
    const seal = makeSeal(this, 444, 252, 51);
    seal.setAlpha(0).setScale(1.7);
    this.tweens.add({
      targets: seal,
      alpha: 1,
      scale: 1,
      duration: 420,
      delay: 1180,
      ease: "Back.easeOut",
    });

    // 竖排诗句
    const poem = verticalPoem(this, w - 40, 150, "一剑破云开", {
      size: 16,
      gap: 29,
      color: "#7f93ac",
      depth: 50,
    });
    poem.forEach((t, i) => {
      this.tweens.add({
        targets: t,
        alpha: 0.72,
        duration: 700,
        delay: 1050 + i * 90,
        ease: "Sine.easeOut",
      });
    });

    // 角色选择 UI 由官方风格面板承载：有角色→首页列表，无角色/新建→创建页。
    // 面板在 tryShowRoleList() 拿到数据后构建，见 buildHomePanel / buildCreatePanel。

    this.enterError = this.add
      .text(152, 482, "", {
        fontFamily: SERIF,
        fontSize: "12px",
        color: "#e39b8f",
        wordWrap: { width: 400 },
        lineSpacing: 3,
      })
      .setOrigin(0, 0.5)
      .setAlpha(0)
      .setDepth(52);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("resize", this.handleWindowResize);
      window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleWindowResize);
      if (this.heroNameInput) {
        this.heroNameInput.style.display = "none";
        this.heroNameInput.oninput = null;
        this.heroNameInput.onkeydown = null;
        this.heroNameInput = null;
      }
    });

    // 底部
    this.add
      .text(28, 514, "v0.1 · 一卷仙途", { fontSize: "11px", color: "#41506a" })
      .setOrigin(0, 0.5)
      .setAlpha(0.65)
      .setDepth(50);

    const sound = this.add
      .text(w - 28, 514, "⚙ 设置 · 音量", {
        fontFamily: SERIF,
        fontSize: "12px",
        color: "#6d8299",
      })
      .setOrigin(1, 0.5)
      .setAlpha(0.8)
      .setDepth(51)
      .setInteractive({ useHandCursor: true });
    sound.on("pointerover", () => sound.setColor("#e8d9a0"));
    sound.on("pointerout", () => sound.setColor("#6d8299"));
    sound.on("pointerdown", () => {
      this.heroNameInput?.blur();
      openSettings(this);
    });

    // 角色列表：接口可用时叠加浮层，列出账号下所有角色供切换/新建
    this.roleListPending = this.tryShowRoleList();
  }

  /** 拉取角色列表：有角色显示官方首页列表，无角色直接进入官方创建页 */
  private async tryShowRoleList(): Promise<void> {
    let roles: RoleSummary[];
    try {
      roles = await listRoles(getAccountId());
    } catch {
      // 接口不可用时降级为创建页，保证仍可建档
      this.creatingRole = true;
      this.buildCreatePanel();
      return;
    }
    if (this.leaving) return;
    this.roleList = roles;
    if (roles.length === 0) {
      this.creatingRole = true;
      this.buildCreatePanel();
      return;
    }
    // 记住当前角色对应的主角，供首页立绘/头像使用
    const remembered = getCurrentRoleId();
    const active = roles.find((r) => r.roleId === remembered) ?? roles[0];
    if (active.heroUnitId && heroUnitById(active.heroUnitId)) {
      this.selectedUnitId = active.heroUnitId;
      this.selectedRace = heroUnitById(active.heroUnitId)!.heroRace ?? "xian";
    }
    this.buildHomePanel(roles);
  }

  /** 销毁当前面板与姓名 DOM 输入框 */
  private clearPanel(): void {
    this.rolePanel?.destroy(true);
    this.rolePanel = null;
    if (this.heroNameInput) this.heroNameInput.style.display = "none";
  }

  /** 统一的面板底色：深墨绿石碑 + 双层金框 + 四角卷云纹 */
  private ornatePanel(panel: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics();
    g.fillStyle(0x0a1f1a, 0.97);
    g.fillRect(x, y, w, h);
    g.fillStyle(0x103328, 0.5);
    g.fillRect(x + 3, y + 3, w - 6, h * 0.5);
    g.lineStyle(2, 0xb8913f, 0.95);
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    g.lineStyle(1, 0xe8cf8a, 0.7);
    g.strokeRect(x + 6, y + 6, w - 12, h - 12);
    g.lineStyle(1, 0x8a6b2f, 0.55);
    g.strokeRect(x + 10, y + 10, w - 20, h - 20);
    const curl = (cx: number, cy: number, sx: number, sy: number): void => {
      g.lineStyle(1.5, 0xd9b65e, 0.85);
      g.beginPath();
      g.arc(cx, cy, 9, 0, Math.PI * 1.5, sx < 0);
      g.strokePath();
      g.fillStyle(0xe8cf8a, 0.8);
      g.fillCircle(cx + sx * 9, cy + sy * 2, 2);
    };
    curl(x + 13, y + 13, 1, 1);
    curl(x + w - 13, y + 13, -1, 1);
    curl(x + 13, y + h - 13, 1, -1);
    curl(x + w - 13, y + h - 13, -1, -1);
    panel.add(g);
  }

  /** 金边石碑按钮 */
  private ornateButton(
    panel: Phaser.GameObjects.Container,
    cx: number, cy: number, w: number, label: string, primary: boolean,
  ): Phaser.GameObjects.Zone {
    const h = 32;
    const g = this.add.graphics();
    const paint = (hover: boolean): void => {
      g.clear();
      g.fillStyle(primary ? (hover ? 0x2c4d39 : 0x1c3a2e) : (hover ? 0x1c3229 : 0x10241f), 0.98);
      g.fillRect(cx - w / 2, cy - h / 2, w, h);
      g.lineStyle(1.6, primary ? 0xe8cf8a : 0xb8913f, 0.95);
      g.strokeRect(cx - w / 2, cy - h / 2, w, h);
      g.lineStyle(1, primary ? 0xb8913f : 0x7a5f2a, 0.7);
      g.strokeRect(cx - w / 2 + 3, cy - h / 2 + 3, w - 6, h - 6);
    };
    paint(false);
    const text = this.add.text(cx, cy, label, {
      fontFamily: SERIF, fontSize: "15px",
      color: primary ? "#f6e2a8" : "#d9c58a",
    }).setOrigin(0.5);
    const zone = this.add.zone(cx, cy, w, h).setInteractive({ useHandCursor: true });
    zone.on("pointerover", () => { paint(true); text.setColor("#fff3cf"); audio.play("hover"); });
    zone.on("pointerout", () => { paint(false); text.setColor(primary ? "#f6e2a8" : "#d9c58a"); });
    panel.add([g, text, zone]);
    return zone;
  }

  /** 官方图1风格：有角色时的首页列表面板 */
  private buildHomePanel(roles: RoleSummary[]): void {
    this.clearPanel();
    const panel = this.add.container(0, 0).setDepth(64);
    this.rolePanel = panel;

    const PX = 78, PY = 118, PW = 400, PH = 388;
    // 遮罩：盖住底层氛围文字，避免透出
    const veil = this.add.graphics();
    veil.fillStyle(0x050d14, 0.82);
    veil.fillRect(52, 100, 452, 420);
    panel.add(veil);
    this.ornatePanel(panel, PX, PY, PW, PH);

    // 顶部卷云装饰 + 标题
    const crown = this.add.image(PX + PW / 2, PY + 10, "t_halo")
      .setScale(2.4, 0.5).setTint(0xd9b65e).setAlpha(0.25).setBlendMode(Phaser.BlendModes.ADD);
    panel.add(crown);
    panel.add(this.add.text(PX + PW / 2, PY + 34, "选 择 角 色", {
      fontFamily: SERIF, fontSize: "21px", color: "#e8cf8a",
      shadow: { offsetX: 0, offsetY: 1, color: "#3a2a10", blur: 2, fill: true },
    }).setOrigin(0.5));
    const sep = this.add.graphics();
    sep.lineStyle(1, 0xb8913f, 0.7);
    sep.lineBetween(PX + 24, PY + 52, PX + PW - 24, PY + 52);
    panel.add(sep);

    const current = getCurrentRoleId();
    const activeRole = roles.find((r) => r.roleId === current) ?? roles[0];

    // 当前角色详情区（仿官方图1：左侧 等级/性别/种族 信息栏，右侧大头像）
    const infoTop = PY + 62;
    const infoH = 88;
    const infoG = this.add.graphics();
    infoG.fillStyle(0x0c201b, 0.8);
    infoG.fillRect(PX + 18, infoTop, PW - 36, infoH);
    infoG.lineStyle(1, 0x9a7c3c, 0.7);
    infoG.strokeRect(PX + 18, infoTop, PW - 36, infoH);
    panel.add(infoG);
    const activeRace = activeRole.heroUnitId ? heroUnitById(activeRole.heroUnitId)?.heroRace : undefined;
    const activeUnit = activeRole.heroUnitId ? heroUnitById(activeRole.heroUnitId) : undefined;
    const raceLabel = activeRace === "human" ? "人族" : activeRace === "mo" ? "魔族" : activeRace === "xian" ? "仙族" : "—";
    const genderLabel = activeUnit?.gender === "male" ? "男" : activeUnit?.gender === "female" ? "女" : "—";
    const infoRows: Array<[string, string]> = [
      ["等 级", `Lv.${activeRole.level}`],
      ["性 别", genderLabel],
      ["种 族", raceLabel],
    ];
    infoRows.forEach(([label, value], i) => {
      const ry = infoTop + 16 + i * 24;
      panel.add(this.add.text(PX + 30, ry, label, {
        fontFamily: SERIF, fontSize: "12px", color: "#8fa399",
      }).setOrigin(0, 0.5));
      const vf = this.add.graphics();
      vf.fillStyle(0x071410, 0.9);
      vf.fillRect(PX + 82, ry - 11, 108, 21);
      vf.lineStyle(1, 0xb8913f, 0.75);
      vf.strokeRect(PX + 82, ry - 11, 108, 21);
      panel.add(vf);
      panel.add(this.add.text(PX + 136, ry, value, {
        fontFamily: SERIF, fontSize: "12px", color: "#f0dfae",
      }).setOrigin(0.5));
    });
    // 大头像（右上）
    const bigBox = 76;
    const ax = PX + PW - 30 - bigBox / 2;
    const ay = infoTop + infoH / 2;
    const bigAvatarKey = activeRole.heroUnitId ? unitAvatarKey(activeRole.heroUnitId) : null;
    if (bigAvatarKey && this.textures.exists(bigAvatarKey)) {
      panel.add(this.add.image(ax, ay, bigAvatarKey).setDisplaySize(bigBox, bigBox));
    }
    const avatarFrame = this.add.graphics();
    avatarFrame.lineStyle(2, 0xc9a55e, 0.9);
    avatarFrame.strokeRect(ax - bigBox / 2, ay - bigBox / 2, bigBox, bigBox);
    panel.add(avatarFrame);

    // 角色列表（可切换）
    const shown = roles.slice(0, 4);
    const rowH = 46;
    const rowX = PX + 18, rowW = PW - 36;
    const listTop = infoTop + infoH + 12;

    shown.forEach((role, index) => {
      const rowY = listTop + index * rowH;
      const isCurrent = role.roleId === current;
      const g = this.add.graphics();
      g.fillStyle(isCurrent ? 0x2b3a1c : 0x0c201b, isCurrent ? 0.94 : 0.78);
      g.fillRect(rowX, rowY, rowW, rowH - 5);
      g.lineStyle(isCurrent ? 2 : 1, isCurrent ? 0xe8cf8a : 0x9a7c3c, isCurrent ? 1 : 0.7);
      g.strokeRect(rowX, rowY, rowW, rowH - 5);
      panel.add(g);

      // 头像格（仿官方）：优先用角色头像纹理
      const box = 40;
      const avatarKey = role.heroUnitId ? unitAvatarKey(role.heroUnitId) : null;
      if (avatarKey && this.textures.exists(avatarKey)) {
        panel.add(this.add.image(rowX + 6 + box / 2, rowY + 3 + box / 2, avatarKey)
          .setDisplaySize(box, box));
      }
      const frame = this.add.graphics();
      frame.lineStyle(1, 0xc9a55e, 0.9);
      frame.strokeRect(rowX + 6, rowY + 3, box, box);
      panel.add(frame);

      const nameX = rowX + 54;
      panel.add(this.add.text(nameX, rowY + 5, role.heroName || "无名", {
        fontFamily: SERIF, fontSize: "15px",
        color: isCurrent ? "#f6e2a8" : "#e0d9c4",
      }));
      const race = role.heroUnitId ? heroUnitById(role.heroUnitId)?.heroRace : undefined;
      const raceLabel = race === "human" ? "人族" : race === "mo" ? "魔族" : race === "xian" ? "仙族" : "";
      const unitLabel = role.unitName || (role.heroUnitId ? heroUnitById(role.heroUnitId)?.name : "") || "";
      panel.add(this.add.text(nameX, rowY + 26,
        `${unitLabel ? unitLabel + " · " : ""}${raceLabel} · 等级 ${role.level} · 第${role.chapterId}章`, {
        fontFamily: SERIF, fontSize: "11px", color: "#9bb0a6",
      }));
      if (isCurrent) {
        panel.add(this.add.text(rowX + rowW - 10, rowY + 14, "现任", {
          fontFamily: SERIF, fontSize: "12px", color: "#e8cf8a",
        }).setOrigin(1, 0));
      }

      const zone = this.add.zone(rowX + rowW / 2, rowY + (rowH - 5) / 2, rowW, rowH - 5)
        .setInteractive({ useHandCursor: true });
      zone.on("pointerover", () => g.setAlpha(0.82));
      zone.on("pointerout", () => g.setAlpha(1));
      zone.on("pointerdown", () => {
        if (this.leaving) return;
        if (role.roleId === current) { this.enter(); return; }
        setCurrentRoleId(role.roleId);
        audio.play("stamp");
        location.reload();
      });
      panel.add(zone);
    });

    // 空槽位（官方多栏位风格）
    const emptyCount = Math.max(0, 4 - shown.length);
    for (let i = 0; i < emptyCount; i += 1) {
      const rowY = listTop + (shown.length + i) * rowH;
      const g = this.add.graphics();
      g.fillStyle(0x0a1c17, 0.35);
      g.fillRect(rowX, rowY, rowW, rowH - 5);
      g.lineStyle(1, 0x6b5528, 0.45);
      g.strokeRect(rowX, rowY, rowW, rowH - 5);
      panel.add(g);
    }
    if (roles.length > shown.length) {
      panel.add(this.add.text(PX + PW / 2, listTop + shown.length * rowH + 12,
        `另有 ${roles.length - shown.length} 个角色`, {
          fontFamily: SERIF, fontSize: "11px", color: "#8fa399",
        }).setOrigin(0.5));
    }

    // 底部三按钮：创建 / 取消 / 进入（仿官方）
    const btnY = PY + PH - 28;
    this.ornateButton(panel, PX + 80, btnY, 112, "创 建", false)
      .on("pointerdown", () => {
        if (this.leaving) return;
        audio.play("click");
        this.creatingRole = true;
        this.buildCreatePanel();
      });
    this.ornateButton(panel, PX + 200, btnY, 112, "取 消", false)
      .on("pointerdown", () => {
        if (this.leaving) return;
        audio.play("click");
        this.selectedRace = heroRaceOf(sessionProvider.start());
        this.selectedUnitId = sessionHero(sessionProvider.start()).id;
        this.buildHero();
        this.buildHomePanel(roles);
      });
    this.ornateButton(panel, PX + 320, btnY, 112, "进 入", true)
      .on("pointerdown", () => { if (!this.leaving) void this.enter(); });
  }

  /** 官方图2风格：创建角色页（三族分栏头像格 + 姓名 + 创建/取消） */
  private buildCreatePanel(): void {
    this.clearPanel();
    const panel = this.add.container(0, 0).setDepth(64);
    this.rolePanel = panel;

    const PX = 66, PY = 104, PW = 500, PH = 404;
    const veil = this.add.graphics();
    veil.fillStyle(0x050d14, 0.86);
    veil.fillRect(52, 96, 478, 428);
    panel.add(veil);
    this.ornatePanel(panel, PX, PY, PW, PH);

    panel.add(this.add.text(PX + PW / 2, PY + 26, "创 建 角 色", {
      fontFamily: SERIF, fontSize: "20px", color: "#e8cf8a",
      shadow: { offsetX: 0, offsetY: 1, color: "#3a2a10", blur: 2, fill: true },
    }).setOrigin(0.5));

    // 三族分栏：每族两列头像格
    const colW = PW / 3;
    const refreshCells: Array<() => void> = [];
    HERO_RACES.forEach((race, ri) => {
      const cx = PX + colW * ri + colW / 2;
      const color = CLASSES[heroUnitsForRace(race)[0].classId!].color;
      panel.add(this.add.text(cx, PY + 54, race === "human" ? "人 族" : race === "mo" ? "魔 族" : "仙 族", {
        fontFamily: SERIF, fontSize: "15px", color: "#e8cf8a",
      }).setOrigin(0.5));

      heroUnitsForRace(race).forEach((unit, gi) => {
        const ux = PX + colW * ri + colW / 2 + (gi === 0 ? -34 : 34);
        const uy = PY + 100;
        const bg = this.add.rectangle(ux, uy, 60, 66, color, 0.1).setStrokeStyle(1, color, 0.5);
        const avatarKey = unitAvatarKey(unit.id);
        if (this.textures.exists(avatarKey)) {
          panel.add(this.add.image(ux, uy - 3, avatarKey).setDisplaySize(52, 52));
        }
        const label = this.add.text(ux, uy + 25, unit.name, {
          fontFamily: SERIF, fontSize: "12px", color: "#b9c9dc",
        }).setOrigin(0.5);
        panel.add([bg, label]);
        const zone = this.add.zone(ux, uy, 60, 66).setInteractive({ useHandCursor: true });
        const refresh = (hovered = false): void => {
          const selected = this.selectedUnitId === unit.id;
          bg.setFillStyle(color, selected ? 0.28 : hovered ? 0.18 : 0.1)
            .setStrokeStyle(selected || hovered ? 2 : 1, color, selected || hovered ? 1 : 0.5);
          label.setColor(selected || hovered ? "#f6e2a8" : "#b9c9dc");
        };
        zone.on("pointerover", () => refresh(true));
        zone.on("pointerout", () => refresh());
        zone.on("pointerdown", () => {
          if (this.leaving) return;
          this.selectedRace = race;
          this.selectedUnitId = unit.id;
          this.enterError?.setText("").setAlpha(0);
          this.buildHero();
          refreshCells.forEach((fn) => fn());
          this.refreshCreateDesc?.();
          audio.play("hover");
        });
        refreshCells.push(refresh);
        panel.add(zone);
      });
    });
    refreshCells.forEach((fn) => fn());

    // 描述区（职业 · 角色名 · 法术流派）
    const descY = PY + 168;
    const sep = this.add.graphics();
    sep.lineStyle(1, 0xb8913f, 0.6);
    sep.lineBetween(PX + 20, descY - 8, PX + PW - 20, descY - 8);
    panel.add(sep);
    const desc = this.add.text(PX + 24, descY + 4, "", {
      fontFamily: SERIF, fontSize: "12px", color: "#c3d2c8", lineSpacing: 4,
      wordWrap: { width: PW - 48 },
    });
    panel.add(desc);
    const refreshDesc = (): void => {
      const unit = heroUnitById(this.selectedUnitId)!;
      const className = CLASSES[unit.classId!].name;
      desc.setText(`${className} · ${unit.name}\n${spellCategorySummary(unit.id)}`);
    };
    refreshDesc();
    // 描述随头像选择刷新
    this.refreshCreateDesc = refreshDesc;

    // 姓名输入 + 骰子
    const nameY = PY + 232;
    panel.add(this.add.text(PX + 28, nameY + 14, "姓 名", {
      fontFamily: SERIF, fontSize: "13px", color: "#9fb3c9",
    }).setOrigin(0, 0.5));
    const field = this.add.graphics();
    field.fillStyle(0x07101a, 0.95);
    field.fillRect(PX + 78, nameY, 230, 30);
    field.lineStyle(1, 0xc9a55e, 0.75);
    field.strokeRect(PX + 78, nameY, 230, 30);
    field.lineStyle(1, 0x8a6b2f, 0.5);
    field.strokeRect(PX + 81, nameY + 3, 224, 24);
    panel.add(field);
    // 骰子
    const dice = this.add.graphics();
    dice.fillStyle(0x0c1a14, 0.98);
    dice.fillRoundedRect(PX + 318, nameY, 30, 30, 4);
    dice.lineStyle(1, 0xc9a55e, 0.7);
    dice.strokeRoundedRect(PX + 318.5, nameY + 0.5, 29, 29, 4);
    dice.fillStyle(0xe8d9a0, 0.95);
    for (const [dx, dy] of [[0, 0], [-6, -6], [6, -6], [-6, 6], [6, 6]]) {
      dice.fillCircle(PX + 333 + dx, nameY + 15 + dy, 2);
    }
    panel.add(dice);
    const diceZone = this.add.zone(PX + 333, nameY + 15, 32, 32).setInteractive({ useHandCursor: true });
    diceZone.on("pointerdown", () => {
      if (this.leaving) return;
      const current = this.heroNameInput?.value.trim() ?? "";
      const next = randomHeroName(current);
      if (this.heroNameInput) { this.heroNameInput.value = next; this.heroNameInput.focus(); }
      this.enterError?.setText("").setAlpha(0);
      audio.play("click");
    });
    panel.add(diceZone);

    // DOM 姓名输入框：定位到面板内的金框位置
    const nameInput = document.getElementById("hero-name-input") as HTMLInputElement | null;
    if (nameInput) {
      this.heroNameInput = nameInput;
      nameInput.value = sessionHero(sessionProvider.start()).name;
      nameInput.style.display = "block";
      nameInput.oninput = () => this.enterError?.setText("").setAlpha(0);
      nameInput.onkeydown = (event: KeyboardEvent) => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter") { event.preventDefault(); void this.enter(); }
        else if (event.key === "Escape") nameInput.blur();
      };
      window.removeEventListener("resize", this.handleWindowResize);
      window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleWindowResize);
      window.addEventListener("resize", this.handleWindowResize);
      window.addEventListener(QUALITY_CHANGE_EVENT, this.handleWindowResize);
      this.nameInputAnchor = { x: PX + 82, y: nameY + 4, width: 224, height: 22 };
      this.syncNameInputPos();
    }

    // 底部创建/取消
    const btnY = PY + PH - 30;
    this.ornateButton(panel, PX + 150, btnY, 128, "创 建", true)
      .on("pointerdown", () => { if (!this.leaving) void this.enter(); });
    this.ornateButton(panel, PX + 350, btnY, 128, "取 消", false)
      .on("pointerdown", () => {
        if (this.leaving) return;
        audio.play("click");
        if (this.roleList.length > 0) {
          this.creatingRole = false;
          this.buildHomePanel(this.roleList);
        } else {
          // 全新账号无角色可退，保持创建页
          this.enterError?.setText("请先创建角色").setAlpha(1);
        }
      });
  }


  private syncNameInputPos(): void {
    const input = this.heroNameInput;
    if (!input) return;
    const rect = this.game.canvas.getBoundingClientRect();
    const host = this.game.canvas.parentElement?.getBoundingClientRect();
    const scaleX = rect.width / LOGICAL_WIDTH;
    const scaleY = rect.height / LOGICAL_HEIGHT;
    const a = this.nameInputAnchor;
    // input 相对 #game-container 定位；canvas 在 container 内的偏移为 rect.left - host.left
    input.style.left = `${rect.left - (host?.left ?? 0) + a.x * scaleX}px`;
    input.style.top = `${rect.top - (host?.top ?? 0) + a.y * scaleY}px`;
    input.style.width = `${a.width * scaleX}px`;
    input.style.height = `${a.height * scaleY}px`;
    input.style.fontSize = `${13 * scaleX}px`;
  }

  private showEnterError(message: string): void {
    if (!this.enterError) return;
    this.enterError.setText(`无法进入游戏：${message}`).setAlpha(1);
  }

  private async enter(): Promise<void> {
    if (this.leaving) return;
    // 等角色列表拉取完成，避免用户在异步返回前点进入游戏而漏建档
    if (this.roleListPending) {
      await this.roleListPending;
      this.roleListPending = null;
    }
    if (this.creatingRole) {
      await this.createRoleAndEnter();
      return;
    }
    try {
      const unit = heroUnitById(this.selectedUnitId)!;
      // 首页进入：直接用当前存档主角的名字，避免隐藏输入框的旧值干扰校验
      const enteredName = sessionHero(sessionProvider.start()).name || unit.name;
      const next = sessionProvider.selectHero(this.selectedRace, unit.id, enteredName);
      const errors = validateSession(next);
      if (errors.length > 0) {
        throw new Error(errors.join("；"));
      }
      const hero = sessionHero(next);
      if (hero.id !== unit.id || heroRaceOf(next) !== this.selectedRace || hero.name !== enteredName) {
        throw new Error("所选角色、姓名与会话数据不一致");
      }
      if (this.heroNameInput) this.heroNameInput.value = enteredName;
    } catch (error) {
      const message = error instanceof Error ? error.message : "未知错误";
      this.showEnterError(message);
      return;
    }

    this.enterError?.setText("").setAlpha(0);
    if (this.heroNameInput) {
      this.heroNameInput.blur();
      this.heroNameInput.style.display = "none";
    }
    this.leaving = true;
    this.input.enabled = false;
    audio.play("stamp");
    this.cameras.main.flash(140, 238, 220, 170);
    this.time.delayedCall(150, () => {
      this.cameras.main.fadeOut(420, 4, 6, 13);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.start("StageMap", {});
      });
    });
  }

  /** 新建角色：分配独立存档 id，写空档案后整体重载，避免污染当前角色会话 */
  private async createRoleAndEnter(): Promise<void> {
    const unit = heroUnitById(this.selectedUnitId)!;
    const enteredName = this.heroNameInput?.value.trim() || unit.name;
    try {
      const existing = await listRoles(getAccountId());
      const roleId = nextRoleId(getAccountId(), existing.map((r) => r.roleId));
      const fresh = createInitialSession("new-game", this.selectedRace, unit.id, enteredName);
      await saveUserSession(roleId, fresh, getAccountId());
      setCurrentRoleId(roleId);
      audio.play("stamp");
      this.cameras.main.flash(140, 238, 220, 170);
      location.reload();
    } catch (error) {
      const message = error instanceof Error ? error.message : "未知错误";
      this.showEnterError(`创建角色失败：${message}`);
    }
  }
}
