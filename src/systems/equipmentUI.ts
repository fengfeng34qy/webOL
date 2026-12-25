/** 装备栏全局入口：Alt+E 在地图/对话场景打开/关闭，首页不响应，跨场景切换自动清理。 */

import Phaser from "phaser";
import { openEquipmentPanel, type EquipmentPanelHandle } from "../scenes/EquipmentPanel";
import { openPetItemPanel, type PetItemPanelHandle } from "../scenes/PetItemPanel";
import { openPetPickerPanel, type PetPickerPanelHandle } from "../scenes/PetPickerPanel";
import { sessionProvider, liveSession } from "../state/session";

/** 首页不提供道具栏入口，仅地图/对话场景可用 */
const SCENES_WITH_EQUIP = new Set(["StageMap", "Dialogue"]);

class EquipmentUI {
  private handle: EquipmentPanelHandle | null = null;
  private boundScene: Phaser.Scene | null = null;
  private petItemHandle: PetItemPanelHandle | null = null;
  private pickerHandle: PetPickerPanelHandle | null = null;

  /** Alt+E 切换装备栏 */
  toggle(game: Phaser.Game): void {
    // 多个场景同时活跃时取最后一个（最新启动的），确保装备栏出现在当前界面
    const active = game.scene.getScenes(true).filter((s) => SCENES_WITH_EQUIP.has(s.scene.key));
    const scene = active[active.length - 1] as Phaser.Scene | undefined;

    // 场景已切换：旧 handle 失效，先清理再重新打开
    if (this.handle && this.boundScene && this.boundScene !== scene) {
      this.close();
    }
    if (this.handle && this.handle.isOpen()) {
      this.close();
      return;
    }
    if (!scene) return;
    // 与地图和战斗共享同一份内存会话
    const session = sessionProvider.start();
    const hero = session.units.find((unit) => unit.kind === "hero");
    if (!hero) return;
    this.handle = openEquipmentPanel(scene, session, hero.unitId, {
      onNeidanRightClick: (_itemId, _bagIndex) => this.openPetItemsForNeidan(scene, session),
    });
    this.boundScene = scene;
    // 场景关闭时自动清理引用
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.handle = null;
      this.petItemHandle = null;
      this.pickerHandle = null;
      this.boundScene = null;
    });
  }

  /** 人物道具栏右键内丹：有参战宠直接开其道具栏，无则弹召唤兽选择列表 */
  private openPetItemsForNeidan(scene: Phaser.Scene, session: ReturnType<typeof sessionProvider.start>): void {
    this.pickerHandle?.destroy();
    this.pickerHandle = null;
    this.petItemHandle?.destroy();
    this.petItemHandle = null;
    const depth = 500; // 叠在人物道具栏（raisePanel 约 300~400）之上
    const activePets = session.units.filter((u) => u.kind === "pet" && !u.idle);
    if (activePets.length) {
      this.petItemHandle = openPetItemPanel(scene, session, activePets[0].unitId, depth, 290);
      return;
    }
    // 无参战宠：弹选择列表，选中后再开该宠道具栏（人物道具栏保持打开）
    this.pickerHandle = openPetPickerPanel(scene, session, (unitId) => {
      this.petItemHandle?.destroy();
      this.petItemHandle = openPetItemPanel(scene, liveSession(session), unitId, depth + 1, 290);
    }, depth, 480);
  }

  close(): void {
    this.handle?.destroy();
    this.handle = null;
    this.petItemHandle?.destroy();
    this.petItemHandle = null;
    this.pickerHandle?.destroy();
    this.pickerHandle = null;
    this.boundScene = null;
  }
}

export const equipmentUI = new EquipmentUI();
