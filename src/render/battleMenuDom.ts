/**
 * 战斗法术 / 道具弹窗（DOM 顶层实现）。
 *
 * 为什么不用 Phaser 绘制：骨骼主角是独立 Pixi canvas（z-index 3），
 * 高于 Phaser canvas（z-index 0），若弹窗画在 Phaser 里就会被主角挡住。
 * 本模块把弹窗放到 z-index 10 的 DOM 层，按当前视口与 Phaser 画布对齐，
 * 保证主角始终被弹窗覆盖，同时保留原有分栏、悬停详情与点选交互。
 */

import type { Element } from "../data/units";
import type { SpellCategory } from "../data/skills";
import type { CommandMenuEntry } from "./battleHud";
import { canvasLayerRect, LOGICAL_WIDTH, overlayViewport, QUALITY_CHANGE_EVENT } from "./quality";

const SERIF = '"Songti SC","STSong","Noto Serif SC","SimSun",serif';

const ELEMENT_COLORS: Record<Element, { bg: string; line: string; text: string }> = {
  metal: { bg: "#2a2140", line: "#9b83c7", text: "#e6dcff" },
  wood: { bg: "#173329", line: "#69ad83", text: "#d9f6df" },
  water: { bg: "#152c40", line: "#6ca8d8", text: "#dcefff" },
  fire: { bg: "#3a1c1a", line: "#d07b5c", text: "#ffe0cf" },
  earth: { bg: "#33291a", line: "#c2a162", text: "#f5e8c8" },
};

const CATEGORY_BY_ELEMENT: Record<Element, SpellCategory> = {
  fire: "fire", metal: "thunder", water: "water", wood: "sleep", earth: "drain",
};

const CATEGORY_LABELS: Record<SpellCategory, string> = {
  fire: "火", wind: "风", thunder: "雷", water: "水", chaos: "混乱", sleep: "昏睡", seal: "封印",
  poison: "毒", haste: "急速", empower: "强力", weaken: "盘丝", drain: "震慑",
};

/** 弹窗尺寸（世界坐标，与原 Phaser 版一致） */
const SPELL_W = 708;
const SPELL_H = 292;
const ITEM_W = 380;
const MX = (LOGICAL_WIDTH - SPELL_W) / 2;
const MY = 96;

export class DomBattleMenu {
  private root: HTMLDivElement;
  private backdrop: HTMLDivElement;
  private panel: HTMLDivElement;
  private phaserCanvas: HTMLCanvasElement;
  private onEscape: ((e: KeyboardEvent) => void) | null = null;
  private readonly handleResize = (): void => this.sync();

  constructor() {
    this.phaserCanvas = document.querySelector<HTMLCanvasElement>("#game-container canvas")!;
    this.root = document.createElement("div");
    this.root.style.cssText = "position:absolute;pointer-events:none;z-index:10;display:none;";
    this.backdrop = document.createElement("div");
    this.backdrop.style.cssText = "position:absolute;inset:0;";
    this.panel = document.createElement("div");
    this.panel.style.cssText = [
      `position:absolute;font-family:${SERIF};box-sizing:border-box;`,
      "background:rgba(11,9,7,0.97);border:1px solid rgba(143,116,70,0.72);",
      "border-radius:6px;box-shadow:inset 0 0 0 2px rgba(198,169,109,0.16),0 8px 28px rgba(0,0,0,0.5);",
      "pointer-events:auto;user-select:none;overflow:hidden;",
    ].join("");
    this.root.append(this.backdrop, this.panel);
    (this.phaserCanvas.parentElement ?? document.body).appendChild(this.root);
    this.backdrop.addEventListener("pointerdown", () => this.close());
    this.backdrop.addEventListener("contextmenu", (e) => { e.preventDefault(); this.close(); });
    window.addEventListener("resize", this.handleResize);
    window.addEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    this.sync();
  }

  /** 与 Phaser canvas 矩形严格对齐（不随 4:3 叠加层放大），并把世界坐标换算为显示像素 */
  private sync(): void {
    const rect = canvasLayerRect(this.phaserCanvas);
    this.root.style.left = `${rect.left}px`;
    this.root.style.top = `${rect.top}px`;
    this.root.style.width = `${rect.width}px`;
    this.root.style.height = `${rect.height}px`;
    const vp = overlayViewport();
    const u = rect.width / vp.width * vp.scale;
    this.panel.style.setProperty("--u", `${u}px`);
    const left = (MX * vp.scale + vp.offsetX) / vp.width * 100;
    const top = (MY * vp.scale) / vp.height * 100;
    this.panel.style.left = `${left}%`;
    this.panel.style.top = `${top}%`;
  }

