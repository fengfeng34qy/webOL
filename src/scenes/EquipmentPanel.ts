/**
 * 物品栏窗口 —— 装备栏与道具栏合并为同一窗口，布局严格参照
 * 大话西游2 官方客户端「物品」界面截图：docs/reference_inventory_official.jpg
 *
 * 官方截图为 780×940 的竖向窄窗口（宽高比 0.83），本项目按 960×540 画布
 * 等比缩放为 415×500，保持官方竖向比例，不做横向拉伸。
 *
 * 已确认（官方截图 + 官网/网易大神文字）：
 *   - 左侧竖排「物品」标签（带挂绳装饰）
 *   - 上部：左 2×3 装备格 + 中间角色立绘 + 右 2×3 装备格
 *   - 立绘下方 4 个功能小按钮
 *   - 现金 / 存款 两行 + 「整理」按钮
 *   - 下部：6 列 × 4 行 = 24 格背包（官方「一车 24 格」）
 *   - 右侧竖排页签：壹 / 贰 / 叁 / 肆 / 伍
 *   - 右上圆形 X 关闭
 *   - 米黄羊皮纸底 + 深色格 + 深褐描边框
 *
 * 未能确认、本项目用近似或未实现的（不臆造为官方）：
 *   - 装备/道具图标贴图（官方为物品美术图，本项目用程序化色块 + 文字）
 *   - 左侧挂绳/流苏等装饰细节、页签具体承载内容（仅做视觉页签，未绑定分页逻辑）
 */

import Phaser from "phaser";
import {
  EQUIP_SLOTS, EQUIP_SLOT_NAME, equipmentById,
  instanceByUid, instanceDisplayName, instanceDescription, templateById,
  type EquipInstance, type EquipSlot, type EquippedMap,
} from "../data/equipment";
import { itemById, type Bag, type BagSlot } from "../data/items";
import { isNeidanItem } from "../data/neidans";
import { liveSession, neidanBriefOfSlot, silverAmount, unitVitals, type GameSessionState } from "../state/session";
import { sessionService } from "../systems/sessionService";
import { unitTexKey } from "../render/standee";
import { audio } from "../audio/AudioManager";
import { showToast } from "../render/toast";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { bindPanelRaiseOnPointerDown, raisePanel } from "./panelOrder";
import { buildItemTipData, createItemTip, type ItemTipData, type ItemTipLine } from "../render/itemTip";
import { drawNeidanPill } from "../render/itemIcon";
import { bindSessionRefresh } from "./panelLifecycle";

/**
 * 道具栏专用字体：黑体（无衬线）。
 * 宋体系（SERIF）在 11~14px 小字号下横细竖粗、低分辨率渲染后笔画糊，
 * 黑体笔画均匀、字面饱满，是本项目小字号文字清晰度的修复方案。
 */
const UI_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';

/** 面板整体缩放（保持内部布局比例不变，仅等比缩小弹窗） */
const PANEL_SCALE = 0.82;

const INK = "#3a2a18";
const PARCH = 0xd9c9a3;      // 羊皮纸底
const PARCH_D = 0xc4b189;
const FRAME_BROWN = 0x6b4a2a;
const CELL_BG = 0x1c1c1c;
const CELL_EDGE = 0x8a7a5a;
const CASH_COLOR = "#3ad6d6"; // 官方现金数字为青色

export interface EquipmentPanelHandle {
  destroy(): void;
  isOpen(): boolean;
}

/** 右键内丹道具时交给外部处理（打开召唤兽道具栏）；未传时维持原提示行为 */
export interface EquipmentPanelOptions {
  onNeidanRightClick?: (itemId: string, bagIndex: number) => void;
}

