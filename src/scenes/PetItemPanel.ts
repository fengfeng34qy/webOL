/**
 * 召唤兽道具栏 —— 严格仿官方「召唤兽物品」界面（参考图：召唤兽大图 + 4×6 道具格 + 右侧壹贰叁肆页签）。
 * 与人物道具栏（EquipmentPanel）外观一致：米黄羊皮纸底、深色格、深褐描边、左侧「物品」标签、右上圆 X。
 * 差异：上部装备区替换为召唤兽立绘 + 名字/等级 +「查看」按钮；右键内丹道具 = 给该召唤兽服用。
 */
import Phaser from "phaser";
import { itemById, type Bag } from "../data/items";
import { liveSession, neidanBriefOfSlot, unitVitals, type GameSessionState } from "../state/session";
import { sessionService } from "../systems/sessionService";
import { neidanById } from "../data/neidans";
import { unitTexKey } from "../render/standee";
import { showToast } from "../render/toast";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { bindPanelRaiseOnPointerDown, raisePanel } from "./panelOrder";
import { buildItemTipData, createItemTip } from "../render/itemTip";
import { drawNeidanPill } from "../render/itemIcon";
import { bindSessionRefresh } from "./panelLifecycle";

const UI_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';
const PANEL_SCALE = 0.82;
const INK = "#3a2a18";
const PARCH = 0xd9c9a3;
const PARCH_D = 0xc4b189;
const FRAME_BROWN = 0x6b4a2a;
const CELL_BG = 0x1c1c1c;
const CELL_EDGE = 0x8a7a5a;

export interface PetItemPanelHandle {
  destroy(): void;
  setDepth(depth: number): void;
}

