/**
 * 战斗音效设计：
 * - 真实 CC0 采样负责材质与瞬态，程序化低频/空气层负责重量与空间；
 * - 每次命中按目标材质、力度、暴击、击杀分层，并按屏幕 x 做声像；
 * - 近排更亮、后排放远（低通 + 混响），多段连击做随机音高避免机械重复。
 */

import { combatSample, type CombatSampleKey } from "./combatSamples";
import { impactSfx, type HitMaterial, type ImpactOpts } from "./hitDesign";
import { noise, tone } from "./synth";

export type { HitMaterial, HitWeapon } from "./hitDesign";

export interface CombatMix {
  bus: AudioNode;
  reverb: AudioNode;
}

export type HitOpts = ImpactOpts;

const WHOOSH_LIGHT: CombatSampleKey[] = ["whoosh_light_01", "whoosh_light_02", "whoosh_light_03"];
const WHOOSH_HEAVY: CombatSampleKey[] = ["whoosh_heavy_01", "whoosh_heavy_02"];

/** 立绘/单位 → 命中材质；同一套音效通过 EQ/音高/叠层区分重量。 */
export function materialForUnit(defId: string): HitMaterial {
  switch (defId) {
    case "shituo":
      return "stone";
    case "jianxiake":
      return "blade";
    case "hutouguai":
      return "armor";
    case "hengpai":
    case "lieguan":
    case "yaojiang2":
      return "armor";
    case "yaojiang":
      return "blade";
    case "shiwang":
      return "spirit";
    case "xuanjiane":
    case "diasha":
    case "yaojun":
    case "langyao":
      return "flesh";
    default:
      return "flesh";
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** 1.6s 指数衰减脉冲响应：给金属/绝技一点山门混响。 */
export function createCombatReverb(ctx: AudioContext, dest: AudioNode): AudioNode {
  const len = Math.floor(ctx.sampleRate * 1.35);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.1) * (0.7 + 0.3 * Math.sin(i * 0.013 + ch));
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = 0.9;
  conv.connect(wet).connect(dest);
  const input = ctx.createGain();
  input.gain.value = 1;
  input.connect(conv);
  return input;
}

interface Route {
  out: GainNode;
}

function route(ctx: AudioContext, mix: CombatMix, pan: number, wet: number): Route {
  const out = ctx.createGain();
  const panner = ctx.createStereoPanner();
  panner.pan.value = clamp(pan, -0.82, 0.82);
  out.connect(panner).connect(mix.bus);
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    panner.connect(send).connect(mix.reverb);
  }
  return { out };
}

function sample(
  ctx: AudioContext,
  key: CombatSampleKey,
  when: number,
  rate: number,
  vol: number,
  dest: AudioNode,
  filter?: { type: BiquadFilterType; f: number; q?: number },
): boolean {
  const buf = combatSample(key);
  if (!buf) return false;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = clamp(rate, 0.5, 1.8);
  const g = ctx.createGain();
  g.gain.value = vol;
  let node: AudioNode = src;
  if (filter) {
    const bq = ctx.createBiquadFilter();
    bq.type = filter.type;
    bq.frequency.value = filter.f;
    bq.Q.value = filter.q ?? 0.9;
    node = node.connect(bq);
  }
  node.connect(g).connect(dest);
  src.start(when);
  src.stop(when + buf.duration / src.playbackRate.value + 0.03);
  return true;
}

function sub(ctx: AudioContext, when: number, f0: number, f1: number, dur: number, vol: number, dest: AudioNode): void {
  tone(ctx, { type: "sine", f0, f1, dur, vol, when, attack: 0.003, dest });
}

export function hitSfx(ctx: AudioContext, mix: CombatMix, o: HitOpts): void {
  impactSfx(ctx, mix, o);
}

export function swingSfx(
  ctx: AudioContext,
  mix: CombatMix,
  o: { heavy: boolean; pan: number; row?: number },
): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, 0.08);
  const heavy = o.heavy;
  sample(ctx, pick(heavy ? WHOOSH_HEAVY : WHOOSH_LIGHT), t, rand(0.92, 1.08), heavy ? 0.46 : 0.36, out, {
    type: "lowpass",
    f: [13000, 10000, 7600][clamp(o.row ?? 0, 0, 2)],
  });
  noise(ctx, {
    dur: heavy ? 0.26 : 0.18,
    vol: heavy ? 0.13 : 0.08,
    filter: "bandpass",
    f0: heavy ? 320 : 520,
    f1: heavy ? 1300 : 2400,
    q: 1.25,
    when: t,
    dest: out,
  });
  if (heavy) sub(ctx, t, 170, 62, 0.13, 0.07, out);
}

