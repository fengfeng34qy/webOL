/** 人物抗性弹窗：半透明面板，位于人物面板左侧。
 *
 * 字段与顺序严格来自网易官网「大话学堂」抗性工具（已确认）：
 *   xy2.163.com/2021/school/tools/rwkxmnqrq/
 *   法术抗性：抗风/抗火/抗水/抗雷/抗混乱/抗封印/抗昏睡/抗中毒/抗遗忘/抗鬼火/抗三尸虫/抗震慑/抗灵宝伤害/抗毒伤
 *   物理属性：物理吸收率/物理躲闪
 *   其他：伤害减免/法术躲闪
 * 数值格式：百分比（抗三尸虫/抗毒伤为裸数字），官网括号表示超上限部分（本项目无超出，不显示括号）。
 *
 * 视觉：参考图人物抗性窗口为半透明面板，位于人物面板左侧；本项目沿用该位置与半透明风格，
 * 窗口精确像素尺寸/边框贴图未在公开资料确认，不声称像素级还原官方。
 */

import Phaser from "phaser";
import type { Resistances, ElementDistribution } from "../data/units";
import type { SpellPowerBySchool } from "../data/equip/types";
import { SERIF } from "../render/titleArt";
import { bindPanelRaiseOnPointerDown, raisePanel } from "./panelOrder";

const GOLD = "#e8c868";
const WHITE = "#f2e8d6";
const TEAL = 0x3a5a52;

/** 抗性面板整体缩放（保持布局比例不变，仅等比缩小） */
const PANEL_SCALE = 0.82;
/** 内容整体相对框体上移量（官方版面文字偏上） */
const CONTENT_SHIFT = -8;
/** 抗性/属性列表行高（压缩，避免内容超出弹窗） */
const ROW_H = 20;

export interface HeroResistancePanelHandle {
  destroy(): void;
  setDepth(depth: number): void;
}

