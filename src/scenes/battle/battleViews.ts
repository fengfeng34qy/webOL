import Phaser from "phaser";
/** 战场视图：单位立绘装配、初始属性同步、入场演出。 */
import type { BattleScene } from "../BattleScene";
import { FEET_Y, NEIDAN_ARRAY_FLATTEN, NEIDAN_ARRAY_PERIOD_MS, NEIDAN_ARRAY_SIZE, UnitView, slotPositionByIndex } from "./battleDefs";
import { DamageFloats } from "../../render/damageFloats";
import type { EnemyCatalog, PlayerSlot, UnitRuntime } from "../../systems/battle";
import { NEIDAN_ARRAY_KEYS } from "../../render/neidanArrayArt";
import { SERIF } from "../../ui/theme";
import { ThreeFxLayer } from "../../render/threeFx";
import { addGroundPool, swashTexture } from "../../render/battleArt";
import { buildUnits } from "../../systems/battle";
import { createActorRig } from "../../render/actor";
import { diagSlot, slotForCount } from "../../state/formation";

/** 懒获取统一飘字层，挂在 Phaser canvas 的父容器上 */
export function getDamageFloats(scene: BattleScene): DamageFloats {
  if (!scene.damageFloats) {
    const parent = scene.game.canvas.parentElement ?? document.body;
    scene.damageFloats = new DamageFloats(parent, 960, 540);
  }
  return scene.damageFloats;
}

/** 懒获取 Three 特效叠层，挂在 Phaser canvas 的父容器上 */
export function getThreeFx(scene: BattleScene): ThreeFxLayer {
  if (!scene.threeFx) {
    const parent = scene.game.canvas.parentElement ?? document.body;
    scene.threeFx = new ThreeFxLayer(parent);
  }
  return scene.threeFx;
}

export async function playIntro(scene: BattleScene, chapterTitle: string, levelName: string): Promise<void> {
  const c = scene.add.container(480, 248).setDepth(74).setAlpha(0);
  const swash = scene.add.image(0, 0, swashTexture()).setDisplaySize(720, 220).setAlpha(0.82);
  const kicker = scene.add
    .text(0, -76, "第 一 章", { fontFamily: SERIF, fontSize: "12px", color: "#b99a61" })
    .setOrigin(0.5);
  const title = scene.add
    .text(0, -18, chapterTitle, { fontFamily: SERIF, fontSize: "40px", color: "#ece2c8" })
    .setOrigin(0.5)
    .setScale(0.94);
  const rule = scene.add.rectangle(0, 24, 210, 1, 0xe8d9a0, 0.5);
  const sub = scene.add
    .text(0, 48, levelName, { fontFamily: SERIF, fontSize: "14px", color: "#93a8ba" })
    .setOrigin(0.5);
  c.add([swash, kicker, title, rule, sub]);
  await new Promise<void>((resolve) => {
    scene.tweens.add({
      targets: c,
      alpha: 1,
      duration: 380 / scene.speed(),
      ease: "Cubic.easeOut",
      onComplete: () => resolve(),
    });
  });
  await scene.delay(760);
  await new Promise<void>((resolve) => {
    scene.tweens.add({
      targets: c,
      alpha: 0,
      duration: 340 / scene.speed(),
      ease: "Cubic.easeIn",
      onComplete: () => {
        c.destroy();
        resolve();
      },
    });
  });
}

export function syncInitialStats(scene: BattleScene, 
  players: PlayerSlot[],
  enemies: Array<{ unitId: string; row: number; col: number }>,
  catalog: EnemyCatalog,
  seed: number,
): void {
  const units = buildUnits({ seed, players, enemies }, catalog);
  for (const u of units) {
    const v = scene.views.get(u.uid);
    if (v) {
      v.runtime = u;
      v.ghostPct = u.maxHp > 0 ? u.hp / u.maxHp : 0;
      v.hpBar.clear();
      scene.drawBars(v);
      if (!u.alive) void scene.death(v);
    }
  }
}

