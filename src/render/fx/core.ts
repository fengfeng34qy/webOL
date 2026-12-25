/** 战斗特效层核心上下文：场景、倍速换算与粒子爆发工厂。 */
import Phaser from "phaser";

export interface BurstConfig {
  count: number;
  speedMin: number;
  speedMax: number;
  lifetime: number;
  scaleStart: number;
  alphaStart: number;
  angleMin?: number;
  angleMax?: number;
  gravityY?: number;
  ult?: boolean;
  depth?: number;
}

export interface FxContext {
  scene: Phaser.Scene;
  depth: number;
  ultDepth: number;
  speedFn: () => number;
  /** 按当前播放倍速换算毫秒（>=1） */
  d(ms: number): number;
  /** 普通/绝技分层深度 */
  useDepth(ult: boolean): number;
  makeBurst(x: number, y: number, color: number, cfg: BurstConfig): Phaser.GameObjects.Particles.ParticleEmitter;
}

export class FxCore implements FxContext {
  scene: Phaser.Scene;
  depth: number;
  ultDepth: number;
  speedFn: () => number;

  constructor(scene: Phaser.Scene, speedFn: () => number = () => 1, depthBase = 34) {
    this.scene = scene;
    this.speedFn = speedFn;
    this.depth = depthBase;
    this.ultDepth = depthBase + 22;
  }

  d(ms: number): number {
    return Math.max(1, ms / Math.max(0.1, this.speedFn()));
  }

  useDepth(ult: boolean): number {
    return ult ? this.ultDepth : this.depth;
  }

  makeBurst(x: number, y: number, color: number, cfg: BurstConfig): Phaser.GameObjects.Particles.ParticleEmitter {
  const cap = cfg.count + 8;
  const emitter = this.scene.add.particles(x, y, "glow", {
    tint: color,
    blendMode: Phaser.BlendModes.ADD,
    speed: { min: cfg.speedMin, max: cfg.speedMax },
    angle: { min: cfg.angleMin ?? 0, max: cfg.angleMax ?? 360 },
    lifespan: this.d(cfg.lifetime),
    scale: { start: cfg.scaleStart, end: 0 },
    alpha: { start: cfg.alphaStart, end: 0 },
    gravityY: cfg.gravityY ?? 0,
    emitting: false,
    maxAliveParticles: cap,
  });
  emitter.setDepth(cfg.depth ?? this.useDepth(!!cfg.ult));
  emitter.reserve(cap);
  emitter.explode(cfg.count);
  // 寿命结束后销毁发射器，避免残留（面板关闭也会按 depth 区间清理）
  this.scene.time.delayedCall(this.d(cfg.lifetime) + 140, () => {
    if (emitter.active) emitter.destroy();
  });
  return emitter;
  }
}
