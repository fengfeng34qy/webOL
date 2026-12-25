/** 古风属性面板：严格按参考图还原（召唤兽深红木框 / 人物米黄纸框），竖版窄面板。仅右上角叉号关闭。
 *  召唤兽：名称栏可点选反显并展示数值；待机/参战切换更新内存会话。 */

import Phaser from "phaser";
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, CLASSES, INITIAL_ATTRIBUTES, PET_INITIAL, PLAYER_UNITS, playerStatsAt, unitDisplayName, type ClassId, type PlayerStats } from "../data/units";
import { equipmentLoadout, liveSession, unitVitals, type GameSessionState, type UnitProgress } from "../state/session";
import { sessionService } from "../systems/sessionService";
import { unitAvatarKey, unitPortraitKey, unitTexKey } from "../render/standee";
import { SERIF } from "../render/titleArt";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { openHeroResistancePanel } from "./HeroResistancePanel";
import { openPetItemPanel } from "./PetItemPanel";
import { openNeidanDetailPanel } from "./NeidanDetailPanel";
import { loadoutBonuses } from "../data/equipment";
import { bindPanelRaiseOnPointerDown, raisePanel } from "./panelOrder";
import { bindSessionRefresh } from "./panelLifecycle";

/** 召唤兽参战/待机切换事件：地图场景据此局部刷新右上角头像区，避免整场景重启白屏 */
export const PET_IDLE_CHANGED = "pet-idle-changed";

const RACE_CN: Record<string, string> = { human: "人族", mo: "魔族", xian: "仙族", yao: "妖族", beast: "兽族" };

/** 抗性弹窗所需数据（现场重算，保证点击时是最新装备/属性） */
type ResistanceView = Pick<PlayerStats, "resistances" | "elements"> & {
  spellPowerBySchool: PlayerStats["spellPowerBySchool"] | undefined;
  growth: number;
};

/** 弹窗句柄：统一可销毁 + 置顶能力（抗性/召唤兽道具栏共用） */
type PanelHandle = { destroy(): void; setDepth(depth: number): void };

/** 人物/召唤兽面板绘制上下文：把 12+ 个散参打包，避免各绘制函数签名冗长 */
interface PanelDrawCtx {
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

/** 面板整体缩放（保持内部布局比例不变，仅等比缩小弹窗） */
const PANEL_SCALE = 0.82;

export interface CharacterPanelInkHandle {
  destroy(): void;
  bringToFront(): void;
}

/** 字段行：标签 + 值框（可选行尾按钮） */
function fieldRow(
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

function attributeAllocator(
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
  // 等比缩小面板：root 位置设为 中心×(1-scale)，使缩放后面板中心仍在原处
  const root = scene.add.container(
    (px + W / 2) * (1 - PANEL_SCALE),
    (py + H / 2) * (1 - PANEL_SCALE),
  ).setScale(PANEL_SCALE);
  let resistancePanel: { destroy(): void; setDepth(depth: number): void } | null = null;
  let petItemPanel: { destroy(): void; setDepth(depth: number): void } | null = null;
  let neidanDetailPanel: { destroy(): void } | null = null;
  let panelDepth = raisePanel(root);
  const bringToFront = (): void => {
    panelDepth = raisePanel(root);
    resistancePanel?.setDepth(panelDepth + 1);
    petItemPanel?.setDepth(panelDepth + 1);
  };
  const stopRaiseBinding = bindPanelRaiseOnPointerDown(scene, root, bringToFront);

  const dragZone = scene.add.zone(px + W / 2, py + H / 2, W, H)
    .setInteractive({ useHandCursor: true });
  root.add(dragZone);
  scene.input.setDraggable(dragZone);
  dragZone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
  });
  dragZone.on("drag", (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
    // root.x = 目标世界x - dragZone本地x*scale
    const boundMinX = -px * PANEL_SCALE;
    const boundMaxX = width - (px + W) * PANEL_SCALE;
    const boundMinY = -py * PANEL_SCALE;
    const boundMaxY = height - (py + H) * PANEL_SCALE;
    root.x = Phaser.Math.Clamp(dragX - dragZone.x * PANEL_SCALE, boundMinX, boundMaxX);
    root.y = Phaser.Math.Clamp(dragY - dragZone.y * PANEL_SCALE, boundMinY, boundMaxY);
  });

