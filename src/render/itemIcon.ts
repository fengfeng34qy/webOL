/** 道具图标绘制：人物/召唤兽道具栏共用的程序化图标。 */
import Phaser from "phaser";

/**
 * 画召唤兽内丹丹丸（琥珀椭圆 + 左上高光），近似官方道具图标。
 * @param cx 格子中心 x
 * @param cy 格子中心 y
 * @param dy 图标相对中心的 y 偏移（人物栏 -4、召唤兽栏 -6，高光随之下移）
 */
export function drawNeidanPill(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  dy = -4,
): void {
  const y = cy + dy;
  g.fillStyle(0xC87A3C, 0.95);
  g.fillEllipse(cx, y, 18, 15);
  g.lineStyle(1.2, 0xffd9a0, 0.9);
  g.strokeEllipse(cx, y, 18, 15);
  g.fillStyle(0xfff2cc, 0.8);
  g.fillCircle(cx - 3, y - 4, 2.5);
}
