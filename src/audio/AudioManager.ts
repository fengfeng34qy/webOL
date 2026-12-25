/** 音频管理器：AudioContext 生命周期（首次手势后创建）、静音持久化、BGM 切换、场景按钮绑定 */

import Phaser from "phaser";
import { BgmPlayer, type BgmTrack } from "./bgm";
import {
  bowSfx,
  castSfx,
  createCombatReverb,
  deathSfx,
  footstepSfx,
  hitSfx,
  swingSfx,
  ultSfx,
  type CombatMix,
  type HitOpts,
} from "./combat";
import { combatSamplesReady, decodeCombatSamples, preloadCombatSamples } from "./combatSamples";
import { playSfxRaw, playStar, type SfxName } from "./sfx";

const SETTINGS_KEY = "xiantu.settings.v1";

interface Settings {
  muted: boolean;
  /** 0..1，BGM 与音效独立音量 */
  bgm: number;
  sfx: number;
}

const clamp01 = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      return {
        muted: s.muted === true,
        bgm: clamp01(s.bgm, 0.32),
        sfx: clamp01(s.sfx, 0.9),
      };
    }
  } catch {
    /* ignore */
  }
  return { muted: false, bgm: 0.32, sfx: 0.9 };
}

function persist(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private combatBus: GainNode | null = null;
  private combatReverb: AudioNode | null = null;
  /** 静态音频文件（原版法术 wav 等）的加载 Promise 缓存，失败也缓存避免重复拉取/刷告警 */
  private assetLoads = new Map<string, Promise<AudioBuffer | null>>();
  private bgm: BgmPlayer | null = null;
  private settings = loadSettings();
  private gestureBound = false;
  /** 是否已发生过用户手势（自动播放策略闸门） */
  private gestureSeen = false;
  /** 手势前请求的 BGM，手势后补播 */
  private desiredBgm: BgmTrack | null = null;

  /** 注册首次手势监听；场景创建时调用 */
  ensure(): void {
    void preloadCombatSamples();
    if (this.gestureBound) return;
    this.gestureBound = true;
    const onGesture = (): void => {
      this.gestureSeen = true;
      const ctx = this.ensureCtx();
      if (ctx && this.desiredBgm) {
        this.bgm?.play(this.desiredBgm);
      }
    };
    document.addEventListener("pointerdown", onGesture);
    document.addEventListener("keydown", onGesture);
  }

  private ensureCtx(): AudioContext | null {
    this.ensure();
    if (!this.gestureSeen) return null; // 手势前不创建，规避 Chrome autoplay 警告
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.settings.sfx;
      this.sfxBus.connect(this.master);
      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = this.settings.bgm;
      this.bgmBus.connect(this.master);
      this.combatBus = this.ctx.createGain();
      this.combatBus.gain.value = this.settings.sfx;
      this.combatBus.connect(this.master);
      this.combatReverb = createCombatReverb(this.ctx, this.master);
      this.bgm = new BgmPlayer(this.ctx, this.bgmBus);
      void decodeCombatSamples(this.ctx);
      this.applyVolumes();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  get muted(): boolean {
    return this.settings.muted;
  }

  get volumes(): { bgm: number; sfx: number } {
    return { bgm: this.settings.bgm, sfx: this.settings.sfx };
  }

  toggleMute(): boolean {
    this.settings.muted = !this.settings.muted;
    persist(this.settings);
    this.applyVolumes();
    return this.settings.muted;
  }

  /** 设置分轨音量（0..1），立即生效并持久化；不解除静音。 */
  setVolume(track: "bgm" | "sfx", value: number): void {
    this.settings[track] = Math.max(0, Math.min(1, value));
    persist(this.settings);
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master || !this.bgmBus || !this.sfxBus || !this.combatBus) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 1, t, 0.02);
    this.bgmBus.gain.setTargetAtTime(this.settings.bgm, t, 0.02);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.02);
    this.combatBus.gain.setTargetAtTime(this.settings.sfx, t, 0.02);
  }

  play(name: SfxName): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || this.settings.muted) return;
    try {
      playSfxRaw(ctx, this.sfxBus, name);
    } catch {
      /* 合成失败不阻塞游戏 */
    }
  }

  private combatMix(): { ctx: AudioContext; mix: CombatMix } | null {
    const ctx = this.ensureCtx();
    if (!ctx || !this.combatBus || !this.combatReverb || this.settings.muted) return null;
    return { ctx, mix: { bus: this.combatBus, reverb: this.combatReverb } };
  }

  /** 命中：采样材质 + 合成低频/瞬态 + 声像；击杀时压低 BGM。 */
  hit(o: HitOpts): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      hitSfx(c.ctx, c.mix, o);
      if (o.kill) this.duckBgm(0.42, 0.5);
    } catch {
      /* 音频失败不阻塞战斗 */
    }
  }

  swing(o: { heavy: boolean; pan: number; row?: number }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      swingSfx(c.ctx, c.mix, o);
    } catch {
      /* ignore */
    }
  }

  bow(o: { pan: number; draw: boolean }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      bowSfx(c.ctx, c.mix, o);
    } catch {
      /* ignore */
    }
  }

  cast(o: { pan: number; ultimate: boolean; spirit?: boolean }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      castSfx(c.ctx, c.mix, o);
    } catch {
      /* ignore */
    }
  }

  /** 预加载 public/assets 下的静态音频文件（原版法术 wav 等），不播放；无音频上下文或失败时静默。 */
  preloadAsset(path: string): void {
    const ctx = this.ensureCtx();
    if (ctx) void this.loadAsset(ctx, path);
  }

  /**
   * 播放 public/assets 下的整段音频文件（如大话2 原版法术音效），走音效总线，
   * 遵守静音/音效音量设置；首次调用会拉取并解码缓存，解码完成后再播放。
   */
  playAsset(path: string, o: { pan?: number; volume?: number } = {}): void {
    if (this.settings.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    void this.loadAsset(ctx, path).then((buf) => {
      if (!buf || this.settings.muted) return;
      this.startAsset(ctx, buf, o);
    });
  }

  private loadAsset(ctx: AudioContext, path: string): Promise<AudioBuffer | null> {
    let p = this.assetLoads.get(path);
    if (!p) {
      p = fetch(`assets/${path}`)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((data) => ctx.decodeAudioData(data))
        .catch((err) => {
          console.warn(`[audio] 加载音频失败: assets/${path}`, err);
          return null;
        });
      this.assetLoads.set(path, p);
    }
    return p;
  }

  private startAsset(ctx: AudioContext, buf: AudioBuffer, o: { pan?: number; volume?: number }): void {
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = o.volume ?? 1;
      src.connect(gain);
      if (o.pan && typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, o.pan));
        gain.connect(panner).connect(this.sfxBus!);
      } else {
        gain.connect(this.sfxBus!);
      }
      src.start();
    } catch {
      /* 音频失败不阻塞战斗 */
    }
  }

  death(o: { pan: number; heavy?: boolean }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      deathSfx(c.ctx, c.mix, o);
    } catch {
      /* ignore */
    }
  }

  footstep(o: { pan: number; heavy?: boolean }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      footstepSfx(c.ctx, c.mix, o);
    } catch {
      /* ignore */
    }
  }

  ult(o: { pan: number }): void {
    const c = this.combatMix();
    if (!c) return;
    try {
      ultSfx(c.ctx, c.mix, o);
      this.duckBgm(0.34, 0.9);
    } catch {
      /* ignore */
    }
  }

  /** 绝技/击杀时短暂压低 BGM，再平滑恢复。 */
  duckBgm(amount = 0.42, hold = 0.4): void {
    if (!this.ctx || !this.bgmBus || !this.bgm?.current) return;
    const t = this.ctx.currentTime;
    const base = this.settings.bgm;
    this.bgmBus.gain.cancelScheduledValues(t);
    this.bgmBus.gain.setTargetAtTime(base * amount, t, 0.018);
    this.bgmBus.gain.setTargetAtTime(base, t + hold, 0.22);
  }

  get samplesReady(): boolean {
    return combatSamplesReady();
  }

  playStar(n: number): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || this.settings.muted) return;
    try {
      playStar(ctx, this.sfxBus, n);
    } catch {
      /* ignore */
    }
  }

  playBgm(track: BgmTrack | null): void {
    this.desiredBgm = track;
    const ctx = this.ensureCtx();
    if (!ctx || !this.bgm) return; // 手势后由 onGesture 补播
    if (track === null) {
      this.bgm.stop();
      return;
    }
    this.bgm.play(track);
  }

  /** 场景内所有可点 GameObject 统一挂点击音 */
  bindScene(scene: Phaser.Scene, opts: { hover?: boolean } = {}): void {
    scene.input.on("gameobjectdown", () => this.play("click"));
    if (opts.hover) {
      scene.input.on("gameobjectover", (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject) => {
        if (obj instanceof Phaser.GameObjects.Text) this.play("hover");
      });
    }
  }
}

export const audio = new AudioManager();
