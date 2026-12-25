/** 战斗特效层对外门面（原 FxLayer 公共 API 不变）。 */
import Phaser from "phaser";
import type { Element } from "../../data/units";
import { FxCore } from "./core";
import { slashArc, impact, critBurst, shockwave, dust, crack, claw, speedLines } from "./primitives";
import { afterimage, hitFlash, castAura, embers } from "./imageFx";
import { arrow, orb, beam, wave } from "./projectiles";
import { screenFlash, skillPop, chargeAura, slashSweep, impactBurst } from "./popups";
import { jiaolongImpact, spellImpact } from "./elemental";
import { spellSingle, canglangDragons, canglangImpact, spellAll } from "./spells";

export class FxLayer {
  private fx: FxCore;

  constructor(scene: Phaser.Scene, speedFn: () => number = () => 1, depthBase = 34) {
    this.fx = new FxCore(scene, speedFn, depthBase);
  }

  slashArc(
      x: number,
      y: number,
      angle: number,
      color: number,
      opts: { radius?: number; width?: number; arc?: number; dir?: number; ult?: boolean; alpha?: number } = {},
    ): void { return slashArc(this.fx, x, y, angle, color, opts); }

  impact(x: number, y: number, color: number, power = 1): void { return impact(this.fx, x, y, color, power); }

  critBurst(x: number, y: number): void { return critBurst(this.fx, x, y); }

  shockwave(x: number, y: number, color: number, power = 1): void { return shockwave(this.fx, x, y, color, power); }

  dust(x: number, y: number, color: number, count = 8, spread = 74): void { return dust(this.fx, x, y, color, count, spread); }

  crack(x: number, y: number, color: number, width = 130): void { return crack(this.fx, x, y, color, width); }

  claw(x: number, y: number, color: number, spread = 44): void { return claw(this.fx, x, y, color, spread); }

  speedLines(fromX: number, fromY: number, toX: number, toY: number, color: number): void { return speedLines(this.fx, fromX, fromY, toX, toY, color); }

  afterimage(image: Phaser.GameObjects.Image, tint = 0x9fe8ff): void { return afterimage(this.fx, image, tint); }

  hitFlash(image: Phaser.GameObjects.Image): void { return hitFlash(this.fx, image); }

  castAura(x: number, y: number, color: number, radius = 62): void { return castAura(this.fx, x, y, color, radius); }

  embers(x: number, y: number, color: number, count = 10): void { return embers(this.fx, x, y, color, count); }

  arrow(fromX: number, fromY: number, toX: number, toY: number, color = 0x9fe8b0): Promise<void> { return arrow(this.fx, fromX, fromY, toX, toY, color); }

  orb(fromX: number, fromY: number, toX: number, toY: number, color = 0xc0a0ff, radius = 9): Promise<void> { return orb(this.fx, fromX, fromY, toX, toY, color, radius); }

  beam(fromX: number, fromY: number, toX: number, toY: number, color: number, width = 10): void { return beam(this.fx, fromX, fromY, toX, toY, color, width); }

  wave(x: number, y: number, dir: number, color: number, height = 90): void { return wave(this.fx, x, y, dir, color, height); }

  screenFlash(color: number, alpha = 0.35): void { return screenFlash(this.fx, color, alpha); }

  skillPop(x: number, y: number, text: string, color: string): void { return skillPop(this.fx, x, y, text, color); }

  chargeAura(x: number, y: number, color: number, tier: 0 | 1 | 2): void { return chargeAura(this.fx, x, y, color, tier); }

  slashSweep(x: number, y: number, dir: number, color: number, tier: 0 | 1 | 2): void { return slashSweep(this.fx, x, y, dir, color, tier); }

  impactBurst(x: number, y: number, color: number, tier: 0 | 1 | 2, crit: boolean): void { return impactBurst(this.fx, x, y, color, tier, crit); }

  jiaolongImpact(x: number, y: number): Promise<void> { return jiaolongImpact(this.fx, x, y); }

  spellImpact(x: number, y: number, skillId: string): void { return spellImpact(this.fx, x, y, skillId); }

  spellSingle(
      fromX: number, fromY: number, toX: number, toY: number, element: Element,
    ): Promise<void> { return spellSingle(this.fx, fromX, fromY, toX, toY, element); }

  canglangDragons(
      targets: Array<{ x: number; y: number }>,
      fromX = 480,
    ): Promise<void> { return canglangDragons(this.fx, targets, fromX); }

  canglangImpact(x: number, y: number): void { return canglangImpact(this.fx, x, y); }

  spellAll(
      fromX: number, fromY: number, targets: Array<{ x: number; y: number }>, element: Element,
    ): Promise<void> { return spellAll(this.fx, fromX, fromY, targets, element); }
}