export function openHeroResistancePanel(
  scene: Phaser.Scene,
  resistances: Resistances,
  elements: ElementDistribution,
  depth = 301,
  spellPowerBySchool?: SpellPowerBySchool,
  anchorPx = 540, // 锚定面板（人物/召唤兽）的逻辑左上角 x，本面板紧挨其左侧
  growth?: number, // 召唤兽实例成长率；传入时显示"成长率"行（人物面板不传）
): HeroResistancePanelHandle {
  const W = 320; // 比人物面板(380)略窄，参考图比例
  const ANCHOR_W = 380; // 人物/召唤兽面板宽度
  // 增高以容纳法术增强看板（四系分列显示）
  const H = spellPowerBySchool ? 534 : 470;
  // 紧挨锚定面板左侧（间隔 8px）。所有面板 scale 一致，按缩放后的视觉边界反推逻辑 px
  const anchorVisualLeft = anchorPx + ANCHOR_W * (1 - PANEL_SCALE) / 2;
  const px = anchorVisualLeft - 8 - W * (1 + PANEL_SCALE) / 2;
  const py = spellPowerBySchool ? 3 : Math.round((540 - H) / 2);

  // 等比缩小：root 位置设为中心×(1-scale)，保持面板视觉中心不变
  const root = scene.add.container(
    (px + W / 2) * (1 - PANEL_SCALE),
    (py + H / 2) * (1 - PANEL_SCALE),
  ).setScale(PANEL_SCALE).setDepth(depth);
  const stopRaiseBinding = bindPanelRaiseOnPointerDown(scene, root, () => { raisePanel(root); });
  const raiseZone = scene.add.zone(px + W / 2, py + H / 2, W, H)
    .setInteractive({ useHandCursor: true });
  raiseZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => { pointer.event.stopPropagation(); });
  root.add(raiseZone);

  const g = scene.add.graphics();
  // 半透明青灰面板（参考图风格）
  g.fillStyle(TEAL, 0.82);
  g.fillRoundedRect(px, py, W, H, 5);
  g.lineStyle(2, 0x9fc0b0, 0.85);
  g.strokeRoundedRect(px, py, W, H, 5);
  root.add(g);

  // 区块标题条（顶部标题已按需求去掉）
  const section = (label: string, y: number, height = 22): void => {
    g.fillStyle(0x2a4640, 0.9);
    g.fillRoundedRect(px + 12, y, W - 24, height, 3);
    g.lineStyle(1, 0x9fc0b0, 0.6);
    g.strokeRoundedRect(px + 12, y, W - 24, height, 3);
    root.add(scene.add.text(px + W / 2, y + height / 2, label, {
      fontFamily: SERIF, fontSize: "13px", color: GOLD,
    }).setOrigin(0.5, 0.5));
  };
  // 两列字段行
  const row = (x: number, y: number, label: string, value: string): void => {
    root.add(scene.add.text(x, y, `${label}  ${value}`, {
      fontFamily: SERIF, fontSize: "12px", color: WHITE,
    }));
  };

  // 法术抗性（14 项，两列 7 行）
  section("法术抗性", py + 42 + CONTENT_SHIFT);
  const spellLabels = [
    "抗风", "抗火", "抗水", "抗雷", "抗混乱", "抗封印", "抗昏睡",
    "抗中毒", "抗遗忘", "抗鬼火", "抗三尸虫", "抗震慑", "抗灵宝伤害", "抗毒伤",
  ];
  // 项目仅有 11 项抗性数据，三尸虫/抗震慑/灵宝伤害/毒伤无数据源 → 显示 0
  const heroVals = [
    resistances.wind ?? 0, resistances.fire ?? 0, resistances.water ?? 0, resistances.thunder ?? 0,
    resistances.chaos ?? 0, resistances.seal ?? 0, resistances.sleep ?? 0,
    resistances.poison ?? 0, resistances.forget ?? 0, resistances.ghostFire ?? 0,
    0, 0, 0, 0,
  ];
  spellLabels.forEach((label, i) => {
    const col = i < 7 ? 0 : 1;
    const r = col === 0 ? i : i - 7;
    const x = px + 16 + col * 148;
    const y = py + 72 + r * ROW_H + CONTENT_SHIFT;
    const pct = label !== "抗三尸虫" && label !== "抗毒伤";
    row(x, y, label, `${(heroVals[i] as number).toFixed(1)}${pct ? "%" : ""}`);
  });

  // 物理属性（2 项）
  section("物理属性", py + 72 + 7 * ROW_H + 4 + CONTENT_SHIFT);
  const physY = py + 72 + 7 * ROW_H + 32 + CONTENT_SHIFT;
  row(px + 16, physY, "物理吸收率", `${(resistances.physical ?? 0).toFixed(1)}%`);
  // 物理躲闪无直接字段，项目用 dodge 概率（此处按抗性弹窗约定显示 0，见 README）
  row(px + 164, physY, "物理躲闪", "0.0%");

  // 五行属性（与其他区块一致的"标题条 + 下方字段"布局）
  section("五行属性", physY + 30);
  const elY = physY + 56;
  const elOrder: Array<keyof ElementDistribution> = ["metal", "wood", "water", "fire", "earth"];
  const elCn = ["金", "木", "水", "火", "土"];
  elOrder.forEach((k, i) => {
    const col = i < 3 ? 0 : 1;
    const r = col === 0 ? i : i - 3;
    const x = px + 16 + col * 148;
    row(x, elY + r * ROW_H, elCn[i], `${(elements[k] ?? 0).toFixed(1)}`);
  });

  // 其他：伤害减免 与 召唤兽成长率 平行同行；法术躲闪已移除（项目无此属性）
  // 五行是 3+2 两列共 3 行，otherY 必须让开第 3 行（水），否则"水"被"其他"标题条压住
  const otherY = elY + 3 * ROW_H + 6;
  const otherH = 22;
  section("其他", otherY, otherH);
  row(px + 16, otherY + 30, "伤害减免", "0.0%");
  if (growth != null) {
    row(px + 164, otherY + 30, "成长率", growth.toFixed(3));
  }

  // 法术增强看板：官方口径的加强火/水/雷/风，仅对应系法术生效；每个属性独立一行
  if (spellPowerBySchool) {
    const enhanceY = otherY + otherH + 6;
    section("法术增强", enhanceY);
    const schools: Array<[keyof SpellPowerBySchool, string]> = [
      ["fire", "加强火"], ["water", "加强水"], ["thunder", "加强雷"], ["wind", "加强风"],
    ];
    schools.forEach(([key, label], i) => {
      const value = spellPowerBySchool[key] ?? 0;
      const x = i < 2 ? px + 16 : px + 164;
      const r = i % 2;
      root.add(scene.add.text(x, enhanceY + 30 + r * ROW_H, `${label}  +${value}%`, {
        fontFamily: SERIF, fontSize: "12px", color: value > 0 ? "#f0cf72" : WHITE,
      }));
    });
  }

  // 右上叉号：唯一关闭入口
  const closeX = px + W - 16;
  const closeY = py + 18;
  const closeText = scene.add.text(closeX, closeY, "✕", {
    fontFamily: SERIF, fontSize: "16px", color: GOLD,
  }).setOrigin(0.5);
  const closeZone = scene.add.zone(closeX, closeY, 26, 26).setInteractive({ useHandCursor: true });
  root.add(closeText);
  root.add(closeZone);

  let destroyed = false;
  const onShutdown = (): void => { destroy(); };
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    stopRaiseBinding();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
    root.destroy(true);
  };
  closeZone.on("pointerdown", (p: Phaser.Input.Pointer) => {
    p.event.stopPropagation();
    destroy();
  });
  scene.events.on(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
  return { destroy, setDepth: (depth: number) => root.setDepth(depth) };
}
