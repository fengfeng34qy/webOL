/** 法术整体演出：单体/群体飞弹、沧浪诀巨龙与终结演出。 */
import type { FxContext } from "./core";
import { ELEMENT_COLOR } from "../../ui/theme";
import Phaser from "phaser";
import type { Element } from "../../data/units";
import { orb, wave } from "./projectiles";
import { screenFlash, impactBurst } from "./popups";
import { castAura } from "./imageFx";

/** 五行单体法术：起手聚气 → 属性光球飞向目标 → 命中爆裂 */
export function spellSingle(fx: FxContext, 
  fromX: number, fromY: number, toX: number, toY: number, element: Element,
): Promise<void> {
  const color = ELEMENT_COLOR[element];
  castAura(fx, fromX, fromY, color, 58);
  return orb(fx, fromX, fromY, toX, toY, color, 12).then(() => {
    impactBurst(fx, toX, toY, color, 1, false);
  });
}

/**
 * 沧浪诀·九龙冰封：九条水龙从天而降俯冲向所有目标，水流凝冰、冰封爆发。
 * ——对应大话西游2龙宫「九龙冰封」：巨大水流化作冰块袭击并冰封敌人。
 * 每条龙是一条 S 形摆动的冰蓝龙身 + 龙头，从画面上方俯冲到指定目标点。
 */
export function canglangDragons(fx: FxContext, 
  targets: Array<{ x: number; y: number }>,
  fromX = 480,
): Promise<void> {
  const DEEP = 0x2f7fbf;  // 深水蓝
  const WAVE = 0x6fc8f0;  // 浪花蓝
  const ICE = 0xaee6ff;   // 冰蓝
  const FOAM = 0xe8f8ff;  // 泡沫白
  const depths = fx.depth;

  // 九条龙：均匀分配到目标（目标少时多条龙砸同一目标，形成合围）
  const DRAGONS = 9;
  const flights: Promise<void>[] = [];
  for (let d = 0; d < DRAGONS; d++) {
    const target = targets.length ? targets[d % targets.length] : { x: fromX, y: 270 };
    const startX = 90 + ((d * 103) % 780); // 天穹各方位
    const startY = -50 - (d % 3) * 26;
    const endX = target.x + (Math.random() - 0.5) * 30;
    const endY = target.y - 40 + (Math.random() - 0.5) * 16;
    const delay = d * 45 + Math.random() * 40;

    // 龙身：用一串重叠的圆点组成连续水龙，沿俯冲方向带 S 形摆动
    const body = fx.scene.add.container(startX, startY).setDepth(depths);
    const segments = 18;
    const nodes: Phaser.GameObjects.Arc[] = [];
    for (let s = 0; s < segments; s++) {
      const t = s / (segments - 1);
      // 龙头粗、龙尾细，圆点重叠（间距7 < 半径和）形成连绵龙身
      const r = (s === 0 ? 12 : 5 + (1 - t) * 7) * (1 - t * 0.45);
      const col = s < 2 ? FOAM : s < 5 ? ICE : s % 2 ? WAVE : DEEP;
      const node = fx.scene.add
        .circle(0, s * 7, r, col, 0.9 - t * 0.3)
        .setBlendMode(Phaser.BlendModes.ADD);
      nodes.push(node);
      body.add(node);
    }
    // 龙角/须：两根向前的小尖刺
    const horn = fx.scene.add.graphics();
    horn.fillStyle(FOAM, 0.9);
    horn.fillPoints([
      new Phaser.Math.Vector2(-10, 2), new Phaser.Math.Vector2(-16, -16), new Phaser.Math.Vector2(-3, -4),
    ], true);
    horn.fillPoints([
      new Phaser.Math.Vector2(10, 2), new Phaser.Math.Vector2(16, -16), new Phaser.Math.Vector2(3, -4),
    ], true);
    horn.setBlendMode(Phaser.BlendModes.ADD);
    body.add(horn);
    body.setRotation(Math.PI); // 龙头朝下俯冲

    flights.push(new Promise<void>((resolve) => {
      // 俯冲：Cubic.easeIn 加速下坠，龙身在 onUpdate 里做 S 形摆动
      fx.scene.tweens.add({
        targets: body,
        x: endX,
        y: endY,
        duration: fx.d(420 + Math.random() * 120),
        delay: fx.d(delay),
        ease: "Cubic.easeIn",
        onUpdate: (tw) => {
          // 龙身节点 S 形摆动
          const p = tw.progress;
          nodes.forEach((n, i) => {
            n.x = Math.sin(p * 12 + i * 0.7) * (4 - i * 0.25);
          });
        },
        onComplete: () => {
          // 龙头触地：散成水花后销毁
          for (let k = 0; k < 5; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = fx.scene.add
              .circle(endX, endY, 2 + Math.random() * 3, k % 2 ? ICE : FOAM, 0.9)
              .setDepth(depths + 1)
              .setBlendMode(Phaser.BlendModes.ADD);
            fx.scene.tweens.add({
              targets: sp,
              x: endX + Math.cos(a) * 26,
              y: endY + Math.sin(a) * 20,
              alpha: 0,
              duration: fx.d(260),
              onComplete: () => sp.destroy(),
            });
          }
          body.destroy(true);
          resolve();
        },
      });
    }));
  }

  // 全场冰蓝闪光压场
  screenFlash(fx, ICE, 0.2);
  return Promise.all(flights).then(() => undefined);
}

