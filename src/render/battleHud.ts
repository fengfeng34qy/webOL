/** 战斗 HUD：与标题/地图一致的墨色题签、玉牌、无框按钮、战报墨条与印章横幅。 */

import Phaser from "phaser";
import type { Element } from "../data/units";
import type { SpellCategory } from "../data/skills";
import { swashTexture } from "./battleArt";
import { DomBattleMenu } from "./battleMenuDom";
import { SERIF } from "./titleArt";

const GOLD = 0xe8d9a0;
const INK = 0x071017;
const SEAL = 0xa8382c;

const CN = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

export function chineseNumber(n: number): string {
  if (n <= 10) return CN[Math.max(0, n)];
  if (n < 20) return `十${CN[n - 10]}`;
  return `${CN[Math.floor(n / 10)]}十${n % 10 ? CN[n % 10] : ""}`;
}

export interface RoundMedallion {
  container: Phaser.GameObjects.Container;
  text: Phaser.GameObjects.Text;
}

/** 顶部墨色压边，给章节题签、回合牌、队伍铭牌提供可读背景。 */
export function addHudBands(scene: Phaser.Scene, depth = 59): void {
  scene.add.image(0, 0, "b2_hud_top").setOrigin(0).setDepth(depth);
}

export function makeRoundMedallion(
  scene: Phaser.Scene,
  x = 480,
  y = 30,
  depth = 60,
): RoundMedallion {
  const c = scene.add.container(x, y).setDepth(depth);
  const g = scene.add.graphics();
  g.fillStyle(INK, 0.62);
  g.fillCircle(0, 0, 25);
  g.lineStyle(1.2, GOLD, 0.55);
  g.strokeCircle(0, 0, 24);
  g.lineStyle(0.8, 0x0a141e, 0.9);
  g.strokeCircle(0, 0, 26);
  // 小玉牌耳
  g.fillStyle(GOLD, 0.26);
  g.fillCircle(-27, 0, 2);
  g.fillCircle(27, 0, 2);
  const text = scene.add
    .text(0, 0, "第 一 回合", {
      fontFamily: SERIF,
      fontSize: "13px",
      color: "#e8d9a0",
    })
    .setOrigin(0.5);
  c.add([g, text]);
  return { container: c, text };
}

export function makeChapterTag(
  scene: Phaser.Scene,
  chapterTitle: string,
  levelName: string,
  depth = 60,
): Phaser.GameObjects.Container {
  const c = scene.add.container(140, 20).setDepth(depth);
  const seal = scene.add.graphics();
  seal.fillStyle(SEAL, 0.92);
  seal.fillRoundedRect(0, 0, 18, 18, 2);
  seal.lineStyle(0.8, 0xf0dcc0, 0.5);
  seal.strokeRoundedRect(3, 3, 12, 12, 1);
  const sealText = scene.add
    .text(9, 9, "章", { fontFamily: SERIF, fontSize: "11px", color: "#f6e9d2" })
    .setOrigin(0.5);
  const title = scene.add.text(26, -3, chapterTitle, {
    fontFamily: SERIF,
    fontSize: "17px",
    color: "#e3dfcd",
  });
  const sub = scene.add.text(26, 18, levelName, {
    fontFamily: SERIF,
    fontSize: "12px",
    color: "#7e93a6",
  });
  c.add([seal, sealText, title, sub]);
  return c;
}

export interface CombatantHudStats {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  alive: boolean;
}

export interface CombatantHud {
  container: Phaser.GameObjects.Container;
  update: (stats: CombatantHudStats) => void;
}