export function openEquipmentPanel(
  scene: Phaser.Scene,
  session: GameSessionState,
  unitId = "xuanjiane",
  opts?: EquipmentPanelOptions,
): EquipmentPanelHandle {
  // 官方竖向比例 780/940 ≈ 0.83；高度 430 → 宽度 350
  const W = 390;
  const H = 480;
  const px = Math.round((960 - W) / 2);
  const py = Math.round((540 - H) / 2);

  // 背包区几何（页签需与之对齐）：上部装备区 + 现金/存款行之后
  const gridTop = py + 16;
  const gridCell = 46, gridGap = 3;
  const gridH = gridCell * 3 + gridGap * 2;
  const bagY = gridTop + gridH + 78;
  const bagCellH = 56, bagGap = 2;
  const bagH = bagCellH * 4 + bagGap * 3; // 背包区总高

  // 等比缩小：root 位置设为 中心×(1-scale)，保持面板视觉中心不变
  const root = scene.add.container(
    (px + W / 2) * (1 - PANEL_SCALE),
    (py + H / 2) * (1 - PANEL_SCALE),
  ).setScale(PANEL_SCALE);
  let panelDepth = raisePanel(root);

  const bg = scene.add.graphics();
  root.add(bg);
  drawWindowChrome(bg, scene, root, W, H, px, py, bagY, bagH);

  const dragZone = scene.add.zone(px + W / 2, py + H / 2, W, H)
    .setInteractive({ useHandCursor: true });
  root.add(dragZone);
  scene.input.setDraggable(dragZone);
  dragZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
  });
  dragZone.on("dragstart", () => {
    closeTip();
  });
  dragZone.on("drag", (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
    root.x = Phaser.Math.Clamp(
      dragX - dragZone.x * PANEL_SCALE, -px * PANEL_SCALE, LOGICAL_WIDTH - (px + W) * PANEL_SCALE,
    );
    root.y = Phaser.Math.Clamp(
      dragY - dragZone.y * PANEL_SCALE, -py * PANEL_SCALE, LOGICAL_HEIGHT - (py + H) * PANEL_SCALE,
    );
  });

  const view = scene.add.container(0, 0);
  root.add(view);

  let destroyed = false;
  const tipCtrl = createItemTip(scene, () => panelDepth);
  const bringToFront = (): void => {
    panelDepth = raisePanel(root);
    tipCtrl.setDepth(panelDepth);
  };
  const stopRaiseBinding = bindPanelRaiseOnPointerDown(scene, root, bringToFront);
  const preventContextMenu = (event: Event): void => event.preventDefault();
  scene.game.canvas.addEventListener("contextmenu", preventContextMenu);

  // mutate 会替换会话对象，读最新值统一走 liveSession（现金栏刻意读闭包快照，勿改）
  const currentSession = (): GameSessionState => liveSession(session);
  const equipped = (): EquippedMap => currentSession().equipment.equipped ?? {};
  const bag = (): Bag => currentSession().bag.slots;
  const instances = (): ReadonlyArray<EquipInstance> => currentSession().equipment.owned ?? [];
  const equippedInstance = (slot: EquipSlot): EquipInstance | undefined =>
    instanceByUid(instances(), (equipped() as Record<string, string | undefined>)[slot]);
  const toast = (text: string): void => {
    showToast(scene, text, { y: 90, depth: panelDepth + 1 });
  };

  const redraw = (): void => {
    closeTip();
    view.removeAll(true);

    // ---- 内容区：左侧标签占 36，右侧页签占 22 ----
    const contentX = px + 38;
    const contentW = W - 38 - 24;
    const contentR = contentX + contentW;

    // ---- 装备格几何（复用外层共享的 gridTop/gridH/bagY）----
    const cell = gridCell;
    const gap = gridGap;
    const gridW = cell * 2 + gap;
    const leftX = contentX;
    const rightX = contentR - gridW;

    // ---- 背包区：6 列 × 4 行 ----
    const bagCellW = Math.floor((contentW - 5 * bagGap) / 6);
    const bagX = contentX;

    const g = scene.add.graphics();
    view.add(g);

    // ===== 上部：装备格 =====
    const drawEquipGrid = (side: "left" | "right"): void => {
      const slots = EQUIP_SLOTS.filter((s) => s.side === side);
      const baseX = side === "left" ? leftX : rightX;
      slots.forEach((def, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = baseX + col * (cell + gap);
        const y = gridTop + row * (cell + gap);
        drawCell(g, x, y, cell, cell);
        const instance = equippedInstance(def.slot);
        const itemId = equipped()[def.slot];
        const item = itemId ? equipmentById(itemId) : undefined;
        const displayName = instance ? instanceDisplayName(instance) : (item?.name ?? EQUIP_SLOT_NAME[def.slot]);
        const hasItem = Boolean(instance || item);
        if (instance) {
          const template = templateById(instance.templateId);
          g.fillStyle(template?.color ?? 0xc9a860, 0.3);
          g.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        }
        view.add(scene.add.text(x + cell / 2, y + cell / 2, displayName, {
          fontFamily: UI_FONT, fontSize: hasItem ? "12px" : "14px",
          color: hasItem ? "#f2e8d6" : "#9a8a6a", fontStyle: hasItem ? "normal" : "bold",
        }).setOrigin(0.5));
        const z = scene.add.zone(x + cell / 2, y + cell / 2, cell, cell)
          .setInteractive({ useHandCursor: true });
        if (instance || item) {
          z.on("pointerover", (pt: Phaser.Input.Pointer) => {
            const data = instance
              ? instanceTipData(instance)
              : item && buildItemTipData(itemById(item.id)!, 1);
            if (data) {
              data.footer = "鼠标右键卸下并返回背包";
              tipCtrl.showDelayed(pt.worldX, pt.worldY, data);
            }
          });
          z.on("pointerout", () => {
            tipCtrl.clearTimer();
            tipCtrl.hide();
          });
        }
        z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
          pt.event.stopPropagation();
          pt.event.preventDefault();
          if (pt.rightButtonDown()) {
            if (!itemId) return;
            const name = item?.name ?? EQUIP_SLOT_NAME[def.slot];
            closeTip();
            if (sessionService.equip(def.slot, null, unitId)) {
              audio.play("coin");
              toast(`已卸下 ${name}`);
              redraw();
            } else {
              toast(sessionService.lastError ?? "无法卸下装备");
            }
          }
        });
        view.add(z);
      });
    };
    drawEquipGrid("left");
    drawEquipGrid("right");

    // ===== 中间立绘区 =====
    const artX = leftX + gridW + 4;
    const artW = rightX - artX - 4;
    g.fillStyle(0x2a2118, 1);
    g.fillRect(artX, gridTop, artW, gridH);
    g.lineStyle(2, FRAME_BROWN, 1);
    g.strokeRect(artX, gridTop, artW, gridH);
    const tex = unitTexKey(unitId);
    if (scene.textures.exists(tex)) {
      const img = scene.add.image(artX + artW / 2, gridTop + gridH / 2, tex);
      const sc = Math.min((artW - 8) / img.width, (gridH - 8) / img.height);
      img.setScale(sc);
      view.add(img);
    }

    // 立绘下方 4 个功能小按钮（仅装饰，不绑定臆造功能）
    const btnY = gridTop + gridH + 4;
    const btnW = Math.floor((artW - 12) / 4);
    for (let i = 0; i < 4; i++) {
      const bx = artX + 2 + i * (btnW + 3);
      g.fillStyle(0x3a3326, 1); g.fillRoundedRect(bx, btnY, btnW, 15, 3);
      g.lineStyle(1, 0xa08a5a, 0.9); g.strokeRoundedRect(bx, btnY, btnW, 15, 3);
    }

    // ===== 现金 / 存款 =====
    const cashY = btnY + 24;
    view.add(scene.add.text(contentX, cashY, "现金", {
      fontFamily: UI_FONT, fontSize: "13px", color: INK, fontStyle: "bold",
    }));
    const cashBoxX = contentX + 34;
    const cashBoxW = 104;
    g.fillStyle(0x141414, 0.92); g.fillRect(cashBoxX, cashY - 2, cashBoxW, 17);
    g.lineStyle(1, 0x5a4a32, 1); g.strokeRect(cashBoxX, cashY - 2, cashBoxW, 17);
    // 现金栏位显示会话银两
    view.add(scene.add.text(cashBoxX + 5, cashY, String(silverAmount(session)), {
      fontFamily: UI_FONT, fontSize: "13px", color: CASH_COLOR, fontStyle: "bold",
    }));

    const depY = cashY + 22;
    view.add(scene.add.text(contentX, depY, "存款", {
      fontFamily: UI_FONT, fontSize: "13px", color: INK, fontStyle: "bold",
    }));
    g.fillStyle(0x141414, 0.92); g.fillRect(cashBoxX, depY - 2, 66, 17);
    g.lineStyle(1, 0x5a4a32, 1); g.strokeRect(cashBoxX, depY - 2, 66, 17);
    view.add(scene.add.text(cashBoxX + 5, depY, "—", {
      fontFamily: UI_FONT, fontSize: "13px", color: CASH_COLOR, fontStyle: "bold",
    }));

    // 整理按钮
    const sortW = 44;
    const sortX = contentR - sortW;
    g.fillStyle(0x8a6a3a, 1); g.fillRoundedRect(sortX, cashY - 4, sortW, 19, 4);
    g.lineStyle(1.5, 0x3a2a14, 1); g.strokeRoundedRect(sortX, cashY - 4, sortW, 19, 4);
    view.add(scene.add.text(sortX + sortW / 2, cashY + 6, "整 理", {
      fontFamily: UI_FONT, fontSize: "13px", color: "#f6ecc8", fontStyle: "bold",
    }).setOrigin(0.5));
    const sortZ = scene.add.zone(sortX + sortW / 2, cashY + 6, sortW, 19)
      .setInteractive({ useHandCursor: true });
    sortZ.on("pointerdown", (pt: Phaser.Input.Pointer) => {
      pt.event.stopPropagation();
      sortBag();
    });
    view.add(sortZ);

    // ===== 下部：背包 24 格 =====
    for (let i = 0; i < 24; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      const x = bagX + col * (bagCellW + bagGap);
      const y = bagY + row * (bagCellH + bagGap);
      drawCell(g, x, y, bagCellW, bagCellH);
      const slot = bag()[i];
      if (slot) {
        const def = itemById(slot.itemId);
        if (def) {
          const bagInstance = slot.instanceUid ? instanceByUid(instances(), slot.instanceUid) : undefined;
          const ndInfo = neidanBriefOfSlot(currentSession(), slot);
          const iconColor = bagInstance
            ? (templateById(bagInstance.templateId)?.color ?? def.color)
            : def.color;
          // 召唤兽内丹：格子名统一「召唤兽内丹」，图标用琥珀丹丸近似官方
          const bagName = ndInfo ? def.name : (bagInstance ? instanceDisplayName(bagInstance) : (slot.displayName || def.name));
          if (ndInfo) {
            drawNeidanPill(g, x + bagCellW / 2, y + bagCellH / 2, -4);
          } else {
            g.fillStyle(iconColor, 0.92);
            g.fillCircle(x + bagCellW / 2, y + bagCellH / 2 - 4, 10);
            g.lineStyle(1.2, 0xf0e0b0, 0.85);
            g.strokeCircle(x + bagCellW / 2, y + bagCellH / 2 - 4, 10);
          }
          view.add(scene.add.text(x + bagCellW / 2, y + bagCellH - 10, bagName, {
            fontFamily: UI_FONT, fontSize: "12px", color: "#e8dcc0",
          }).setOrigin(0.5));
          if (slot.count > 1) {
            // 数量放右上角，避免与底部居中的道具名重叠
            view.add(scene.add.text(x + bagCellW - 3, y + 2, String(slot.count), {
              fontFamily: UI_FONT, fontSize: "11px", color: "#ffffff", fontStyle: "bold",
            }).setOrigin(1, 0));
          }
          const z = scene.add.zone(x + bagCellW / 2, y + bagCellH / 2, bagCellW, bagCellH)
            .setInteractive({ useHandCursor: true });
          z.on("pointerover", (pt: Phaser.Input.Pointer) => {
            const data = bagInstance
              ? instanceTipData(bagInstance)
              : buildItemTipData(def, slot.count, ndInfo);
            tipCtrl.showDelayed(pt.worldX, pt.worldY, data);
          });
          z.on("pointerout", () => {
            tipCtrl.clearTimer();
            tipCtrl.hide();
          });
          z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
            pt.event.stopPropagation();
            pt.event.preventDefault();
            tipCtrl.clearTimer();
            if (pt.rightButtonDown()) useItem(i, pt.worldX, pt.worldY);
            else tipCtrl.show(pt.worldX, pt.worldY, buildItemTipData(def, slot.count, ndInfo));
          });
          view.add(z);
        }
      }
    }

    // 右上圆形 X
    const cx = px + W - 10;
    const cy = py + 10;
    g.fillStyle(0x101010, 1); g.fillCircle(cx, cy, 10);
    g.lineStyle(2, 0xc8b98a, 1); g.strokeCircle(cx, cy, 10);
    view.add(scene.add.text(cx, cy, "X", {
      fontFamily: UI_FONT, fontSize: "12px", color: "#f2e8d6", fontStyle: "bold",
    }).setOrigin(0.5));
    const closeZ = scene.add.zone(cx, cy, 26, 26).setInteractive({ useHandCursor: true });
    closeZ.on("pointerdown", (pt: Phaser.Input.Pointer) => { pt.event.stopPropagation(); destroy(); });
    view.add(closeZ);
  };

  const closeTip = (): void => {
    tipCtrl.clearTimer();
    tipCtrl.hide();
  };

  const useItem = (index: number, ix: number, iy: number): void => {
    const slot = bag()[index] as BagSlot;
    if (!slot) return;
    const def = itemById(slot.itemId);
    if (!def) return;
    // 内丹道具：交给外部打开召唤兽道具栏（无回调时维持原提示行为）
    if (isNeidanItem(def.id) && opts?.onNeidanRightClick) {
      opts.onNeidanRightClick(def.id, index);
      return;
    }
    if (def.kind === "equipment") {
      const item = def.equipmentId ? equipmentById(def.equipmentId) : undefined;
      const itemInstance = slot.instanceUid ? instanceByUid(instances(), slot.instanceUid) : undefined;
      if (!item) return;
      if (sessionService.useBagItem(index, unitId)) {
        audio.play("coin");
        toast(`已装备 ${itemInstance ? instanceDisplayName(itemInstance) : item.name}`);
      } else {
        toast(sessionService.lastError ?? "无法装备该物品");
      }
      return;
    }
    if (def.kind !== "consumable" || !def.use) {
      tipCtrl.show(ix, iy, buildItemTipData(def, slot.count, neidanBriefOfSlot(currentSession(), slot)));
      return;
    }
    if (sessionService.useBagItem(index, unitId)) {
      audio.play("coin");
      toast(`已使用 ${slot.displayName || def.name}`);
      return;
    }
    const targetId = def.id === "pet_food" ? "xuetuan" : unitId;
    const vitals = unitVitals(session, targetId);
    if ((def.use.hp ?? 0) > 0 && vitals.hp <= 0) {
      toast("气血为 0 时无法使用普通药品");
    } else if (((def.use.hp ?? 0) > 0 && vitals.hp >= vitals.maxHp)
      || ((def.use.mp ?? 0) > 0 && vitals.mp >= vitals.maxMp)) {
      toast("当前无需使用该道具");
    } else {
      toast("该道具当前无法使用");
    }
  };

  const sortBag = (): void => {
    if (!sessionService.sortBag()) return;
    audio.play("coin");
    redraw();
  };

  redraw();

  // 订阅会话变化：场景内右键血条/蓝条等外部用药后，道具栏数量实时刷新
  const unsubscribeSession = bindSessionRefresh(redraw, () => destroyed);

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribeSession();
    stopRaiseBinding();
    closeTip();
    root.destroy(true);
    scene.game.canvas.removeEventListener("contextmenu", preventContextMenu);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { destroy(); });

  return { destroy, isOpen: () => !destroyed };
}