/**
 * 沧浪诀命中：冰封爆发——地面冰柱升起后炸裂 + 冰晶四散 + 冰封罩。
 * 每个被命中目标都会调用，形成群体冰封而非单点命中。
 */
export function canglangImpact(fx: FxContext, x: number, y: number): void {
  const WAVE = 0x6fc8f0;
  const ICE = 0xaee6ff;
  const FOAM = 0xe8f8ff;

  // 1) 地面冰柱升起（尖锐菱形冰锥，从下往上刺出）
  for (let i = 0; i < 5; i++) {
    const ox = (i - 2) * 13 + (Math.random() - 0.5) * 8;
    const tall = 34 + Math.random() * 30;
    const spike = fx.scene.add.graphics().setDepth(fx.depth + 1);
    spike.fillStyle(i % 2 ? ICE : WAVE, 0.92);
    spike.fillPoints([
      new Phaser.Math.Vector2(0, -tall),      // 尖顶
      new Phaser.Math.Vector2(6, 6),          // 右底
      new Phaser.Math.Vector2(-6, 6),         // 左底
    ], true);
    spike.setPosition(x + ox, y + 30).setScale(1, 0.1).setBlendMode(Phaser.BlendModes.ADD);
    fx.scene.tweens.add({
      targets: spike,
      scaleY: 1,
      duration: fx.d(200),
      delay: fx.d(i * 25),
      ease: "Back.easeOut",
      onComplete: () => {
        // 冰柱炸裂
        fx.scene.tweens.add({
          targets: spike,
          alpha: 0,
          scaleY: 0.4,
          y: spike.y - 12,
          duration: fx.d(300),
          ease: "Quad.easeOut",
          onComplete: () => spike.destroy(),
        });
      },
    });
  }

  // 2) 冰封罩：短暂包裹目标的半透明冰蓝椭圆，随后碎裂淡出
  const shell = fx.scene.add.graphics().setDepth(fx.depth);
  shell.fillStyle(ICE, 0.28);
  shell.fillEllipse(0, 0, 54, 92);
  shell.lineStyle(2, FOAM, 0.85);
  shell.strokeEllipse(0, 0, 54, 92);
  shell.setPosition(x, y).setScale(0.5).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  fx.scene.tweens.add({
    targets: shell,
    scaleX: 1, scaleY: 1, alpha: 0.9,
    duration: fx.d(160),
    ease: "Cubic.easeOut",
    onComplete: () => {
      fx.scene.tweens.add({
        targets: shell,
        alpha: 0,
        scaleX: 1.2, scaleY: 1.1,
        duration: fx.d(340),
        ease: "Sine.easeOut",
        onComplete: () => shell.destroy(),
      });
    },
  });

  // 3) 冰晶炸裂：12 枚菱形碎冰四散
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
    const len = 8 + Math.random() * 8;
    const shard = fx.scene.add.graphics().setDepth(fx.depth + 2);
    shard.fillStyle(i % 3 === 0 ? FOAM : ICE, 0.95);
    shard.fillPoints([
      new Phaser.Math.Vector2(len, 0),
      new Phaser.Math.Vector2(0, -3.2),
      new Phaser.Math.Vector2(-len * 0.5, 0),
      new Phaser.Math.Vector2(0, 3.2),
    ], true);
    shard.setPosition(x, y).setRotation(a).setBlendMode(Phaser.BlendModes.ADD);
    const dist = 42 + Math.random() * 38;
    fx.scene.tweens.add({
      targets: shard,
      x: x + Math.cos(a) * dist,
      y: y + Math.sin(a) * dist,
      rotation: a + 1.2,
      alpha: 0,
      duration: fx.d(440 + Math.random() * 200),
      ease: "Quad.easeOut",
      onComplete: () => shard.destroy(),
    });
  }

  // 4) 扩散冰环
  const ring = fx.scene.add.graphics().setDepth(fx.depth);
  ring.lineStyle(3, WAVE, 0.85);
  ring.strokeEllipse(0, 0, 24, 12);
  ring.setPosition(x, y).setScale(0.4).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  fx.scene.tweens.add({
    targets: ring,
    scaleX: 5, scaleY: 2.6, alpha: 0.8,
    duration: fx.d(280),
    ease: "Cubic.easeOut",
    onComplete: () => {
      fx.scene.tweens.add({
        targets: ring, alpha: 0, duration: fx.d(300),
        onComplete: () => ring.destroy(),
      });
    },
  });
}

/** 五行群体法术：起手聚气 → 向所有目标同时射出光球 → 场地波纹 */
export function spellAll(fx: FxContext, 
  fromX: number, fromY: number, targets: Array<{ x: number; y: number }>, element: Element,
): Promise<void> {
  const color = ELEMENT_COLOR[element];
  castAura(fx, fromX, fromY, color, 72);
  return Promise.all(
    targets.map((t) => orb(fx, fromX, fromY, t.x, t.y, color, 10).then(() => {
      impactBurst(fx, t.x, t.y, color, 0, false);
    })),
  ).then(() => {
    const dir = targets.length ? Math.sign(targets[0].x - fromX) || 1 : 1;
    wave(fx, fromX, fromY, dir, color, 110);
  });
}
