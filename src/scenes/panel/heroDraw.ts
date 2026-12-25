import Phaser from "phaser";
/** 人物属性绘制（drawHero）。 */
import { RACE_CN, type PanelDrawCtx, attributeAllocator, fieldRow } from "./characterRows";
import { CLASSES, INITIAL_ATTRIBUTES, PLAYER_UNITS, playerStatsAt, unitDisplayName } from "../../data/units";
import type { UnitProgress } from "../../state/session";
import { equipmentLoadout, unitVitals } from "../../state/session";
import { loadoutBonuses } from "../../data/equipment";
import { unitAvatarKey, unitPortraitKey } from "../../render/standee";
import { SERIF } from "../../ui/theme";
import { openHeroResistancePanel } from "../HeroResistancePanel";
import type { ClassId } from "../../data/units";
export function drawHero(ctx: PanelDrawCtx): void {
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