function instanceTipData(instance: EquipInstance): ItemTipData {
  const template = templateById(instance.templateId);
  const lines = instanceDescription(instance).split("\n");
  const attributes: ItemTipLine[] = lines.slice(2).map((text) => ({
    text,
    color: /-\d/.test(text) ? "#e38b6f"
      : /加强|强法|攻击|速度/.test(text) ? "#f0cf72"
        : /抗|吸收/.test(text) ? "#8fc9ff" : "#b7e39a",
  }));
  return {
    title: instanceDisplayName(instance),
    subtitle: `${EQUIP_SLOT_NAME[template?.slot ?? "weapon"]} · ${template?.name ?? instance.templateId}`,
    lines: attributes,
    footer: "",
    accent: template?.color ?? 0xc9a860,
  };
}

/** 深色格子：底 + 双层描边 */
function drawCell(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(CELL_BG, 1);
  g.fillRect(x, y, w, h);
  g.lineStyle(1.5, CELL_EDGE, 1);
  g.strokeRect(x, y, w, h);
  g.lineStyle(1, 0x4a3f2c, 0.9);
  g.strokeRect(x + 2, y + 2, w - 4, h - 4);
}

/** 窗口外壳：羊皮纸 + 深褐边框 + 左侧「物品」竖标签 + 右侧页签 */
function drawWindowChrome(
  g: Phaser.GameObjects.Graphics,
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  W: number, H: number, px: number, py: number,
  bagY: number, bagH: number,
): void {
  g.fillStyle(PARCH, 1);
  g.fillRoundedRect(px, py, W, H, 6);
  g.fillStyle(PARCH_D, 0.5);
  g.fillRoundedRect(px + 3, py + 3, W - 6, H - 6, 5);
  g.lineStyle(3, FRAME_BROWN, 1);
  g.strokeRoundedRect(px, py, W, H, 6);
  g.lineStyle(1, 0x9a7a4a, 1);
  g.strokeRoundedRect(px + 4, py + 4, W - 8, H - 8, 5);

  // 左侧竖排「物品」标签（位置随窗口高度居中）
  const tabW = 28;
  const tabX = px + 5;
  const tabH = 100;
  const tabY = py + Math.round((H - tabH) / 2);
  g.fillStyle(0x2a2a22, 1);
  g.fillRoundedRect(tabX, tabY, tabW, tabH, 4);
  g.lineStyle(2, 0xc8b98a, 1);
  g.strokeRoundedRect(tabX, tabY, tabW, tabH, 4);
  g.fillStyle(0x8a2c1c, 1);
  g.fillCircle(tabX + tabW / 2, tabY - 7, 4);
  g.fillTriangle(
    tabX + tabW / 2 - 5, tabY + tabH,
    tabX + tabW / 2 + 5, tabY + tabH,
    tabX + tabW / 2, tabY + tabH + 16,
  );
  ["物", "品"].forEach((ch, i) => {
    root.add(scene.add.text(tabX + tabW / 2, tabY + 24 + i * 34, ch, {
      fontFamily: UI_FONT, fontSize: "18px", color: "#f2e8d6", fontStyle: "bold",
    }).setOrigin(0.5));
  });

  // 右侧竖排页签 壹/贰/叁/肆/伍：严格与背包区对齐
  // 官方参考图：壹的顶边=背包第一行顶边，伍的底边=背包最后一行底边
  const tagW = 22;
  const tagGap = 2;
  const tagH = Math.floor((bagH - tagGap * 4) / 5); // 5 个页签均分背包区高度
  const tagX = px + W - 4 - tagW;
  const tagY0 = bagY; // 壹与背包第一行对齐
  ["壹", "贰", "叁", "肆", "伍"].forEach((ch, i) => {
    const y = tagY0 + i * (tagH + tagGap);
    g.fillStyle(i === 0 ? 0x8a6a3a : 0xd8c8a0, 1);
    g.fillRoundedRect(tagX, y, tagW, tagH, 3);
    g.lineStyle(1.5, FRAME_BROWN, 1);
    g.strokeRoundedRect(tagX, y, tagW, tagH, 3);
    root.add(scene.add.text(tagX + tagW / 2, y + tagH / 2, ch, {
      fontFamily: UI_FONT, fontSize: "16px",
      color: i === 0 ? "#f6ecc8" : "#3a2a18", fontStyle: "bold",
    }).setOrigin(0.5));
  });
}
