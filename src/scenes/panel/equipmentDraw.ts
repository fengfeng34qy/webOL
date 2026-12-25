import Phaser from "phaser";
import type { ItemTipData, ItemTipLine } from "../../render/itemTip";
import { CELL_BG, CELL_EDGE, FRAME_BROWN, PARCH, PARCH_D, UI_FONT } from "../../ui/theme";
import type { EquipInstance } from "../../data/equipment";
import { EQUIP_SLOT_NAME, instanceDescription, instanceDisplayName, templateById } from "../../data/equipment";
/** 道具栏绘制辅助：物品提示数据、格子与窗口外壳。 */
export function instanceTipData(instance: EquipInstance): ItemTipData {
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
export function drawCell(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(CELL_BG, 1);
  g.fillRect(x, y, w, h);
  g.lineStyle(1.5, CELL_EDGE, 1);
  g.strokeRect(x, y, w, h);
  g.lineStyle(1, 0x4a3f2c, 0.9);
  g.strokeRect(x + 2, y + 2, w - 4, h - 4);
}

/** 窗口外壳：羊皮纸 + 深褐边框 + 左侧「物品」竖标签 + 右侧页签 */
export function drawWindowChrome(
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
