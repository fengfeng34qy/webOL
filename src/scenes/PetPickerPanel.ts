/** 召唤兽选择列表：无参战召唤兽时，右键内丹道具弹出此列表，选中后再打开其召唤兽道具栏。 */
import Phaser from "phaser";
import { createPanel } from "../ui/panelKit";
import { SERIF, TEXT_GOLD, TEXT_LIGHT } from "../ui/theme";
import type { GameSessionState } from "../state/session";

export interface PetPickerPanelHandle {
  destroy(): void;
  setDepth(depth: number): void;
}

/** 列出全部召唤兽，点击某宠回调 onPick(unitId) */
export function openPetPickerPanel(
  scene: Phaser.Scene,
  session: GameSessionState,
  onPick: (unitId: string) => void,
  depth = 302,
  anchorPx = 480,
): PetPickerPanelHandle {
  const pets = session.units.filter((u) => u.kind === "pet");
  const rowH = 34;
  const W = 260;
  const H = 76 + Math.max(1, pets.length) * rowH;
  const px = Math.max(8, Math.min(960 - W - 8, anchorPx));
  const py = Math.max(8, Math.min(540 - H - 8, Math.round((540 - H) / 2)));

  const kit = createPanel({ scene, px, py, w: W, h: H, depth });
  const root = kit.root;
  const g = scene.add.graphics();
  root.add(g);
  g.fillStyle(0x2a1c14, 0.97); g.fillRoundedRect(px, py, W, H, 6);
  g.lineStyle(2, 0x8e2f1f, 1); g.strokeRoundedRect(px, py, W, H, 6);
  g.fillStyle(0x8e2f1f, 0.95); g.fillRect(px + 5, py + 5, W - 10, 26);
  root.add(scene.add.text(px + W / 2, py + 18, "选择召唤兽", {
    fontFamily: SERIF, fontSize: "15px", color: TEXT_GOLD, fontStyle: "bold",
  }).setOrigin(0.5));
  kit.addCloseButton(px + W - 12, py + 18);

  const listY = py + 42;
  if (!pets.length) {
    root.add(scene.add.text(px + W / 2, listY + rowH / 2, "暂无召唤兽", {
      fontFamily: SERIF, fontSize: "13px", color: "#c8b98a",
    }).setOrigin(0.5));
  }
  pets.forEach((p, i) => {
    const y = listY + i * rowH;
    g.fillStyle(0x1a120c, 0.9); g.fillRect(px + 12, y, W - 24, rowH - 4);
    g.lineStyle(1, 0x6b4a2a, 1); g.strokeRect(px + 12, y, W - 24, rowH - 4);
    const ndCount = p.neidans?.length ?? 0;
    root.add(scene.add.text(px + 20, y + (rowH - 4) / 2,
      `${p.name?.trim() || p.unitId}　Lv.${p.level}${p.idle ? "（待机）" : "（参战）"}　内丹${ndCount}`, {
        fontFamily: SERIF, fontSize: "12px", color: TEXT_LIGHT,
      }).setOrigin(0, 0.5));
    const z = scene.add.zone(px + W / 2, y + (rowH - 4) / 2, W - 24, rowH - 4)
      .setInteractive({ useHandCursor: true });
    z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
      pt.event.stopPropagation();
      if (!pt.leftButtonDown()) return;
      onPick(p.unitId);
      kit.destroy();
    });
    root.add(z);
  });
  kit.bringCloseToTop();
  return { destroy: kit.destroy, setDepth: (d: number) => root.setDepth(d) };
}