export function makeCombatantHud(
  scene: Phaser.Scene,
  opts: {
    side: "left" | "right";
    avatarKey: string;
    portraitKey: string;
    fallbackChar: string;
    ringColor: number;
    expPct: number;
  },
  depth = 61,
): CombatantHud {
  const left = opts.side === "left";
  const c = scene.add.container(left ? 140 : 820, 32).setDepth(depth);
  const frame = scene.add.graphics();
  frame.fillStyle(0x071017, 0.96);
  frame.fillRoundedRect(-27, -27, 54, 54, 5);
  frame.lineStyle(1.2, opts.ringColor, 0.9);
  frame.strokeRoundedRect(-26, -26, 52, 52, 4);

  const imageKey = scene.textures.exists(opts.avatarKey)
    ? opts.avatarKey
    : scene.textures.exists(opts.portraitKey) ? opts.portraitKey : null;
  const portrait = imageKey
    ? scene.add.image(0, 0, imageKey).setDisplaySize(50, 50)
    : scene.add.text(0, 0, opts.fallbackChar, {
      fontFamily: SERIF,
      fontSize: "20px",
      color: "#f0e4c4",
    }).setOrigin(0.5);

  const bars = scene.add.graphics();
  const rim = scene.add.graphics();
  rim.lineStyle(1.4, 0xd8c084, 0.72);
  rim.strokeRoundedRect(-27, -27, 54, 54, 5);
  c.add([frame, portrait, bars, rim]);

  const update = (stats: CombatantHudStats): void => {
    portrait.setTint(stats.alive ? 0xffffff : 0x66727f).setAlpha(stats.alive ? 1 : 0.72);
    const values = [
      { pct: Phaser.Math.Clamp(opts.expPct, 0, 1), color: 0x6fc47a },
      { pct: stats.maxHp > 0 ? Phaser.Math.Clamp(stats.hp / stats.maxHp, 0, 1) : 0, color: 0xd35a4a },
      { pct: stats.maxMp > 0 ? Phaser.Math.Clamp(stats.mp / stats.maxMp, 0, 1) : 0, color: 0x5a9ad3 },
    ];
    bars.clear();
    values.forEach((bar, index) => {
      const x = left ? 32 : -174;
      const y = -15 + index * 10;
      bars.fillStyle(0x03080d, 0.9);
      bars.fillRoundedRect(x, y, 142, 9, 1);
      if (bar.pct > 0) {
        bars.fillStyle(bar.color, 0.98);
        bars.fillRoundedRect(x, y, Math.max(2, 142 * bar.pct), 9, 1);
        bars.fillStyle(0xffffff, 0.16);
        bars.fillRect(x + 1, y + 1, Math.max(1, 140 * bar.pct), 1);
      }
      bars.lineStyle(0.7, 0xd8c084, 0.34);
      bars.strokeRoundedRect(x, y, 142, 9, 1);
    });
  };
  update({ hp: 1, maxHp: 1, mp: 0, maxMp: 0, alive: true });
  return { container: c, update };
}

export interface BarOpts {
  hpPct: number;
  ghostPct: number;
  /** 法力百分比（已取消怒气，原怒气条改画 MP 蓝条） */
  mpPct: number;
  side: "player" | "enemy";
  width?: number;
  ready?: boolean;
}

/** 在单位 root 的本地坐标绘制血条/法力条/延迟残影。 */
export function drawUnitBars(g: Phaser.GameObjects.Graphics, o: BarOpts): void {
  const w = o.width ?? 56;
  const hp = Phaser.Math.Clamp(o.hpPct, 0, 1);
  const ghost = Phaser.Math.Clamp(o.ghostPct, 0, 1);
  const mp = Phaser.Math.Clamp(o.mpPct, 0, 1);
  g.clear();
  // HP 槽：墨底 + 金线
  g.fillStyle(0x050a0e, 0.82);
  g.fillRect(-w / 2 - 1, -47, w + 2, 7);
  g.fillStyle(0x2b1a1c, 0.8);
  g.fillRect(-w / 2, -46, w, 5);
  if (ghost > hp) {
    g.fillStyle(0xf2e6c0, 0.55);
    g.fillRect(-w / 2, -46, w * ghost, 5);
  }
  const hpColor = hp < 0.25 ? 0xd35a4a : hp < 0.5 ? 0xd6a05a : o.side === "player" ? 0x8fc79a : 0xc87468;
  g.fillStyle(hpColor, 1);
  g.fillRect(-w / 2, -46, w * hp, 5);
  g.fillStyle(0xffffff, 0.2);
  g.fillRect(-w / 2, -46, w * hp, 1);
  g.lineStyle(0.6, GOLD, 0.32);
  g.strokeRect(-w / 2 - 1, -47, w + 2, 7);

  // 法力 MP：蓝色细条（原怒气条位置）
  g.fillStyle(0x0a1420, 0.88);
  g.fillRect(-w / 2, -39, w, 3);
  g.fillStyle(0x6fb8e8, 1);
  g.fillRect(-w / 2, -39, w * mp, 3);
}

/** 回合横幅：短暂出现，不打断操作。 */
export function showRoundBanner(scene: Phaser.Scene, round: number, speed: number): Promise<void> {
  return new Promise((resolve) => {
    const d = (ms: number): number => ms / speed;
    const c = scene.add.container(480, 115).setDepth(64).setAlpha(0).setScale(0.92);
    const swash = scene.add.image(0, 0, swashTexture()).setDisplaySize(300, 92).setAlpha(0.75);
    const line = scene.add.rectangle(0, 25, 180, 1, GOLD, 0.42);
    const text = scene.add
      .text(0, -2, `第 ${chineseNumber(round)} 回合`, {
        fontFamily: SERIF,
        fontSize: "24px",
        color: "#e8d9a0",
      })
      .setOrigin(0.5);
    c.add([swash, line, text]);
    scene.tweens.add({
      targets: c,
      alpha: 1,
      scale: 1,
      duration: d(230),
      ease: "Cubic.easeOut",
      onComplete: () => {
        scene.time.delayedCall(d(620), () => {
          scene.tweens.add({
            targets: c,
            alpha: 0,
            duration: d(260),
            ease: "Cubic.easeIn",
            onComplete: () => {
              c.destroy();
              resolve();
            },
          });
        });
      },
    });
  });
}

