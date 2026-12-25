/** Web Audio 合成原语：振荡器 / 噪声 / 包络，供 sfx.ts 与 bgm.ts 复用 */

export interface ToneOpts {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  dur: number;
  vol?: number;
  delay?: number;
  /** 绝对起始时间（默认当前时间），用于多轨精确对齐 */
  when?: number;
  /** 频率变化指数（默认 2 = 指数滑音） */
  curve?: number;
  attack?: number;
  /** 挂到哪个总线 */
  dest: AudioNode;
}

export interface NoiseOpts {
  dur: number;
  vol?: number;
  delay?: number;
  /** 绝对起始时间（默认当前时间） */
  when?: number;
  filter?: BiquadFilterType;
  f0?: number;
  f1?: number;
  q?: number;
  dest: AudioNode;
}

export function tone(ctx: AudioContext, o: ToneOpts): void {
  const t0 = (o.when ?? ctx.currentTime) + (o.delay ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const vol = o.vol ?? 0.3;
  const attack = o.attack ?? 0.004;
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.f0, t0);
  if (o.f1 !== undefined && o.f1 !== o.f0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur * (o.curve ?? 1));
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g).connect(o.dest);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

export function noise(ctx: AudioContext, o: NoiseOpts): void {
  const t0 = (o.when ?? ctx.currentTime) + (o.delay ?? 0);
  const dur = o.dur;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = o.filter ?? "lowpass";
  filter.frequency.setValueAtTime(o.f0 ?? 1800, t0);
  if (o.f1 !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur);
  }
  filter.Q.value = o.q ?? 1;

  const g = ctx.createGain();
  const vol = o.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  src.connect(filter).connect(g).connect(o.dest);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/** 简易反馈延时（给绝技轰鸣一点空间感） */
export function makeSpace(ctx: AudioContext, dest: AudioNode): AudioNode {
  const input = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.18;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2400;
  input.connect(dest);
  input.connect(delay);
  delay.connect(lp).connect(fb).connect(delay);
  delay.connect(wet).connect(dest);
  return input;
}