  // 唯一关闭入口：右上叉号（先创建，rebuild 后需重新置顶以免被新内容层盖住）
  const closeX = px + W - 18;
  const closeY = py + 25;
  const closeText = scene.add.text(closeX, closeY, "✕", {
    fontFamily: SERIF, fontSize: "17px", color: "#e8c868",
  }).setOrigin(0.5);
  const closeZone = scene.add.zone(closeX, closeY, 28, 28).setInteractive({ useHandCursor: true });
  root.add(closeText);
  root.add(closeZone);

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
    root.bringToTop(closeText);
    root.bringToTop(closeZone);
  };
  rebuild();

  let destroyed = false;
  // 会话变化（换装/加点/服用内丹）后重绘面板，属性行保持实时；抗性弹窗若开着一并关闭，重开即新值
  const unsubscribeSession = bindSessionRefresh(rebuild, () => destroyed);
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribeSession();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
    stopRaiseBinding();
    resistancePanel?.destroy();
    resistancePanel = null;
    petItemPanel?.destroy();
    petItemPanel = null;
    neidanDetailPanel?.destroy();
    neidanDetailPanel = null;
    root.destroy(true);
    onClose?.();
  };
  const onShutdown = (): void => { destroy(); };
  closeZone.on("pointerdown", (p: Phaser.Input.Pointer) => {
    p.event.stopPropagation();
    if (p.leftButtonDown()) destroy();
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
  return { destroy, bringToFront };
}

function drawContent(ctx: PanelDrawCtx): void {
  const isPet = (PLAYER_UNITS[ctx.unitId]?.classId ?? "xian") === "chongwu";
  if (isPet) drawPet(ctx);
  else drawHero(ctx);
}

/* ============ 召唤兽面板 ============ */
function drawPet(ctx: PanelDrawCtx): void {
  const { scene, session, layer, px, py, W, H, unitId, rebuild, readOnly, depth,
    openResistance, openPetItems, openNeidanDetail, resistanceDataFor } = ctx;
  const RED = 0x8e2f1f;
  const DARK = 0x2a1c14;
  const BOXBG = 0x120c08;
  const GOLD = "#e8c868";
  const WHITE = "#f2e8d6";
  const col = { label: WHITE, frame: RED, fill: 0x7a2318, bg: BOXBG, value: WHITE };

  // 召唤兽列表：默认选中当前 unitId；预留多只
  const pets = session.units.filter((u) => PLAYER_UNITS[u.unitId]?.classId === "chongwu");
  if (!pets.length) return;
  const sel = Math.max(0, pets.findIndex((p) => p.unitId === unitId));
  const selected = pets[sel];
  const g = scene.add.graphics();
  layer.add(g);

  // 外框
  g.fillStyle(0x5e1b12, 1); g.fillRoundedRect(px, py, W, H, 10);
  g.lineStyle(3, RED, 0.95); g.strokeRoundedRect(px + 1.5, py + 1.5, W - 3, H - 3, 10);
  g.fillStyle(DARK, 0.98); g.fillRoundedRect(px + 8, py + 8, W - 16, H - 16, 7);
  g.lineStyle(1, 0xc15a3a, 0.5); g.strokeRoundedRect(px + 12, py + 12, W - 24, H - 24, 6);

  // 标题
  g.fillStyle(0x160d09, 1); g.fillRoundedRect(px + 44, py + 10, W - 88, 30, 4);
  g.lineStyle(2, RED, 0.95); g.strokeRoundedRect(px + 44, py + 10, W - 88, 30, 4);
  layer.add(scene.add.text(px + W / 2, py + 25, "召 唤 兽", {
    fontFamily: SERIF, fontSize: "17px", color: GOLD, letterSpacing: 2, fontStyle: "bold",
  }).setOrigin(0.5));

  const top = py + 50;
  const topH = 112;

  // 左上：召唤兽列表（5 个位置，选中反显，可点击）
  const lx = px + 12, lw = 166;
  g.fillStyle(BOXBG, 0.96); g.fillRoundedRect(lx, top, lw, topH, 4);
  g.lineStyle(2, RED, 0.9); g.strokeRoundedRect(lx, top, lw, topH, 4);
  const rowH = 21;
  pets.forEach((p, i) => {
    const ry = top + 4 + i * rowH;
    if (i === sel) {
      g.fillStyle(0x7a2318, 0.95); g.fillRoundedRect(lx + 4, ry, lw - 8, rowH - 2, 3);
      g.lineStyle(1, 0xd8b978, 0.8); g.strokeRoundedRect(lx + 4, ry, lw - 8, rowH - 2, 3);
    }
    const boxCenterY = ry + (rowH - 2) / 2; // 框垂直中心
    layer.add(scene.add.text(lx + 10, boxCenterY, PLAYER_UNITS[p.unitId]?.name ?? p.unitId, {
      fontFamily: SERIF, fontSize: "13px", color: i === sel ? GOLD : WHITE,
    }).setOrigin(0, 0.5));
    // 点击选中：切换选中项重绘面板（数值跟着变），点击区与框精确对齐
    const zone = scene.add.zone(lx + lw / 2, boxCenterY, lw - 8, rowH - 2)
      .setInteractive({ useHandCursor: true });
    zone.on("pointerdown", (pt: Phaser.Input.Pointer) => {
      pt.event.stopPropagation();
      if (!pt.leftButtonDown()) return;
      rebuild(p.unitId); // 切换选中并重绘（数值、反显、待机按钮都跟着更新）
    });
    layer.add(zone);
  });

  // 列表右侧箭头 + 红格（静态装饰，参考图）
  const ix = lx + lw + 6;
  layer.add(scene.add.text(ix + 5, top + 9, "◈", {
    fontFamily: SERIF, fontSize: "12px", color: GOLD,
  }).setOrigin(0.5));
  // 已服内丹红点：吃几颗显示几个（最多3），醒目红色圆点表明该召唤兽吃过内丹
  (selected.neidans ?? []).slice(0, 3).forEach((nd, i) => {
    const cy = top + 30 + i * 24;
    // 外圈红色光晕
    g.fillStyle(0xff3020, 0.28); g.fillCircle(ix + 5, cy, 11);
    // 红色实心圆点 + 亮色描边
    g.fillStyle(0xd8261a, 1); g.fillCircle(ix + 5, cy, 6);
    g.lineStyle(1.2, 0xffd0a0, 0.95); g.strokeCircle(ix + 5, cy, 6);
    // 点击红点查看该内丹详情
    const z = scene.add.zone(ix + 5, cy, 18, 20).setInteractive({ useHandCursor: true });
    z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
      pt.event.stopPropagation();
      if (!pt.leftButtonDown()) return;
      openNeidanDetail(selected.unitId, nd.neidanId);
    });
    layer.add(z);
  });
  layer.add(scene.add.text(ix + 5, top + topH - 9, "◈", {
    fontFamily: SERIF, fontSize: "12px", color: GOLD,
  }).setOrigin(0.5));

  // 右上大图
  const bx = px + 202, bw = W - 214;
  g.fillStyle(0x0c0806, 1); g.fillRoundedRect(bx, top, bw, topH, 4);
  g.lineStyle(2, RED, 0.95); g.strokeRoundedRect(bx, top, bw, topH, 4);
  if (scene.textures.exists(unitTexKey(selected.unitId))) {
    const img = scene.add.image(bx + bw / 2, top + topH / 2, unitTexKey(selected.unitId));
    img.setScale(Math.min((bw - 12) / img.width, (topH - 10) / img.height));
    layer.add(img);
  }

  const clsId: ClassId = PLAYER_UNITS[selected.unitId]?.classId ?? "chongwu";
  const st = playerStatsAt(clsId, selected.level, selected.attributes, loadoutBonuses(equipmentLoadout(session)));
  const vitals = unitVitals(session, selected.unitId);
  const hp = vitals.hp;
  const mp = vitals.mp;
  const atk = st.atk;
  const rowY = top + 122;
  const rowStep = 24;
  const name = PLAYER_UNITS[selected.unitId]?.name ?? selected.unitId;
  const leftRows: Array<[string, string, { text: string; w: number } | undefined]> = [
    ["名称", name, { text: "改", w: 24 }],
    ["等级", `${selected.level}级`, { text: "放生", w: 30 }],
    ["忠诚", "", { text: "驯养", w: 30 }],
    ["亲密", "", undefined],
    ["气血", `${hp}/${vitals.maxHp}`, undefined],
    ["法力", `${mp}/${vitals.maxMp}`, undefined],
    ["攻击", `${atk}`, undefined],
    ["速度", `${st.spd}`, undefined],
    ["经验", `${selected.exp}`, undefined],
  ];
  leftRows.forEach(([lb, val, tail], i) => {
    fieldRow(g, scene, layer, px + 12, rowY + i * rowStep, lb, val, 34, 104, col, tail);
  });

  // 右：待机/参战 + 观看 + 空属性
  const rx = px + 196;
  const idle = selected.idle === true;
  const mkBtn = (label: string, x: number, onClick: () => void): void => {
    g.fillStyle(0x7a2318, 0.95); g.fillRoundedRect(x, rowY, 68, 20, 3);
    g.lineStyle(1, 0xc15a3a, 0.9); g.strokeRoundedRect(x, rowY, 68, 20, 3);
    layer.add(scene.add.text(x + 34, rowY + 10, label, {
      fontFamily: SERIF, fontSize: "12px", color: GOLD, fontStyle: "bold",
    }).setOrigin(0.5));
    if (readOnly) return;
    const z = scene.add.zone(x + 34, rowY + 10, 68, 20).setInteractive({ useHandCursor: true });
    z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
      pt.event.stopPropagation();
      if (pt.leftButtonDown()) onClick();
    });
    layer.add(z);
  };
  mkBtn("观看", rx, () => {});
  mkBtn(idle ? "参战" : "待机", rx + 74, () => {
    const u = session.units.find((x) => x.unitId === selected.unitId);
    if (u && sessionService.setPetIdle(selected.unitId, !u.idle)) {
      // 通知宿主场景局部刷新右上角头像区（不重启场景，避免白屏）
      scene.events.emit(PET_IDLE_CHANGED);
      rebuild();
    }
  });
  // 五行与抗性已移至抗性弹窗展示
  attributeAllocator(g, scene, layer, rx, rowY + 28, rowStep, selected, col, () => rebuild(), readOnly);
  layer.add(scene.add.text(rx, rowY + 160, "升级自动成长：四项各 +1", {
    fontFamily: SERIF, fontSize: "10px", color: "#b9a98c",
  }).setOrigin(0, 0.5));

  // 底部按钮
  const labels = ["查看", "物品", "炼妖", "召唤", "抗性", "技能"];
  const bw2 = 56, gap = 4;
  const sx = px + (W - (labels.length * bw2 + (labels.length - 1) * gap)) / 2;
  const by = py + H - 38;
  labels.forEach((lb, i) => {
    const x = sx + i * (bw2 + gap);
    g.fillStyle(0x7a2318, 0.95); g.fillRoundedRect(x, by, bw2, 26, 3);
    g.lineStyle(1, 0xc15a3a, 0.9); g.strokeRoundedRect(x + 0.5, by + 0.5, bw2 - 1, 25, 3);
    layer.add(scene.add.text(x + bw2 / 2, by + 13, lb, {
      fontFamily: SERIF, fontSize: "12px", color: GOLD, fontStyle: "bold",
    }).setOrigin(0.5));
    // 抗性按钮：弹出抗性弹窗（独立浮层，覆盖在主面板之上）
    if (lb === "抗性") {
      const z = scene.add.zone(x + bw2 / 2, by + 13, bw2, 26).setInteractive({ useHandCursor: true });
      z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
        pt.event.stopPropagation();
        if (!pt.leftButtonDown()) return;
        // 现场重算（避免开面板后换装/加点显示旧值）；召唤兽无法术增强
        const resistanceView = resistanceDataFor(selected.unitId);
        openResistance(openHeroResistancePanel(
          scene, resistanceView.resistances, resistanceView.elements, depth + 1, undefined, px, resistanceView.growth,
        ));
      });
      layer.add(z);
    }
    // 物品按钮：官方 ALT+O 召唤兽栏 →「物品」→ 右键内丹服用
    if (lb === "物品") {
      const z = scene.add.zone(x + bw2 / 2, by + 13, bw2, 26).setInteractive({ useHandCursor: true });
      z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
        pt.event.stopPropagation();
        if (!pt.leftButtonDown()) return;
        openPetItems(openPetItemPanel(scene, session, selected.unitId, depth + 1, px));
      });
      layer.add(z);
    }
  });
}

