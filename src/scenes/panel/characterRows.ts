/** 属性面板通用绘制：种族名、面板上下文类型、字段行、属性分配器。 */
import Phaser from "phaser";
import { sessionService } from "../../systems/sessionService";
import type { GameSessionState, UnitProgress } from "../../state/session";
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS } from "../../data/units";
import type { PanelHandle } from "../../ui/panelKit";
import { SERIF } from "../../ui/theme";
import type { PlayerStats } from "../../data/units";
export const PET_IDLE_CHANGED = "pet-idle-changed";

export const RACE_CN: Record<string, string> = { human: "人族", mo: "魔族", xian: "仙族", yao: "妖族", beast: "兽族" };

/** 抗性弹窗所需数据（现场重算，保证点击时是最新装备/属性） */
type ResistanceView = Pick<PlayerStats, "resistances" | "elements"> & {
  spellPowerBySchool: PlayerStats["spellPowerBySchool"] | undefined;
  growth: number;
};

/** 人物/召唤兽面板绘制上下文：把 12+ 个散参打包，避免各绘制函数签名冗长 */
export interface PanelDrawCtx {
  scene: Phaser.Scene;
  session: GameSessionState;
  layer: Phaser.GameObjects.Container;
  px: number; py: number; W: number; H: number;
  unitId: string;
  rebuild: (nextId?: string) => void;
  readOnly: boolean;
  depth: number;
  openResistance: (panel: PanelHandle) => void;
  openPetItems: (panel: PanelHandle) => void;
  openNeidanDetail: (unit: string, neidanId: string) => void;
  resistanceDataFor: (id: string) => ResistanceView;
}


export function fieldRow(
  g: Phaser.GameObjects.Graphics,
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number, y: number, label: string, value: string,
  labelW: number, valueW: number,
  colors: { label: string; frame: number; fill: number; bg: number; value: string },
  tail?: { text: string; w: number },
): void {
  if (label) layer.add(scene.add.text(x, y + 3, label, {
    fontFamily: SERIF, fontSize: "12px", color: colors.label,
  }));
  const vx = x + labelW;
  g.fillStyle(colors.bg, 0.96); g.fillRoundedRect(vx, y, valueW, 20, 3);
  g.lineStyle(1, colors.frame, 0.9); g.strokeRoundedRect(vx + 0.5, y + 0.5, valueW - 1, 19, 3);
  if (value) layer.add(scene.add.text(vx + 5, y + 10, value, {
    fontFamily: SERIF, fontSize: "13px", color: colors.value,
  }).setOrigin(0, 0.5));
  if (tail) {
    const tx = vx + valueW + 5;
    g.fillStyle(colors.fill, 0.95); g.fillRoundedRect(tx, y, tail.w, 20, 3);
    g.lineStyle(1, colors.frame, 0.9); g.strokeRoundedRect(tx + 0.5, y + 0.5, tail.w - 1, 19, 3);
    layer.add(scene.add.text(tx + tail.w / 2, y + 10, tail.text, {
      fontFamily: SERIF, fontSize: "11px", color: colors.value,
    }).setOrigin(0.5));
  }
}

export function attributeAllocator(
  g: Phaser.GameObjects.Graphics,
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number, y: number, rowH: number,
  unit: UnitProgress,
  colors: { label: string; frame: number; fill: number; bg: number; value: string },
  rebuild: () => void, readOnly: boolean,
): void {
  layer.add(scene.add.text(x, y + 10, "可分配点", {
    fontFamily: SERIF, fontSize: "12px", color: colors.label,
  }).setOrigin(0, 0.5));
  const badgeX = x + 66;
  g.fillStyle(0x6f572c, 0.96); g.fillRoundedRect(badgeX, y, 64, 20, 3);
  g.lineStyle(1, 0xc7a55b, 0.95); g.strokeRoundedRect(badgeX + 0.5, y + 0.5, 63, 19, 3);
  layer.add(scene.add.text(badgeX + 32, y + 10, `${unit.unallocatedPoints}`, {
    fontFamily: SERIF, fontSize: "13px", color: "#fff0bd", fontStyle: "bold",
  }).setOrigin(0.5));

  const pointButton = (
    label: string, bx: number, by: number, enabled: boolean, onClick: () => void,
  ): void => {
    const interactive = !readOnly;
    g.fillStyle(enabled ? colors.fill : 0x746b5b, enabled ? 0.95 : 0.28);
    g.fillRoundedRect(bx, by, 22, 20, 3);
    g.lineStyle(1, colors.frame, enabled ? 0.9 : 0.35);
    g.strokeRoundedRect(bx + 0.5, by + 0.5, 21, 19, 3);
    layer.add(scene.add.text(bx + 11, by + 10, label, {
      fontFamily: SERIF, fontSize: "13px", color: enabled ? colors.value : "#8f887a", fontStyle: "bold",
    }).setOrigin(0.5));
    if (interactive) {
      const zone = scene.add.zone(bx + 11, by + 10, 22, 20)
        .setInteractive({ useHandCursor: enabled });
      zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (!pointer.leftButtonDown() || !enabled) return;
        onClick();
      });
      layer.add(zone);
    }
  };

  ATTRIBUTE_KEYS.forEach((key, index) => {
    const ry = y + 26 + index * rowH;
    layer.add(scene.add.text(x, ry + 10, ATTRIBUTE_LABELS[key], {
      fontFamily: SERIF, fontSize: "12px", color: colors.label,
    }).setOrigin(0, 0.5));
    const valueX = x + 70;
    g.fillStyle(colors.bg, 0.96); g.fillRoundedRect(valueX, ry, 46, 20, 3);
    g.lineStyle(1, colors.frame, 0.9); g.strokeRoundedRect(valueX + 0.5, ry + 0.5, 45, 19, 3);
    layer.add(scene.add.text(valueX + 23, ry + 10, `${unit.attributes[key]}`, {
      fontFamily: SERIF, fontSize: "13px", color: colors.value,
    }).setOrigin(0.5));
    pointButton("−", x + 44, ry, !readOnly && unit.attributes[key] > unit.level, () => {
      if (sessionService.refundAttributePoint(unit.unitId, key)) rebuild();
    });
    pointButton("+", x + 120, ry, !readOnly && unit.unallocatedPoints > 0, () => {
      if (sessionService.spendAttributePoint(unit.unitId, key)) rebuild();
    });
  });
}