export function createView(scene: BattleScene, 
  rt: UnitRuntime,
  color: number,
  origin: { x: number; y: number },
  row: number,
  col: number,
  isEnemy: boolean,
  bodyScale = 1,
  memberIndex?: number,
  memberCount?: number,
  gridPos?: { x: number; y: number },
): UnitView {
  // 大话2 两列阵型优先；否则回退旧斜排
  const pos = gridPos ?? (() => {
    const s = memberIndex !== undefined && memberCount !== undefined
      ? slotForCount(memberIndex, memberCount)
      : diagSlot(row, col);
    return slotPositionByIndex(origin, s);
  })();
  const x = pos.x;
  const y = pos.y;

  const root = scene.add.container(x, y).setDepth(10 + Math.round(y / 10));

  const feetY = FEET_Y;
  // 前排(col0)稍大、后排稍小，强化斜排纵深
  const standeeHeight = ([108, 100, 92][col] ?? 100) * bodyScale;
  addGroundPool(scene, x, y + feetY + 3, isEnemy ? 0x7080c0 : 0xffc07a, isEnemy ? 0.07 : 0.09);
  const rig = createActorRig(scene, root, rt.defId, {
    height: standeeHeight,
    flipX: !isEnemy,
    feetY,
    speed: () => scene.speed(),
  });
  const standee = rig?.standee ?? null;

  let flashRect: Phaser.GameObjects.Rectangle | null = null;
  if (!rig) {
    // ---- 回退：程序化小人 ----
    const body = scene.add.graphics();
    body.fillStyle(color, 1);
    body.fillRoundedRect(-14, -6, 28, 34, 6);
    body.fillStyle(0xf0d8b0, 1);
    body.fillCircle(0, -18, 13);
    body.lineStyle(2, 0x0b0e14, 1);
    body.strokeCircle(0, -18, 13);
    body.lineStyle(3, 0xffffff, 0.85);
    if (!isEnemy) {
      body.lineBetween(16, -4, 26, -22);
    } else if (isEnemy) {
      body.lineStyle(3, 0x6a2030, 1);
      body.lineBetween(-16, -4, -26, -16);
    }
    root.add(body);

    flashRect = scene.add
      .rectangle(0, 0, 40, 56, 0xffffff, 0)
      .setBlendMode(Phaser.BlendModes.ADD);
    root.add(flashRect);
  }

  const hpBar = scene.add.graphics();
  // drawBars 条块占 y-47..y-31；+29 使其底边落在头顶上方 4px
  if (standee) hpBar.setY(feetY - standeeHeight + 29);
  root.add(hpBar);

  const nameText = scene.add
    .text(0, feetY + 6, rt.name, {
      fontFamily: SERIF,
      fontSize: "12px",
      color: isEnemy ? "#dfb8b0" : "#d6e0ea",
    })
    .setOrigin(0.5)
    .setShadow(0, 1, "#000000", 3);
  root.add(nameText);

  const statusText = scene.add
    .text(0, feetY + 23, "", {
      fontFamily: SERIF,
      fontSize: "10px",
      color: "#d8b8ff",
    })
    .setOrigin(0.5)
    .setShadow(0, 1, "#000000", 3);
  root.add(statusText);

  // 内丹法阵：圆形纹理先旋转，再由外层容器压扁成椭圆，纹路整体沿环流转（逆时针 20s/圈）
  let neidanArray: Phaser.GameObjects.Image | null = null;
  let neidanArrayRoot: Phaser.GameObjects.Container | null = null;
  let neidanTw: Phaser.Tweens.Tween | undefined;
  const firstRealm = rt.neidanRealms[0];
  if (firstRealm && NEIDAN_ARRAY_KEYS[firstRealm]) {
    // 外壳只做压扁：scaleY<1 把圆转成椭圆；旋转发生在内部 Image，轮廓不会歪斜
    neidanArrayRoot = scene.add
      .container(x, y + feetY + -16)
      .setScale(1, NEIDAN_ARRAY_FLATTEN)
      .setDepth(9.6) // 脚下地面层：高于光池(9.5)、低于立绘 root(10+)，不遮挡角色
      .setAlpha(0.9);
    neidanArray = scene.add
      .image(0, 0, NEIDAN_ARRAY_KEYS[firstRealm])
      .setDisplaySize(NEIDAN_ARRAY_SIZE, NEIDAN_ARRAY_SIZE); // 正方形纹理，压扁后为 SIZE×(SIZE*FLATTEN)
    neidanArrayRoot.add(neidanArray);
    neidanTw = scene.tweens.add({
      targets: neidanArray,
      angle: -360, // 屏幕坐标 y 向下，负角度为逆时针
      duration: NEIDAN_ARRAY_PERIOD_MS,
      repeat: -1,
      ease: "Linear",
    });
  }

  const view: UnitView = {
    root,
    hpBar,
    nameText,
    statusText,
    standee,
    flashRect,
    runtime: rt,
    rig,
    ghostPct: 1,
    homeX: x,
    homeY: y,
    neidanArray,
    neidanArrayRoot,
    neidanTw,
  };
  scene.drawBars(view);

  return view;
}