/* ============ 人物面板 ============ */
function drawHero(ctx: PanelDrawCtx): void {
  const { scene, session, layer, px, py, W, H, unitId, rebuild, readOnly, depth,
    openResistance, resistanceDataFor } = ctx;
  const TEAL = 0x2f6d68;
  const PAPER = 0xc8b98f;
  const BOXBG = 0x413728;
  const TEAL_L = "#e6f0ee";
  const col = { label: "#2b2a24", frame: 0x6f8060, fill: TEAL, bg: BOXBG, value: "#f2f0e6" };
  const g = scene.add.graphics();
  layer.add(g);

  g.fillStyle(0x8a7c58, 1); g.fillRoundedRect(px, py, W, H, 10);
  g.fillStyle(PAPER, 1); g.fillRoundedRect(px + 6, py + 6, W - 12, H - 12, 7);
  g.lineStyle(2, TEAL, 0.85); g.strokeRoundedRect(px + 3, py + 3, W - 6, H - 6, 8);
  g.lineStyle(1, 0x8a7c58, 0.8); g.strokeRoundedRect(px + 11, py + 11, W - 22, H - 22, 6);

  const top = py + 20;
  const ax = px + 12, ay = top, as = 88;
  g.fillStyle(0x0d1c2c, 1); g.fillRect(ax, ay, as, as);
  g.lineStyle(3, TEAL, 0.95); g.strokeRect(ax, ay, as, as);
  const avatarKey = unitAvatarKey(unitId);
  const portraitKey = unitPortraitKey(unitId);
  const imageKey = scene.textures.exists(avatarKey) ? avatarKey : portraitKey;
  if (scene.textures.exists(imageKey)) {
    layer.add(scene.add.image(ax + as / 2, ay + as / 2, imageKey).setDisplaySize(as - 6, as - 6));
  }
  const clsId: ClassId = PLAYER_UNITS[unitId]?.classId ?? "xian";
  const cls = CLASSES[clsId];
  layer.add(scene.add.text(ax + as / 2, ay + as + 12, RACE_CN[cls.race] ?? cls.race, {
    fontFamily: SERIF, fontSize: "13px", color: "#3a3228",
  }).setOrigin(0.5));

  const existing = session.units.find((u) => u.unitId === unitId);
  const fallbackStats = playerStatsAt(clsId, 0, INITIAL_ATTRIBUTES, loadoutBonuses(equipmentLoadout(session)));
  const prog: UnitProgress = existing ?? {
    unitId, kind: "hero", level: 0, exp: 0, idle: false,
    hp: fallbackStats.hp, mp: fallbackStats.mp,
    attributes: { ...INITIAL_ATTRIBUTES }, unallocatedPoints: 0, spellMastery: {},
  };
  const stats = playerStatsAt(clsId, prog.level, prog.attributes, loadoutBonuses(equipmentLoadout(session)));
  const vitals = existing ? unitVitals(session, unitId) : {
    hp: fallbackStats.hp, mp: fallbackStats.mp, maxHp: fallbackStats.hp, maxMp: fallbackStats.mp,
  };
  const hp = vitals.hp;
  const atk = stats.atk;
  const name = unitDisplayName(prog);

  const fx = px + 112;
  const headRows: Array<[string, string]> = [
    ["名字", name], ["ID", session.userId], ["帮派", ""], ["声望", ""], ["战绩", ""], ["称谓", ""],
  ];
  headRows.forEach(([lb, val], i) => {
    const y = top + i * 22;
    g.fillStyle(TEAL, 1); g.fillRoundedRect(fx, y, 36, 20, 3);
    layer.add(scene.add.text(fx + 18, y + 10, lb, {
      fontFamily: SERIF, fontSize: "11px", color: TEAL_L,
    }).setOrigin(0.5));
    const vx = fx + 42;
    const vw = W - (vx - px) - 12;
    g.fillStyle(BOXBG, 0.94); g.fillRoundedRect(vx, y, vw, 20, 3);
    if (val) layer.add(scene.add.text(vx + 5, y + 10, val, {
      fontFamily: SERIF, fontSize: "13px", color: "#f2f0e6",
    }).setOrigin(0, 0.5));
  });

  const rowY = py + 174;
  const rowH = 26;
  const leftRows: Array<[string, string, { text: string; w: number } | undefined]> = [
    ["等级", `${prog.level}级`, { text: "切属性", w: 44 }],
    ["气血", `${hp}/${vitals.maxHp}`, undefined],
    ["法力", `${vitals.mp}/${vitals.maxMp}`, undefined],
    ["攻击", `${atk}`, undefined],
    ["速度", `${stats.spd}`, undefined],
    ["禅定", "", undefined],
    ["经验", `${prog.exp}`, { text: "转换", w: 34 }],
  ];
  // 官方口径：强法按系分别加强，逐行显示且只列出有加成的系
  const SPELL_SCHOOL_LABELS: Array<[keyof typeof stats.spellPowerBySchool, string]> = [
    ["fire", "加强火"], ["water", "加强水"], ["thunder", "加强雷"], ["wind", "加强风"],
  ];
  for (const [key, label] of SPELL_SCHOOL_LABELS) {
    const value = stats.spellPowerBySchool[key] ?? 0;
    if (value > 0) leftRows.push([label, `+${value}%`, undefined]);
  }
  leftRows.forEach(([lb, val, tail], i) => {
    fieldRow(g, scene, layer, px + 12, rowY + i * rowH, lb, val, 34, 116, col, tail);
  });
  const rx = px + 214;
  attributeAllocator(g, scene, layer, rx, rowY, rowH, prog, col, () => rebuild(), readOnly);
  fieldRow(g, scene, layer, rx, rowY + 5 * rowH, "定力", "", 62, 92, col);
  layer.add(scene.add.text(rx, rowY + 6 * rowH + 4, "升级自动成长：四项各 +1", {
    fontFamily: SERIF, fontSize: "10px", color: "#655b48",
  }).setOrigin(0, 0.5));

  const labels = ["七十二变", "灵宝", "抗性", "人物技能", "坐骑", "作坊"];
  const bw = 106, gap = 12;
  const bx0 = px + (W - (3 * bw + 2 * gap)) / 2;
  labels.forEach((lb, i) => {
    const x = bx0 + (i % 3) * (bw + gap);
    const y = py + H - 72 + Math.floor(i / 3) * 36;
    g.fillStyle(TEAL, 0.95); g.fillRoundedRect(x, y, bw, 28, 4);
    g.lineStyle(1, 0x183f3c, 0.9); g.strokeRoundedRect(x + 0.5, y + 0.5, bw - 1, 27, 4);
    layer.add(scene.add.text(x + bw / 2, y + 14, lb, {
      fontFamily: SERIF, fontSize: "13px", color: TEAL_L,
    }).setOrigin(0.5));
    // 抗性按钮：弹出人物抗性窗口（位于面板左侧）
    if (lb === "抗性") {
      const z = scene.add.zone(x + bw / 2, y + 14, bw, 28).setInteractive({ useHandCursor: true });
      z.on("pointerdown", (pt: Phaser.Input.Pointer) => {
        pt.event.stopPropagation();
        if (!pt.leftButtonDown()) return;
        // 现场重算：面板开着时换装/加点后点击，显示的一定是当前正确属性
        const resistanceView = resistanceDataFor(unitId);
        openResistance(openHeroResistancePanel(scene, resistanceView.resistances, resistanceView.elements, depth + 1, resistanceView.spellPowerBySchool, px));
      });
      layer.add(z);
    }
  });
}