/** 绝技横幅：墨迹 + 无描边宋体 + 朱印。 */
export function showUltBanner(
  scene: Phaser.Scene,
  name: string,
  speed: number,
): Promise<void> {
  return new Promise((resolve) => {
    const d = (ms: number): number => ms / speed;
    const c = scene.add.container(480, 176).setDepth(72).setAlpha(0);
    const swash = scene.add.image(0, 0, swashTexture()).setDisplaySize(660, 190).setAlpha(0.9);
    const kicker = scene.add
      .text(0, -52, "绝 技", { fontFamily: SERIF, fontSize: "12px", color: "#b99a61" })
      .setOrigin(0.5);
    const title = scene.add
      .text(0, -4, name, { fontFamily: SERIF, fontSize: "52px", color: "#f0e0ad" })
      .setOrigin(0.5)
      .setScale(0.82);
    const line = scene.add.rectangle(0, 48, 210, 1, GOLD, 0.55);
    const seal = scene.add.graphics();
    seal.fillStyle(SEAL, 0.95);
    seal.fillRoundedRect(232, -18, 30, 30, 3);
    seal.lineStyle(0.8, 0xf0dcc0, 0.55);
    seal.strokeRoundedRect(236, -14, 22, 22, 2);
    const sealText = scene.add
      .text(247, -3, "绝", { fontFamily: SERIF, fontSize: "13px", color: "#f6e9d2" })
      .setOrigin(0.5);
    c.add([swash, kicker, title, line, seal, sealText]);
    scene.tweens.add({
      targets: c,
      alpha: 1,
      duration: d(160),
      ease: "Cubic.easeOut",
      onComplete: () => {
        scene.tweens.add({ targets: title, scale: 1, duration: d(240), ease: "Back.easeOut" });
        scene.time.delayedCall(d(700), () => {
          scene.tweens.add({
            targets: c,
            alpha: 0,
            duration: d(240),
            onComplete: () => {
              c.destroy();
              resolve();
            },
          });
        });
      },
    });
  });
}

export function makeSealBadge(scene: Phaser.Scene, x: number, y: number, char: string, depth = 70): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y).setDepth(depth).setRotation(-0.06);
  const g = scene.add.graphics();
  g.fillStyle(SEAL, 0.95);
  g.fillRoundedRect(-14, -14, 28, 28, 2);
  g.lineStyle(0.7, 0xf0dcc0, 0.55);
  g.strokeRoundedRect(-10, -10, 20, 20, 1);
  const t = scene.add.text(0, 0, char, { fontFamily: SERIF, fontSize: "13px", color: "#f6e9d2" }).setOrigin(0.5);
  c.add([g, t]);
  return c;
}

export interface CommandMenuEntry {
  id: string;
  label: string;
  /** 悬停详情：耗蓝/目标/五行等 */
  detail: string;
  disabled?: boolean;
  disabledReason?: string;
  element?: Element;
  category?: SpellCategory;
  categoryLabel?: string;
}

export interface CommandBar {
  container: Phaser.GameObjects.Container;
  setState: (items: number) => void;
  setActive: (kind: string | null) => void;
  closeMenu: () => void;
  openSpellMenu: () => void;
  setVisible: (visible: boolean) => void;
  setUnitKind: (pet: boolean) => void;
  destroy: () => void;
}

