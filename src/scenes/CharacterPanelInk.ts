/** 古风属性面板：严格按参考图还原（召唤兽深红木框 / 人物米黄纸框），竖版窄面板。仅右上角叉号关闭。
 *  召唤兽：名称栏可点选反显并展示数值；待机/参战切换更新内存会话。 */

import Phaser from "phaser";
import { PET_INITIAL, PLAYER_UNITS, playerStatsAt, type ClassId } from "../data/units";
import { equipmentLoadout, liveSession, type GameSessionState } from "../state/session";
import { createPanel, type PanelHandle } from "../ui/panelKit";
import { drawContent } from "./panel/characterDraw";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { openNeidanDetailPanel } from "./NeidanDetailPanel";
import { loadoutBonuses } from "../data/equipment";

/** 召唤兽参战/待机切换事件：地图场景据此局部刷新右上角头像区，避免整场景重启白屏 */
export { PET_IDLE_CHANGED } from "./panel/characterRows";

export interface CharacterPanelInkHandle {
  destroy(): void;
  bringToFront(): void;
}

/** 字段行：标签 + 值框（可选行尾按钮） */

export function openCharacterPanelInk(
  scene: Phaser.Scene,
  session: GameSessionState,
  unitId: string,
  onClose?: () => void,
  readOnly = false,
): CharacterPanelInkHandle {
  const width = LOGICAL_WIDTH;
  const height = LOGICAL_HEIGHT;
  const H = 512;
  const W = 380; // 召唤兽/人物统一竖版窄面板（参考图比例）
  const isHero = (PLAYER_UNITS[unitId]?.classId ?? "chongwu") !== "chongwu";
  // 人物面板偏右，为左侧抗性窗口留出空间（参考图布局）；召唤兽面板仍居中
  const px = isHero ? Math.round(width - W - 40) : Math.round((width - W) / 2);
  const py = Math.round((height - H) / 2);
  let resistancePanel: PanelHandle | null = null;
  let petItemPanel: PanelHandle | null = null;
  let neidanDetailPanel: { destroy(): void } | null = null;
  let panelDepth = 0;
  const kit = createPanel({
    scene, px, py, w: W, h: H,
    onRaise: (d) => {
      panelDepth = d;
      resistancePanel?.setDepth(d + 1);
      petItemPanel?.setDepth(d + 1);
    },
    onDestroy: () => onClose?.(),
  });
  panelDepth = kit.getDepth();
  const root = kit.root;
  // 整面板可拖拽（限制在画布内）
  kit.enableDrag();
  // 唯一关闭入口：右上叉号（先创建，rebuild 后需重新置顶以免被新内容层盖住）
  kit.addCloseButton(px + W - 18, py + 25, "glyph", { fontSize: "17px", hitSize: 28 });

  // 会话实时快照：换装/加点后 mutate 会替换会话对象，闭包里的 session 是旧的
  const currentSession = (): GameSessionState => liveSession(session);
  /** 现场重算抗性数据：点击抗性时用当前会话，避免显示开面板时的旧快照 */
  const resistanceDataFor = (id: string) => {
    const cur = currentSession();
    const unit = cur.units.find((u) => u.unitId === id);
    const clsId: ClassId = PLAYER_UNITS[id]?.classId ?? "xian";
    const isPet = clsId === "chongwu";
    const stats = playerStatsAt(
      clsId, unit?.level ?? 0, unit?.attributes,
      isPet ? loadoutBonuses({}) : loadoutBonuses(equipmentLoadout(cur)),
    );
    return {
      resistances: stats.resistances,
      elements: stats.elements,
      spellPowerBySchool: isPet ? undefined : stats.spellPowerBySchool,
      growth: unit?.growth ?? PET_INITIAL.growth,
    };
  };

  // 内容层：重建时只销毁它。currentId 为当前选中单位（召唤兽列表可切换）
  let content: Phaser.GameObjects.Container | null = null;
  let currentId = unitId;
  const rebuild = (nextId?: string): void => {
    resistancePanel?.destroy();
    resistancePanel = null;
    petItemPanel?.destroy();
    petItemPanel = null;
    neidanDetailPanel?.destroy();
    neidanDetailPanel = null;
    if (nextId) currentId = nextId;
    content?.destroy(true);
    content = scene.add.container(0, 0);
    root.add(content);
    const openResistance = (panel: { destroy(): void; setDepth(depth: number): void }): void => {
      resistancePanel?.destroy();
      resistancePanel = panel;
    };
    const openPetItems = (panel: { destroy(): void; setDepth(depth: number): void }): void => {
      petItemPanel?.destroy();
      petItemPanel = panel;
    };
    const openNeidanDetail = (unit: string, neidanId: string): void => {
      neidanDetailPanel?.destroy();
      neidanDetailPanel = openNeidanDetailPanel(scene, session, unit, neidanId, panelDepth + 2, px);
    };
    drawContent({
      scene, session: currentSession(), layer: content, px, py, W, H, unitId: currentId,
      rebuild, readOnly, depth: panelDepth,
      openResistance, openPetItems, openNeidanDetail, resistanceDataFor,
    });
    // 新内容层在 root 末尾，会把叉号盖住；重新置顶叉号与点击区
    kit.bringCloseToTop();
  };
  rebuild();

  // 会话变化（换装/加点/服用内丹）后重绘面板，属性行保持实时；抗性弹窗若开着一并关闭，重开即新值
  kit.refreshOnSession(() => rebuild());
  kit.onCleanup(() => {
    resistancePanel?.destroy();
    resistancePanel = null;
    petItemPanel?.destroy();
    petItemPanel = null;
    neidanDetailPanel?.destroy();
    neidanDetailPanel = null;
  });
  return { destroy: kit.destroy, bringToFront: () => { kit.raise(); } };
}

