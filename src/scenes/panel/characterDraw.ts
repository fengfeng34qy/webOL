import Phaser from "phaser";
/** 召唤兽属性绘制与内容分派（drawContent / drawPet）。 */
import { PET_IDLE_CHANGED, type PanelDrawCtx, attributeAllocator, fieldRow } from "./characterRows";
import { drawHero } from "./heroDraw";
import { openPetItemPanel } from "../PetItemPanel";
import { sessionService } from "../../systems/sessionService";
import { unitTexKey } from "../../render/standee";
import { equipmentLoadout, unitVitals } from "../../state/session";
import { loadoutBonuses } from "../../data/equipment";
import { PLAYER_UNITS, playerStatsAt } from "../../data/units";
import { SERIF } from "../../ui/theme";
import { openHeroResistancePanel } from "../HeroResistancePanel";
import type { ClassId } from "../../data/units";
export function drawContent(ctx: PanelDrawCtx): void {
  const isPet = (PLAYER_UNITS[ctx.unitId]?.classId ?? "xian") === "chongwu";
  if (isPet) drawPet(ctx);
  else drawHero(ctx);
}

/* ============ 召唤兽面板 ============ */
export function drawPet(ctx: PanelDrawCtx): void {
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