/** 右侧指令窗；人物与召唤兽使用不同指令集。 */
export function makeCommandBar(
  scene: Phaser.Scene,
  menus: {
    spell: () => CommandMenuEntry[];
    item: () => CommandMenuEntry[];
    spellEmpty?: () => string;
  },
  onPick: (id: string) => void,
  depth = 55,
): CommandBar {
  const PANEL_W = 60;
  const BTN_H = 20;
  const GAP = 8;
  const TOP = 176;
  // 4:3 战斗视口可见世界范围 x∈[120,840]，指令栏贴右侧安全区内缘
  const PX = 840 - PANEL_W - 16;
  const c = scene.add.container(PX, TOP).setDepth(depth);
  let isPet = false;
  let itemCount = 0;
  const domMenu = new DomBattleMenu();
  let visible = true;
  const btns = new Map<string, Phaser.GameObjects.Container>();
  const btnGfx = new Map<string, Phaser.GameObjects.Graphics>();
  const btnTxt = new Map<string, Phaser.GameObjects.Text>();
  const btnZones: Phaser.GameObjects.Zone[] = [];

  const build = (pet: boolean): void => {
    isPet = pet;
    c.removeAll(true);
    btns.clear();
    btnGfx.clear();
    btnTxt.clear();
    btnZones.length = 0;
    const kinds = isPet
      ? [
          { id: "spell", label: "法术" },
          { id: "item", label: "道具" },
          { id: "protect", label: "保护" },
          { id: "defend", label: "防御" },
        ]
      : [
          { id: "spell", label: "法术" },
          { id: "item", label: "道具" },
          { id: "protect", label: "保护" },
          { id: "defend", label: "防御" },
          { id: "flee", label: "逃跑" },
        ];
    const height = kinds.length * (BTN_H + GAP) - GAP + 12;
    const bg = scene.add.graphics();
    bg.fillStyle(0x0a111b, 0.9);
    bg.fillRoundedRect(0, 0, PANEL_W, height, 8);
    bg.lineStyle(1, 0xd8c084, 0.62);
    bg.strokeRoundedRect(0, 0, PANEL_W, height, 8);
    c.add(bg);

    kinds.forEach((k, i) => {
      const top = 6 + i * (BTN_H + GAP);
      const holder = scene.add.container(0, 0);
      const g = scene.add.graphics();
      g.fillStyle(0x16223a, 0.92);
      g.fillRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
      g.lineStyle(1, 0xd8c084, 0.4);
      g.strokeRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
      holder.add(g);
      const txt = scene.add.text(PANEL_W / 2, top + BTN_H / 2, k.label, {
        fontFamily: SERIF, fontSize: "12px", color: "#e8dcc0",
      }).setOrigin(0.5);
      holder.add(txt);
      const zone = scene.add.zone(PANEL_W / 2, top + BTN_H / 2, PANEL_W - 12, BTN_H)
        .setInteractive({ useHandCursor: true });
      zone.on("pointerover", () => {
        g.clear();
        g.fillStyle(0x24405e, 1);
        g.fillRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
        g.lineStyle(1, 0xffe9a0, 0.8);
        g.strokeRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
      });
      zone.on("pointerout", () => {
        g.clear();
        g.fillStyle(0x16223a, 0.92);
        g.fillRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
        g.lineStyle(1, 0xd8c084, 0.4);
        g.strokeRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
      });
      zone.on("pointerdown", (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        if (p.rightButtonDown() || !visible) return;
        if (k.id === "spell" || k.id === "item") openMenu(k.id);
        else onPick(k.id);
      });
      holder.add(zone);
      c.add(holder);
      btns.set(k.id, holder);
      btnGfx.set(k.id, g);
      btnTxt.set(k.id, txt);
      btnZones.push(zone);
    });
    paintButtons();
    setVisible(visible);
  };

  const paintButtons = (): void => {
    for (const [id, g] of btnGfx) {
      const i = [...btns.keys()].indexOf(id);
      const top = 6 + i * (BTN_H + GAP);
      g.clear();
      g.fillStyle(0x16223a, 0.92);
      g.fillRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
      g.lineStyle(1, 0xd8c084, 0.4);
      g.strokeRoundedRect(6, top, PANEL_W - 12, BTN_H, 5);
    }
    btnTxt.get("item")?.setColor(itemCount <= 0 ? "#6a7a94" : "#e8dcc0");
  };

  const closeMenu = (): void => domMenu.close();

  const setVisible = (v: boolean): void => {
    visible = v;
    c.setVisible(v);
    for (const z of btnZones) {
      if (v) z.setInteractive({ useHandCursor: true });
      else z.disableInteractive();
    }
    if (!v) closeMenu();
  };

  const openMenu = (kind: "spell" | "item"): void => {
    if (domMenu.isOpen) { closeMenu(); return; }
    if (kind === "spell") domMenu.showSpell(menus.spell(), menus.spellEmpty?.(), (id) => onPick(id));
    else domMenu.showItem(menus.item().filter((e) => !e.disabled), (id) => onPick(id));
  };

  const setState = (items: number): void => {
    itemCount = items;
    paintButtons();
  };
  const setActive = (kind: string | null): void => {
    for (const [id, holder] of btns) holder.setScale(id === kind ? 1.06 : 1);
  };
  build(false);

  return {
    container: c,
    setState,
    setActive,
    closeMenu,
    openSpellMenu: () => openMenu("spell"),
    setVisible,
    setUnitKind: (pet: boolean) => { if (pet !== isPet) build(pet); },
    destroy: () => { closeMenu(); domMenu.destroy(); c.destroy(true); },
  };
}