/** 打开召唤兽道具栏；紧挨召唤兽面板右侧 */
export function openPetItemPanel(
  scene: Phaser.Scene,
  session: GameSessionState,
  unitId: string,
  depth = 301,
  anchorPx = 290, // 召唤兽面板逻辑左上角 x
): PetItemPanelHandle {
  const W = 390;
  const H = 480;
  const px = Math.max(8, Math.min(LOGICAL_WIDTH - W - 8, anchorPx + 388)); // 紧挨召唤兽面板右侧（面板宽380）
  const py = Math.round((LOGICAL_HEIGHT - H) / 2);

  const root = scene.add.container(
    (px + W / 2) * (1 - PANEL_SCALE),
    (py + H / 2) * (1 - PANEL_SCALE),
  ).setScale(PANEL_SCALE).setDepth(depth);
  let panelDepth = raisePanel(root);
  const bg = scene.add.graphics();
  root.add(bg);
  const drawFrame = (): void => {
    bg.clear();
    bg.fillStyle(FRAME_BROWN, 1); bg.fillRoundedRect(px - 6, py - 6, W + 12, H + 12, 8);
    bg.fillStyle(PARCH, 1); bg.fillRect(px, py, W, H);
    bg.fillStyle(PARCH_D, 0.5); bg.fillRect(px + 6, py + 6, W - 12, H - 12);
    bg.lineStyle(2, FRAME_BROWN, 1); bg.strokeRect(px, py, W, H);
    // 标题栏
    bg.fillStyle(0x7a2318, 0.95); bg.fillRect(px + 6, py + 6, W - 12, 26);
    bg.lineStyle(1.5, 0xc8b98a, 0.9); bg.strokeRect(px + 6, py + 6, W - 12, 26);
    // 左侧「物品」竖标签
    bg.fillStyle(0x8a6a3a, 1); bg.fillRoundedRect(px - 4, py + 60, 26, 120, 4);
    bg.lineStyle(1.5, 0x3a2a14, 1); bg.strokeRoundedRect(px - 4, py + 60, 26, 120, 4);
    // 右侧竖排页签底
    bg.fillStyle(0x8a6a3a, 1); bg.fillRoundedRect(px + W - 2, py + 60, 26, 176, 4);
    bg.lineStyle(1, 0x3a2a14, 1); bg.strokeRoundedRect(px + W - 2, py + 60, 26, 176, 4);
  };
  drawFrame();
  root.add(scene.add.text(px + W / 2, py + 19, "召唤兽道具", {
    fontFamily: UI_FONT, fontSize: "15px", color: "#f2e8d6", fontStyle: "bold",
  }).setOrigin(0.5));
  root.add(scene.add.text(px + 9, py + 120, "物　品", {
    fontFamily: UI_FONT, fontSize: "13px", color: "#f6ecc8", fontStyle: "bold",
  }).setOrigin(0.5).setAngle(-90));
  ["壹", "贰", "叁", "肆"].forEach((t, i) => {
    root.add(scene.add.text(px + W + 11, py + 84 + i * 42, t, {
      fontFamily: UI_FONT, fontSize: "15px", color: i === 0 ? "#f6ecc8" : "#c8b98a", fontStyle: "bold",
    }).setOrigin(0.5));
  });

  const view = scene.add.container(0, 0);
  root.add(view);
  let destroyed = false;
  const tipCtrl = createItemTip(scene, () => panelDepth);
  const bringToFront = (): void => { panelDepth = raisePanel(root); tipCtrl.setDepth(panelDepth); };
  const stopRaiseBinding = bindPanelRaiseOnPointerDown(scene, root, bringToFront);
  const preventContextMenu = (e: Event): void => e.preventDefault();
  scene.game.canvas.addEventListener("contextmenu", preventContextMenu);

  const currentSession = (): GameSessionState => liveSession(session);
  const bag = (): Bag => currentSession().bag.slots;
  const petName = (): string => {
    const u = currentSession().units.find((x) => x.unitId === unitId);
    return u?.name?.trim() || unitId;
  };
  const toast = (text: string): void => { showToast(scene, text, { y: 90, depth: panelDepth + 1 }); };

  const contentX = px + 30;
  const contentW = W - 30 - 28;
  const gap = 3;

  const redraw = (): void => {
    view.removeAll(true);
    const g = scene.add.graphics();
    view.add(g);

    // ===== 上部：召唤兽大图区（替换人物装备区）=====
    const boxX = contentX, boxY = py + 40, boxW = contentW, boxH = 176;
    g.fillStyle(0x0c0806, 1); g.fillRect(boxX, boxY, boxW, boxH);
    g.lineStyle(2, 0x6b4a2a, 1); g.strokeRect(boxX, boxY, boxW, boxH);
    const key = unitTexKey(unitId);
    if (scene.textures.exists(key)) {
      const img = scene.add.image(boxX + boxW / 2, boxY + boxH / 2 - 8, key);
      img.setScale(Math.min((boxW - 20) / img.width, (boxH - 34) / img.height));
      view.add(img);
    }
    view.add(scene.add.text(boxX + boxW / 2, boxY + 14, petName(), {
      fontFamily: UI_FONT, fontSize: "14px", color: "#f2e8d6", fontStyle: "bold",
    }).setOrigin(0.5));
    const u = currentSession().units.find((x) => x.unitId === unitId);
    if (u) {
      const vitals = unitVitals(currentSession(), unitId);
      view.add(scene.add.text(boxX + boxW / 2, boxY + boxH - 34,
        `Lv.${u.level}　气血 ${vitals.hp}/${vitals.maxHp}　法力 ${vitals.mp}/${vitals.maxMp}`, {
          fontFamily: UI_FONT, fontSize: "11px", color: "#e8dcc0",
        }).setOrigin(0.5));
    }
    // 「查看」按钮（官方图：大图下方）
    const viewW = 48, viewH = 20;
    const viewX = boxX + (boxW - viewW) / 2, viewY = boxY + boxH - 26;
    g.fillStyle(0x8a6a3a, 1); g.fillRoundedRect(viewX, viewY, viewW, viewH, 3);
    g.lineStyle(1, 0x3a2a14, 1); g.strokeRoundedRect(viewX, viewY, viewW, viewH, 3);
    view.add(scene.add.text(viewX + viewW / 2, viewY + viewH / 2, "查看", {
      fontFamily: UI_FONT, fontSize: "12px", color: "#f6ecc8", fontStyle: "bold",
    }).setOrigin(0.5));

    // 分隔 + 提示
    view.add(scene.add.text(contentX, py + 226, "召唤兽背包（右键内丹给召唤兽服用）", {
      fontFamily: UI_FONT, fontSize: "12px", color: INK, fontStyle: "bold",
    }));

    // ===== 下部：4 行 × 6 列 = 24 格道具网格 =====
    const bagCellW = Math.floor((contentW - 5 * gap) / 6);
    const bagY = py + 248;
    const bagCellH = 52;
    for (let i = 0; i < 24; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const x = contentX + col * (bagCellW + gap);
      const y = bagY + row * (bagCellH + gap);
      g.fillStyle(CELL_BG, 1); g.fillRect(x, y, bagCellW, bagCellH);
      g.lineStyle(1, CELL_EDGE, 1); g.strokeRect(x, y, bagCellW, bagCellH);
      const slot = bag()[i];
      if (!slot) continue;
      const def = itemById(slot.itemId);
      const ndInfo = neidanBriefOfSlot(currentSession(), slot);
      const isNeidan = slot.itemId === "pet_neidan";
      const color = def?.color ?? 0xc9a860;
      const name = ndInfo ? (def?.name ?? "召唤兽内丹") : (slot.displayName || def?.name || slot.itemId);
      if (ndInfo) {
        drawNeidanPill(g, x + bagCellW / 2, y + bagCellH / 2, -6);
      } else {
        g.fillStyle(color, 0.92);
        g.fillCircle(x + bagCellW / 2, y + bagCellH / 2 - 6, 10);
        g.lineStyle(1.2, 0xf0e0b0, 0.85);
        g.strokeCircle(x + bagCellW / 2, y + bagCellH / 2 - 6, 10);
      }
      view.add(scene.add.text(x + bagCellW / 2, y + bagCellH - 9, name, {
        fontFamily: UI_FONT, fontSize: "10px", color: "#e8dcc0",
      }).setOrigin(0.5));
      if (slot.count > 1) {
        view.add(scene.add.text(x + bagCellW - 3, y + 2, String(slot.count), {
          fontFamily: UI_FONT, fontSize: "11px", color: "#ffffff", fontStyle: "bold",
        }).setOrigin(1, 0));
      }
      const z = scene.add.zone(x + bagCellW / 2, y + bagCellH / 2, bagCellW, bagCellH)
        .setInteractive({ useHandCursor: true });
      if (def) {
        z.on("pointerover", (pt: Phaser.Input.Pointer) => {
          tipCtrl.showDelayed(pt.worldX, pt.worldY, buildItemTipData(def, slot.count, ndInfo));
        });
        z.on("pointerout", () => { tipCtrl.clearTimer(); tipCtrl.hide(); });
      }
      z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
        pt.event.stopPropagation();
        pt.event.preventDefault();
        if (!pt.rightButtonDown()) return;
        if (isNeidan) {
          const tpl = ndInfo ? neidanById(ndInfo.templateId) : undefined;
          const ok = sessionService.feedNeidanFromBag(unitId, i);
          if (ok) {
            toast(`${petName()}已服用内丹${tpl?.name ?? "召唤兽内丹"}`);
            redraw();
          } else {
            toast(sessionService.lastError ?? "服用失败");
          }
        } else {
          toast("该道具暂不可对召唤兽使用");
        }
      });
      view.add(z);
    }

    // 右上圆形 X
    const cx = px + W - 10, cy = py + 19;
    g.fillStyle(0x101010, 1); g.fillCircle(cx, cy, 10);
    g.lineStyle(2, 0xc8b98a, 1); g.strokeCircle(cx, cy, 10);
    view.add(scene.add.text(cx, cy, "X", {
      fontFamily: UI_FONT, fontSize: "12px", color: "#f2e8d6", fontStyle: "bold",
    }).setOrigin(0.5));
    const closeZ = scene.add.zone(cx, cy, 26, 26).setInteractive({ useHandCursor: true });
    closeZ.on("pointerdown", (pt: Phaser.Input.Pointer) => { pt.event.stopPropagation(); destroy(); });
    view.add(closeZ);
  };

  // 会话变化时刷新（服用后 sessionService.notifyChanged）
  const unsubscribe = bindSessionRefresh(() => { tipCtrl.hide(); redraw(); }, () => destroyed);
  redraw();

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribe();
    tipCtrl.destroy();
    stopRaiseBinding();
    scene.game.canvas.removeEventListener("contextmenu", preventContextMenu);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, destroy);
    root.destroy(true);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  return { destroy, setDepth: (d: number) => root.setDepth(d) };
}
