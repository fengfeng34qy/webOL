/** 道具提示浮层：类型、数据构造与显示组件，人物道具栏 / 召唤兽道具栏共用。 */
import Phaser from "phaser";
import {
  equipmentById, equipmentDescription, EQUIP_SLOT_NAME,
} from "../data/equipment";
import type { ItemDef } from "../data/items";
import {
  isNeidanItem, neidanKindLabel, neidanTipLines, neidanTipFooter,
} from "../data/neidans";

/** 内丹道具格解析出的实例信息（由调用方从 session.neidanInstances 按 uid 取） */
export interface NeidanTipSource { templateId: string; level: number }

const UI_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';

export interface ItemTipLine {
  text: string;
  color: string;
}

export interface ItemTipData {
  title: string;
  subtitle: string;
  lines: ItemTipLine[];
  footer: string;
  accent: number;
}

/** 由道具定义构造提示数据（内丹道具显示独立类型 + 官方技能描述） */
export function buildItemTipData(def: ItemDef, count: number, neidan?: NeidanTipSource): ItemTipData {
  const countText = count > 1 ? ` · 数量 ${count}` : "";
  // 召唤兽内丹：标题统一「召唤兽内丹」，描述里显示内丹类型（官方图，stack=1 不叠加）
  if (isNeidanItem(def.id)) {
    return {
      title: def.name,
      subtitle: `${neidanKindLabel()}${countText}`,
      lines: neidan ? neidanTipLines(neidan.templateId, neidan.level) : [],
      footer: neidanTipFooter(),
      accent: def.color,
    };
  }
  if (def.kind === "equipment") {
    const item = def.equipmentId ? equipmentById(def.equipmentId) : undefined;
    if (item) {
      const description = equipmentDescription(item).split("\n");
      const attributes: ItemTipLine[] = description.slice(1).map((text) => ({
        text,
        color: /^佩戴要求|^来源/.test(text) ? "#e0c274"
          : /-\d/.test(text) ? "#e38b6f"
            : /加强|强法|攻击|速度/.test(text) ? "#f0cf72"
              : /抗|吸收/.test(text) ? "#8fc9ff" : "#b7e39a",
      }));
      const role = item.requirements?.gender === "female" ? "女性角色" : "装备";
      return {
        title: item.name,
        subtitle: `${item.tier ? `${item.tier}级` : ""}${EQUIP_SLOT_NAME[item.slot]} · ${role}${countText}`,
        lines: attributes,
        footer: "鼠标右键装备到对应部位",
        accent: def.color,
      };
    }
  }
  const kindLabel: Record<ItemDef["kind"], string> = {
    consumable: "消耗品",
    material: "材料",
    quest: "任务道具",
    equipment: "装备",
  };
  const lines: ItemTipLine[] = [];
  if (def.use) {
    const target = def.id === "pet_food" ? "召唤兽" : "人物";
    const effects: string[] = [];
    if (def.use.hp) effects.push(`气血 +${def.use.hp}`);
    if (def.use.mp) effects.push(`法力 +${def.use.mp}`);
    lines.push({ text: `功能：恢复${target}${effects.join("、")}`, color: "#b7e39a" });
    lines.push({ text: "使用条件：非战斗状态", color: "#d8d0bc" });
    if (def.use.hp) lines.push({ text: "气血为 0 时无法使用", color: "#c98f6b" });
  } else {
    lines.push({ text: def.desc, color: "#d8d0bc" });
  }
  return {
    title: def.name,
    subtitle: `${kindLabel[def.kind]}${countText}`,
    lines,
    footer: def.use ? "鼠标右键使用" : def.kind === "material" || def.kind === "quest" ? "材料道具 · 暂不可使用" : "当前不可使用",
    accent: def.color,
  };
}