export function bowSfx(ctx: AudioContext, mix: CombatMix, o: { pan: number; draw: boolean }): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, 0.1);
  if (o.draw) {
    // 弓弦/木臂受力的吱呀声：带通噪声 + 低频滑音
    noise(ctx, { dur: 0.22, vol: 0.06, filter: "bandpass", f0: 380, f1: 720, q: 2.2, when: t, dest: out });
    tone(ctx, { type: "sawtooth", f0: 150, f1: 108, dur: 0.3, vol: 0.035, when: t, dest: out });
    return;
  }
  sample(ctx, "bow_release", t, rand(0.96, 1.05), 0.62, out, { type: "highpass", f: 180 });
  noise(ctx, { dur: 0.12, vol: 0.12, filter: "bandpass", f0: 900, f1: 2400, q: 1.1, when: t, dest: out });
  tone(ctx, { type: "sine", f0: 240, f1: 90, dur: 0.1, vol: 0.05, when: t, dest: out });
}

export function castSfx(
  ctx: AudioContext,
  mix: CombatMix,
  o: { pan: number; ultimate: boolean; spirit?: boolean },
): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, o.ultimate ? 0.4 : 0.2);
  if (o.ultimate) {
    // 绝技：低频钟鸣 + 金属采样拉长 + 上升气流
    sample(ctx, "hit_metal_03", t, 0.58, 0.42, out, { type: "lowpass", f: 2400 });
    tone(ctx, { type: "sine", f0: 92, f1: 34, dur: 1.15, vol: 0.28, when: t, dest: out });
    tone(ctx, { type: "triangle", f0: 370, f1: 740, dur: 0.7, vol: 0.06, when: t, dest: out });
    noise(ctx, { dur: 0.75, vol: 0.1, filter: "bandpass", f0: 240, f1: 2200, q: 1.4, when: t, dest: out });
    return;
  }
  const base = o.spirit ? 196 : 330;
  tone(ctx, { type: "triangle", f0: base, f1: base * 2, dur: 0.28, vol: 0.07, when: t, dest: out });
  noise(ctx, { dur: 0.24, vol: 0.055, filter: "bandpass", f0: 700, f1: 2400, q: 1.3, when: t, dest: out });
  if (o.spirit) tone(ctx, { type: "sine", f0: base * 3, f1: base, dur: 0.34, vol: 0.035, when: t, dest: out });
}

export function deathSfx(ctx: AudioContext, mix: CombatMix, o: { pan: number; heavy?: boolean }): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, 0.28);
  sample(ctx, "body_fall", t, rand(0.82, 0.92), o.heavy ? 0.62 : 0.48, out, { type: "lowpass", f: 3800 });
  sub(ctx, t, 72, 28, 0.5, o.heavy ? 0.26 : 0.18, out);
  noise(ctx, { dur: 0.34, vol: 0.06, filter: "lowpass", f0: 900, f1: 140, when: t + 0.03, dest: out });
}

export function footstepSfx(ctx: AudioContext, mix: CombatMix, o: { pan: number; heavy?: boolean }): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, 0.04);
  sample(ctx, "hit_light_03", t, rand(0.68, 0.78), o.heavy ? 0.16 : 0.1, out, { type: "lowpass", f: 900 });
  sub(ctx, t, 92, 46, 0.08, o.heavy ? 0.06 : 0.035, out);
  noise(ctx, { dur: 0.05, vol: 0.025, filter: "lowpass", f0: 1200, f1: 300, when: t, dest: out });
}

export function ultSfx(ctx: AudioContext, mix: CombatMix, o: { pan: number }): void {
  const t = ctx.currentTime + 0.002;
  const { out } = route(ctx, mix, o.pan, 0.42);
  sample(ctx, "hit_metal_03", t, 0.52, 0.5, out, { type: "lowpass", f: 2100 });
  tone(ctx, { type: "sine", f0: 78, f1: 30, dur: 1.3, vol: 0.34, when: t, dest: out });
  tone(ctx, { type: "triangle", f0: 1046, f1: 523, dur: 0.8, vol: 0.045, when: t, dest: out });
  noise(ctx, { dur: 0.9, vol: 0.08, filter: "bandpass", f0: 180, f1: 1600, q: 1.1, when: t, dest: out });
}