  private open(width: number, height: number, mx: number): void {
    this.sync();
    const vp = overlayViewport();
    this.panel.style.width = `${width * vp.scale / vp.width * 100}%`;
    this.panel.style.height = `${height * vp.scale / vp.height * 100}%`;
    this.panel.style.left = `${(mx * vp.scale + vp.offsetX) / vp.width * 100}%`;
    this.panel.innerHTML = "";
    this.root.style.display = "block";
    this.onEscape = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      this.close();
    };
    window.addEventListener("keydown", this.onEscape);
  }

  close(): void {
    if (this.onEscape) {
      window.removeEventListener("keydown", this.onEscape);
      this.onEscape = null;
    }
    this.root.style.display = "none";
    this.panel.innerHTML = "";
  }

  get isOpen(): boolean {
    return this.root.style.display !== "none";
  }

  /** 法术分栏弹窗 */
  showSpell(entries: CommandMenuEntry[], spellEmpty: string | undefined, onPick: (id: string) => void): void {
    this.open(SPELL_W, SPELL_H, MX);
    const U = (n: number): string => `calc(${n} * var(--u))`;
    const columns = Array.from(new Map(entries.map((entry) => {
      const category = entry.category ?? CATEGORY_BY_ELEMENT[entry.element ?? "water"];
      return [category, {
        category,
        element: entry.element ?? "water",
        label: entry.categoryLabel ?? CATEGORY_LABELS[category],
      }];
    })).values());
    if (columns.length === 0) {
      columns.push(
        { category: "fire", element: "fire", label: "火" },
        { category: "thunder", element: "metal", label: "雷" },
        { category: "water", element: "water", label: "水" },
      );
    }
    const colW = SPELL_W / columns.length;
    const detail = document.createElement("div");
    detail.style.cssText = [
      `position:absolute;left:${U(18)};right:${U(18)};top:${U(SPELL_H - 72)};`,
      "border-top:1px solid rgba(143,116,70,0.24);",
      `padding-top:${U(6)};font-size:${U(12)};color:#8f826d;line-height:1.4;`,
    ].join("");
    const resetDetail = (): void => {
      detail.textContent = "点选法战后选择目标 · 右键或 Esc 关闭";
      detail.style.color = "#8f826d";
    };
    detail.textContent = "点选法战后选择目标 · 右键或 Esc 关闭";
    this.panel.appendChild(detail);

    columns.forEach((column, ci) => {
      const x = ci * colW;
      if (ci > 0) {
        const sep = document.createElement("div");
        sep.style.cssText = `position:absolute;left:${U(x)};top:${U(10)};height:${U(SPELL_H - 60)};border-left:1px solid rgba(143,116,70,0.2);`;
        this.panel.appendChild(sep);
      }
      const head = document.createElement("div");
      head.style.cssText = [
        `position:absolute;left:${U(x + 14)};right:${U(SPELL_W - x - colW + 14)};top:${U(9)};`,
        `height:${U(35)};border-bottom:1px solid rgba(143,116,70,0.28);display:flex;align-items:center;gap:${U(8)};`,
      ].join("");
      const badge = this.elementBadge(column.element, 27);
      const label = document.createElement("span");
      label.style.cssText = `font-size:${U(18)};color:#d8c59c;`;
      label.textContent = column.label;
      head.append(badge, label);
      this.panel.appendChild(head);

      const columnEntries = entries.filter((entry) =>
        (entry.category ?? CATEGORY_BY_ELEMENT[entry.element ?? "water"]) === column.category);
      if (entries.length > 0 && columnEntries.length === 0) {
        const empty = document.createElement("div");
        empty.style.cssText = `position:absolute;left:${U(x)};width:${U(colW)};top:${U(126)};text-align:center;font-size:${U(13)};color:#756b5d;`;
        empty.textContent = "尚未掌握";
        this.panel.appendChild(empty);
      }
      columnEntries.slice(0, 5).forEach((entry, ri) => {
        const rowY = 50 + ri * 32;
        const row = document.createElement("div");
        row.style.cssText = [
          `position:absolute;left:${U(x + 10)};width:${U(colW - 20)};top:${U(rowY)};`,
          `height:${U(30)};display:flex;align-items:center;gap:${U(8)};border-radius:3px;`,
          `padding-left:${U(6)};box-sizing:border-box;cursor:${entry.disabled ? "default" : "pointer"};`,
          "border:1px solid transparent;",
        ].join("");
        const badgeIcon = this.elementBadge(column.element, 22, ri);
        if (entry.disabled) badgeIcon.style.opacity = "0.42";
        const txt = document.createElement("span");
        txt.style.cssText = `font-size:${U(15)};color:${entry.disabled ? "#6f675c" : "#e6dcc6"};white-space:nowrap;`;
        txt.textContent = entry.label;
        row.append(badgeIcon, txt);
        row.addEventListener("mouseenter", () => {
          row.style.background = entry.disabled ? "rgba(33,26,20,0.9)" : "rgba(42,34,22,0.9)";
          row.style.borderColor = entry.disabled ? "rgba(185,154,97,0.18)" : "rgba(185,154,97,0.42)";
          if (!entry.disabled) txt.style.color = "#fff0c2";
          detail.textContent = entry.disabled ? entry.disabledReason ?? entry.detail : entry.detail;
          detail.style.color = entry.disabled ? "#d08b7a" : "#b9ab92";
        });
        row.addEventListener("mouseleave", () => {
          row.style.background = "transparent";
          row.style.borderColor = "transparent";
          if (!entry.disabled) txt.style.color = "#e6dcc6";
          resetDetail();
        });
        row.addEventListener("click", (e) => {
          e.stopPropagation();
          if (entry.disabled) {
            detail.textContent = entry.disabledReason ?? entry.detail;
            detail.style.color = "#d08b7a";
            return;
          }
          this.close();
          onPick(entry.id);
        });
        this.panel.appendChild(row);
      });
    });

    if (entries.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText = `position:absolute;left:0;right:0;top:${U(132)};text-align:center;font-size:${U(15)};color:#8f826d;`;
      empty.textContent = spellEmpty ?? "（暂无已掌握法术）";
      this.panel.appendChild(empty);
    }
  }

  /** 道具弹窗 */
  showItem(entries: CommandMenuEntry[], onPick: (id: string) => void): void {
    const rowH = 32;
    const h = 30 + Math.max(1, entries.length) * rowH + 28;
    const mx = (LOGICAL_WIDTH - ITEM_W) / 2;
    this.open(ITEM_W, h, mx);
    const U = (n: number): string => `calc(${n} * var(--u))`;
    this.panel.style.background = "rgba(10,17,27,0.78)";
    this.panel.style.borderColor = "rgba(216,192,132,0.6)";
    this.panel.style.borderRadius = U(8);

    const title = document.createElement("div");
    title.style.cssText = `position:absolute;left:${U(16)};top:${U(9)};font-size:${U(16)};color:#ffe9a0;`;
    title.textContent = "道 具";
    const hint = document.createElement("div");
    hint.style.cssText = `position:absolute;right:${U(16)};top:${U(12)};font-size:${U(11)};color:#9fb2c8;`;
    hint.textContent = "点选后选择友方";
    const detail = document.createElement("div");
    detail.style.cssText = `position:absolute;left:${U(16)};top:${U(h - 20)};font-size:${U(12)};color:#bcd0e4;`;
    this.panel.append(title, hint, detail);

    if (entries.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText = `position:absolute;left:${U(16)};top:${U(34)};font-size:${U(13)};color:#8a97a8;`;
      empty.textContent = "（暂无可用道具）";
      this.panel.appendChild(empty);
    }
    entries.forEach((e, i) => {
      const rowY = 32 + i * rowH;
      const row = document.createElement("div");
      row.style.cssText = [
        `position:absolute;left:${U(10)};right:${U(10)};top:${U(rowY)};height:${U(rowH - 4)};`,
        `background:rgba(26,44,70,0.82);border-radius:${U(4)};display:flex;align-items:center;`,
        `padding-left:${U(12)};box-sizing:border-box;cursor:pointer;`,
      ].join("");
      const label = document.createElement("span");
      label.style.cssText = `font-size:${U(14)};color:#e2ecf6;`;
      label.textContent = e.label;
      row.appendChild(label);
      row.addEventListener("mouseenter", () => {
        row.style.background = "rgba(42,74,110,0.94)";
        label.style.color = "#fff2c8";
        detail.textContent = e.detail;
      });
      row.addEventListener("mouseleave", () => {
        row.style.background = "rgba(26,44,70,0.82)";
        label.style.color = "#e2ecf6";
      });
      row.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.close();
        onPick(e.id);
      });
      this.panel.appendChild(row);
    });
  }

  private elementBadge(element: Element, size: number, variant = 0): HTMLSpanElement {
    const c = ELEMENT_COLORS[element] ?? ELEMENT_COLORS.water;
    const el = document.createElement("span");
    el.style.cssText = [
      `width:${`calc(${size} * var(--u))`};height:${`calc(${size} * var(--u))`};`,
      "display:inline-flex;align-items:center;justify-content:center;flex:none;",
      `background:${c.bg};border:1px solid ${c.line};border-radius:50%;`,
      `color:${c.text};font-size:${`calc(${Math.round(size * 0.5)} * var(--u))`};`,
      `transform:rotate(${variant * 24}deg);`,
    ].join("");
    el.textContent = CATEGORY_LABELS[CATEGORY_BY_ELEMENT[element]] ?? "法";
    return el;
  }

  destroy(): void {
    this.close();
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    this.root.remove();
  }
}