/** 道具提示浮层控制器（延迟显示 / 隐藏 / 销毁） */
export function createItemTip(scene: Phaser.Scene, getDepth: () => number) {
  let tip: Phaser.GameObjects.Container | null = null;
  let timer: Phaser.Time.TimerEvent | null = null;
  const clearTimer = (): void => {
    if (!timer) return;
    timer.remove(false);
    timer = null;
  };
  const hide = (): void => {
    if (!tip) return;
    tip.destroy(true);
    tip = null;
  };
  const show = (ix: number, iy: number, data: ItemTipData): void => {
    clearTimer();
    hide();
    const tw = 270, pad = 12;
    const textW = tw - pad * 2;
    const title = scene.add.text(0, 0, data.title, {
      fontFamily: UI_FONT, fontSize: "17px", fontStyle: "bold", color: "#f3d47e",
      wordWrap: { width: textW - 38 },
    });
    const subtitle = scene.add.text(0, 0, data.subtitle, {
      fontFamily: UI_FONT, fontSize: "11px", color: "#c8b57d",
      wordWrap: { width: textW - 38 },
    });
    const body = data.lines.map((line) => scene.add.text(0, 0, line.text, {
      fontFamily: UI_FONT, fontSize: "12px", color: line.color,
      wordWrap: { width: textW }, lineSpacing: 2,
    }));
    const hasFooter = data.footer.length > 0;
    const footer = hasFooter ? scene.add.text(0, 0, data.footer, {
      fontFamily: UI_FONT, fontSize: "11px", color: "#b8ab8d",
      wordWrap: { width: textW },
    }) : null;
    const bodyH = body.reduce((sum, line) => sum + line.height + 3, 0);
    const th = pad + 50 + 10 + bodyH + (hasFooter ? 10 + 1 + 8 : 0)
      + (footer ? footer.height : 0) + pad;
    const gap = 14;
    let tx = ix + gap;
    if (tx + tw > 960 - 8) tx = ix - tw - gap;
    tx = Math.max(8, Math.min(tx, 960 - tw - 8));
    let ty = iy + gap;
    if (ty + th > 540 - 8) ty = iy - th - gap;
    ty = Math.max(8, Math.min(ty, 540 - th - 8));

    tip = scene.add.container(0, 0).setDepth(getDepth() + 2);
    const tg = scene.add.graphics();
    tg.fillStyle(0x120e09, 0.97);
    tg.fillRoundedRect(tx, ty, tw, th, 5);
    tg.lineStyle(2, 0xc9a45a, 1);
    tg.strokeRoundedRect(tx, ty, tw, th, 5);
    tg.lineStyle(1, 0x6b4a2a, 1);
    tg.strokeRoundedRect(tx + 3, ty + 3, tw - 6, th - 6, 3);
    tg.fillStyle(data.accent, 0.2);
    tg.fillRoundedRect(tx + pad, ty + pad, 30, 30, 3);
    tg.lineStyle(1.2, data.accent, 0.95);
    tg.strokeRoundedRect(tx + pad, ty + pad, 30, 30, 3);
    tg.fillStyle(data.accent, 0.95);
    tg.fillCircle(tx + pad + 15, ty + pad + 15, 6);
    tg.lineStyle(1, 0xc9a45a, 0.7);
    tg.lineBetween(tx + pad, ty + 52, tx + tw - pad, ty + 52);
    const footerY = footer ? ty + th - pad - footer.height : 0;
    if (footer) {
      tg.lineStyle(1, 0x6b4a2a, 0.9);
      tg.lineBetween(tx + pad, footerY - 8, tx + tw - pad, footerY - 8);
    }
    tip.add(tg);
    title.setPosition(tx + pad + 38, ty + pad - 1);
    subtitle.setPosition(tx + pad + 38, ty + pad + 24);
    tip.add(title);
    tip.add(subtitle);
    let lineY = ty + pad + 50 + 10;
    for (const line of body) {
      line.setPosition(tx + pad, lineY);
      tip.add(line);
      lineY += line.height + 3;
    }
    if (footer) {
      footer.setPosition(tx + pad, footerY);
      tip.add(footer);
    }
  };
  /** 延迟 160ms 显示（用于 pointerover） */
  const showDelayed = (ix: number, iy: number, data: ItemTipData): void => {
    clearTimer();
    timer = scene.time.delayedCall(160, () => {
      timer = null;
      show(ix, iy, data);
    });
  };
  const setDepth = (d: number): void => { if (tip) tip.setDepth(d + 2); };
  const destroy = (): void => { clearTimer(); hide(); };
  return { show, showDelayed, hide, clearTimer, setDepth, destroy };
}
