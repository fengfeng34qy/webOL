/**
 * 内丹详情弹窗 —— 严格仿官方截图「内丹栏」窗口：
 *   标题「内丹栏」+ 右上 X；技能名称 / 等级 0转N级；官方技能描述（动态百分比）；
 *   经验条 N/M；底部「培养 / 转生 / 吐出」三按钮。
 * 数值来自内丹模板 + 召唤兽已服内丹实例，不硬编码。
 */
import Phaser from "phaser";
import { liveSession, type GameSessionState } from "../state/session";
import { neidanById, neidanExpToNext, neidanSkillDescription } from "../data/neidans";
import { sessionService } from "../systems/sessionService";
import { showToast } from "../render/toast";
import { bindSessionRefresh } from "./panelLifecycle";

const UI_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';
const PANEL_SCALE = 0.82;

export interface NeidanDetailPanelHandle {
  destroy(): void;
}

export function openNeidanDetailPanel(
  scene: Phaser.Scene,
  session: GameSessionState,
  unitId: string,
  neidanId: string,
  depth = 302,
  anchorPx = 290,
): NeidanDetailPanelHandle {
  const tpl = neidanById(neidanId);
  if (!tpl) return { destroy: () => {} };
  const W = 300, H = 272;
  const px = Math.max(8, Math.min(960 - W - 8, anchorPx + 388)); // 紧挨召唤兽面板右侧（面板宽380）
  const py = Math.round((540 - H) / 2);

  const root = scene.add.container(
    (px + W / 2) * (1 - PANEL_SCALE),
    (py + H / 2) * (1 - PANEL_SCALE),
  ).setScale(PANEL_SCALE).setDepth(depth);
  const bg = scene.add.graphics();
  root.add(bg);
  // 深红木框
  bg.fillStyle(0x2a1c14, 1); bg.fillRoundedRect(px, py, W, H, 6);
  bg.lineStyle(2, 0x8e2f1f, 1); bg.strokeRoundedRect(px, py, W, H, 6);
  bg.fillStyle(0x8e2f1f, 0.95); bg.fillRect(px + 5, py + 5, W - 10, 26);
  bg.lineStyle(1, 0xc8b98a, 0.8); bg.strokeRect(px + 5, py + 5, W - 10, 26);
  // 内容底（深色木纹感）
  bg.fillStyle(0x1a120c, 0.92); bg.fillRect(px + 10, py + 36, W - 20, H - 46);
  bg.lineStyle(1, 0x5a3a24, 0.9); bg.strokeRect(px + 10, py + 36, W - 20, H - 46);

  const currentSession = (): GameSessionState => liveSession(session);
  const nd = (): { level: number; exp: number } | undefined =>
    currentSession().units.find((u) => u.unitId === unitId)?.neidans?.find((n) => n.neidanId === neidanId);
  const petName = (): string => {
    const u = currentSession().units.find((x) => x.unitId === unitId);
    return u?.name?.trim() || unitId;
  };
  const unsubscribe = bindSessionRefresh(() => { rebuild(); }, () => destroyed);

  root.add(scene.add.text(px + W / 2, py + 18, "内丹栏", {
    fontFamily: UI_FONT, fontSize: "15px", color: "#f2e8d6", fontStyle: "bold",
  }).setOrigin(0.5));
  // 右上 X
  const cx = px + W - 12, cy = py + 18;
  bg.fillStyle(0x101010, 1); bg.fillCircle(cx, cy, 10);
  bg.lineStyle(2, 0xc8b98a, 1); bg.strokeCircle(cx, cy, 10);
  root.add(scene.add.text(cx, cy, "X", {
    fontFamily: UI_FONT, fontSize: "12px", color: "#f2e8d6", fontStyle: "bold",
  }).setOrigin(0.5));

  let content: Phaser.GameObjects.Container | null = null;
  let destroyed = false;
  const rebuild = (): void => {
    content?.destroy(true);
    content = scene.add.container(0, 0);
    root.add(content);
    const inst = nd();
    if (!inst) {
      content.add(scene.add.text(px + W / 2, py + H / 2, "该召唤兽未服用此内丹", {
        fontFamily: UI_FONT, fontSize: "13px", color: "#c8b98a",
      }).setOrigin(0.5));
      return;
    }
    const g = scene.add.graphics();
    content.add(g);
    // 技能名称 / 等级（右侧小图标位用金圈装饰）
    const labelX = px + 24, valueX = px + 92, iconX = px + W - 42;
    content.add(scene.add.text(labelX, py + 54, "技能名称", {
      fontFamily: UI_FONT, fontSize: "13px", color: "#e8c868", fontStyle: "bold",
    }));
    content.add(scene.add.text(valueX, py + 54, tpl.name, {
      fontFamily: UI_FONT, fontSize: "13px", color: "#f2e8d6",
    }));
    content.add(scene.add.text(labelX, py + 78, "等　级", {
      fontFamily: UI_FONT, fontSize: "13px", color: "#e8c868", fontStyle: "bold",
    }));
    content.add(scene.add.text(valueX, py + 78, `0转${inst.level}级`, {
      fontFamily: UI_FONT, fontSize: "13px", color: "#f2e8d6",
    }));
    g.fillStyle(0x8a6a3a, 0.9); g.fillCircle(iconX, py + 66, 16);
    g.lineStyle(1.5, 0xe8c868, 0.9); g.strokeCircle(iconX, py + 66, 16);
    content.add(scene.add.text(iconX, py + 66, "丹", {
      fontFamily: UI_FONT, fontSize: "14px", color: "#f6ecc8", fontStyle: "bold",
    }).setOrigin(0.5));

    // 描述框
    const descY = py + 100;
    g.fillStyle(0x120c08, 0.85); g.fillRect(px + 22, descY, W - 44, 68);
    g.lineStyle(1, 0x6b4a2a, 0.9); g.strokeRect(px + 22, descY, W - 44, 68);
    content.add(scene.add.text(px + 28, descY + 10, neidanSkillDescription(tpl, inst.level), {
      fontFamily: UI_FONT, fontSize: "12px", color: "#d8cbb0",
      wordWrap: { width: W - 58 }, lineSpacing: 4,
    }));

    // 经验条
    const expY = py + 182;
    const need = neidanExpToNext(inst.level);
    const pct = need > 0 ? Math.min(1, inst.exp / need) : 0;
    content.add(scene.add.text(px + 24, expY - 2, `经验  ${inst.exp}/${need}`, {
      fontFamily: UI_FONT, fontSize: "12px", color: "#e8c868",
    }));
    g.fillStyle(0x0a0806, 1); g.fillRect(px + 24, expY + 20, W - 48, 12);
    g.lineStyle(1, 0x5a3a24, 1); g.strokeRect(px + 24, expY + 20, W - 48, 12);
    g.fillStyle(0x6fc47a, 0.9); g.fillRect(px + 25, expY + 21, (W - 50) * pct, 10);

    // 底部三按钮
    const btnY = py + H - 46;
    const buttons: Array<[string, () => void]> = [
      ["培养", () => { showToast(scene, "培养功能未开放", { y: 120, depth: depth + 1 }); }],
      ["转生", () => { showToast(scene, "转生功能未开放", { y: 120, depth: depth + 1 }); }],
      ["吐出", () => {
        if (sessionService.unequipNeidan(unitId, neidanId)) {
          showToast(scene, `${petName()}已吐出内丹${tpl.name}`, { y: 120, depth: depth + 1 });
          destroy();
        } else {
          showToast(scene, sessionService.lastError ?? "吐出失败", { y: 120, depth: depth + 1 });
        }
      }],
    ];
    const bw = 64, bgap = 14;
    const totalW = buttons.length * bw + (buttons.length - 1) * bgap;
    buttons.forEach(([label, onClick], i) => {
      const x = px + (W - totalW) / 2 + i * (bw + bgap);
      g.fillStyle(0x8a2c1c, 1); g.fillRoundedRect(x, btnY, bw, 26, 3);
      g.lineStyle(1, 0xc15a3a, 1); g.strokeRoundedRect(x, btnY, bw, 26, 3);
      content!.add(scene.add.text(x + bw / 2, btnY + 13, label, {
        fontFamily: UI_FONT, fontSize: "13px", color: "#f6ecc8", fontStyle: "bold",
      }).setOrigin(0.5));
      const z = scene.add.zone(x + bw / 2, btnY + 13, bw, 26).setInteractive({ useHandCursor: true });
      z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
        pt.event.stopPropagation();
        if (pt.leftButtonDown()) onClick();
      });
      content!.add(z);
    });
  };

  rebuild();
  const closeZ = scene.add.zone(cx, cy, 26, 26).setInteractive({ useHandCursor: true });
  root.add(closeZ);
  closeZ.on("pointerdown", (pt: Phaser.Input.Pointer) => { pt.event.stopPropagation(); destroy(); });

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribe();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, destroy);
    root.destroy(true);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  return { destroy };
}
