/**
 * 生产级命中音效设计（分层冲击模型）。
 *
 * 一次命中 = 瞬态层（0ms，决定“打到了”）+ 材质层（打到什么）
 *          + 武器层（被什么打到）+ 低频层（重量）+ 受击人声（谁挨打）
 *          + 空间层（远近/混响）+ 暴击/击杀强调。
 *
 * 关键约束：所有“冲击”层必须与画面接触帧同一时间触发；采样在解码时已裁掉预滚。
 */

import { combatSample, type CombatSampleKey } from "./combatSamples";
import { noise, tone } from "./synth";

export type HitMaterial = "flesh" | "armor" | "blade" | "stone" | "wood" | "spirit";
export type HitWeapon = "fist" | "blade" | "blunt" | "claw" | "arrow" | "spirit";

export interface ImpactMix {
  bus: AudioNode;
  reverb: AudioNode;
}

export interface ImpactOpts {
  material: HitMaterial;
  weapon?: HitWeapon;
  /** 0.6 普攻 / 1.15 技能 / 1.7 绝技 */
  power: number;
  crit: boolean;
  kill: boolean;
  pan: number;
  row?: number;
  ranged?: boolean;
  /** 绝对 AudioContext 时间；不传则立即触发 */
  when?: number;
  /** 多段连击的音高变化（1 = 原始） */
  variant?: number;
  /** 受击人声强度 0..1；0 = 无人声 */
  voice?: number;
  /** 人声音高倍率（男低/女高/妖低吼） */
  voicePitch?: number;
}

const FLESH_LIGHT: CombatSampleKey[] = ["hit_light_01", "hit_light_02", "hit_light_03"];
/** hit_heavy_01 与 body_fall 同源，避免把倒地声当成重击 */
const FLESH_HEAVY: CombatSampleKey[] = ["hit_heavy_02", "hit_heavy_03"];
const BLUNT: CombatSampleKey[] = ["hit_blunt_01", "hit_blunt_02", "hit_blunt_03"];
const METAL: CombatSampleKey[] = ["hit_metal_01", "hit_metal_02", "hit_metal_03"];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

interface Route {
  out: GainNode;
}

function route(ctx: AudioContext, mix: ImpactMix, pan: number, wet: number): Route {
  const out = ctx.createGain();
  const panner = ctx.createStereoPanner();
  panner.pan.value = clamp(pan, -0.86, 0.86);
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
  src.playbackRate.value = clamp(rate, 0.55, 1.8);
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

function sub(
  ctx: AudioContext,
  when: number,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  dest: AudioNode,
): void {
  tone(ctx, { type: "sine", f0, f1, dur, vol, when, attack: 0.002, dest });
}

function defaultWeapon(material: HitMaterial): HitWeapon {
  switch (material) {
    case "blade":
      return "blade";
    case "armor":
    case "stone":
    case "wood":
      return "blunt";
    case "spirit":
      return "spirit";
    default:
      return "fist";
  }
}

/** 受击人声：两段共振峰 + 下滑音高，短促、不喧宾夺主。 */
function voiceLayer(
  ctx: AudioContext,
  when: number,
  material: HitMaterial,
  power: number,
  amount: number,
  dest: AudioNode,
  pitch: number,
): void {
  const p = clamp(pitch, 0.65, 1.55);
  const formantA = ctx.createBiquadFilter();
  formantA.type = "bandpass";
  formantA.frequency.value = 560 * p;
  formantA.Q.value = 3.2;
  formantA.connect(dest);
  const formantB = ctx.createBiquadFilter();
  formantB.type = "bandpass";
  formantB.frequency.value = 1160 * p;
  formantB.Q.value = 4.2;
  formantB.connect(dest);

  const vol = 0.045 * amount * clamp(power, 0.5, 1.7);

  if (material === "spirit") {
    tone(ctx, {
      type: "sine",
      f0: 330 * p,
      f1: 176 * p,
      dur: 0.28,
      vol: vol * 0.85,
      when,
      attack: 0.012,
      dest: formantA,
    });
    noise(ctx, {
      dur: 0.26,
      vol: vol * 0.5,
      filter: "bandpass",
      f0: 1800 * p,
      f1: 720 * p,
      q: 2.4,
      when,
      dest: formantB,
    });
    return;
  }

  tone(ctx, {
    type: "sawtooth",
    f0: 166 * p,
    f1: 96 * p,
    dur: 0.17,
    vol,
    when,
    attack: 0.006,
    dest: formantA,
  });
  tone(ctx, {
    type: "triangle",
    f0: 192 * p,
    f1: 110 * p,
    dur: 0.14,
    vol: vol * 0.55,
    when,
    dest: formantB,
  });
  noise(ctx, {
    dur: 0.13,
    vol: vol * 0.45,
    filter: "bandpass",
    f0: 720 * p,
    f1: 360 * p,
    q: 1.6,
    when,
    dest: formantA,
  });
}

export function impactSfx(ctx: AudioContext, mix: ImpactMix, o: ImpactOpts): void {
  const t = Math.max(ctx.currentTime + 0.001, o.when ?? ctx.currentTime + 0.001);
  const power = clamp(o.power, 0.45, 2.2);
  const row = clamp(o.row ?? 0, 0, 2);
  const rowLp = [13000, 9800, 7000][row];
  const wet = o.material === "spirit" ? 0.48 : o.crit ? 0.26 : 0.14;
  const { out } = route(ctx, mix, o.pan, wet);
  const weapon = o.weapon ?? defaultWeapon(o.material);
  const variant = o.variant ?? 1;
  const rate = clamp(rand(0.94, 1.06) * variant, 0.65, 1.45);
  const heavy = power >= 1.05;
  const ranged = o.ranged ?? weapon === "arrow";

  // ---- 1. 0ms 瞬态：先让耳朵“打到” ----
  const transientHp = ranged ? 4200 : weapon === "blade" ? 3400 : weapon === "claw" ? 3000 : 2400;
  noise(ctx, {
    dur: 0.016 + 0.012 * power,
    vol: 0.13 * power,
    filter: "highpass",
    f0: transientHp,
    q: 0.7,
    when: t,
    dest: out,
  });
  tone(ctx, {
    type: "sine",
    f0: 240 * rate,
    f1: 58,
    dur: 0.055,
    vol: 0.2 * power,
    when: t,
    attack: 0.001,
    dest: out,
  });

  // ---- 2. 材质采样：打到什么 ----
  let key: CombatSampleKey;
  let sampleVol = (0.28 + power * 0.12) * (ranged ? 0.82 : 1);
  switch (o.material) {
    case "flesh":
      key = pick(heavy ? FLESH_HEAVY : FLESH_LIGHT);
      break;
    case "armor":
      key = pick(METAL);
      break;
    case "blade":
      key = pick(METAL);
      break;
    case "stone":
      key = pick(BLUNT);
      sampleVol *= 1.1;
      break;
    case "wood":
      key = pick(BLUNT);
      sampleVol *= 0.95;
      break;
    default:
      key = "hit_metal_03";
      sampleVol *= 0.72;
      break;
  }

  const sampleRate =
    o.material === "stone" ? 0.78 : o.material === "spirit" ? 0.66 : o.material === "blade" ? 1.04 : 1;
  sample(ctx, key, t, rate * sampleRate, sampleVol, out, { type: "lowpass", f: rowLp });

  if (o.material === "blade") {
    sample(ctx, pick(FLESH_LIGHT), t, rate * 1.02, sampleVol * 0.42, out, {
      type: "lowpass",
      f: rowLp,
    });
  }

  // ---- 3. 材质层：金属余响 / 石木闷响 / 灵体冷光 ----
  switch (o.material) {
    case "armor": {
      tone(ctx, {
        type: "triangle",
        f0: rand(1120, 1460) * rate,
        f1: 500,
        dur: 0.22,
        vol: 0.042,
        when: t,
        dest: out,
      });
      tone(ctx, {
        type: "triangle",
        f0: rand(1880, 2380) * rate,
        f1: 900,
        dur: 0.13,
        vol: 0.026,
        when: t,
        dest: out,
      });
      sub(ctx, t, 118, 40, 0.2, 0.18 * power, out);
      noise(ctx, {
        dur: 0.06,
        vol: 0.06,
        filter: "bandpass",
        f0: 2200,
        f1: 4200,
        q: 1.1,
        when: t,
        dest: out,
      });
      break;
    }
    case "blade": {
      tone(ctx, {
        type: "triangle",
        f0: rand(1900, 2600) * rate,
        f1: 880,
        dur: 0.16,
        vol: 0.032,
        when: t,
        dest: out,
      });
      sub(ctx, t, 150, 52, 0.14, 0.12 * power, out);
      noise(ctx, {
        dur: 0.05,
        vol: 0.05,
        filter: "highpass",
        f0: 3200,
        q: 0.8,
        when: t,
        dest: out,
      });
      break;
    }
    case "stone": {
      sub(ctx, t, 82, 30, 0.34, 0.3 * power, out);
      noise(ctx, {
        dur: 0.11,
        vol: 0.09,
        filter: "lowpass",
        f0: 900,
        f1: 160,
        q: 1.3,
        when: t,
        dest: out,
      });
      tone(ctx, { type: "triangle", f0: 160, f1: 60, dur: 0.18, vol: 0.05, when: t, dest: out });
      break;
    }
    case "wood": {
      tone(ctx, {
        type: "triangle",
        f0: 260 * rate,
        f1: 150,
        dur: 0.12,
        vol: 0.05,
        when: t,
        dest: out,
      });
      sub(ctx, t, 140, 50, 0.16, 0.14 * power, out);
      break;
    }
    case "spirit": {
      tone(ctx, {
        type: "sine",
        f0: 1046 * rate,
        f1: 523,
        dur: 0.5,
        vol: 0.03,
        when: t,
        dest: out,
      });
      tone(ctx, { type: "triangle", f0: 880, f1: 196, dur: 0.42, vol: 0.045, when: t, dest: out });
      sub(ctx, t, 132, 40, 0.42, 0.2 * power, out);
      noise(ctx, {
        dur: 0.4,
        vol: 0.035,
        filter: "bandpass",
        f0: 1800,
        f1: 4200,
        q: 1.6,
        when: t,
        dest: out,
      });
      break;
    }
    default: {
      noise(ctx, {
        dur: 0.06,
        vol: 0.06 * power,
        filter: "bandpass",
        f0: 700,
        f1: 1400,
        q: 1.2,
        when: t,
        dest: out,
      });
      sub(
        ctx,
        t,
        heavy ? 104 : 145,
        heavy ? 36 : 56,
        heavy ? 0.24 : 0.15,
        (heavy ? 0.24 : 0.15) * power,
        out,
      );
      break;
    }
  }

  // ---- 4. 武器层：剑 / 钝器 / 爪 / 箭 / 灵法 ----
  switch (weapon) {
    case "claw": {
      for (let i = 0; i < 3; i++) {
        noise(ctx, {
          dur: 0.035,
          vol: 0.045,
          filter: "bandpass",
          f0: 2400 + i * 500,
          f1: 1200 + i * 200,
          q: 2.2,
          when: t + i * 0.028,
          dest: out,
        });
      }
      break;
    }
    case "arrow": {
      tone(ctx, { type: "square", f0: 680, f1: 190, dur: 0.05, vol: 0.04, when: t, dest: out });
      noise(ctx, {
        dur: 0.04,
        vol: 0.05,
        filter: "highpass",
        f0: 3800,
        q: 0.8,
        when: t,
        dest: out,
      });
      break;
    }
    case "blunt": {
      sub(ctx, t, 160, 48, 0.13, 0.08 * power, out);
      noise(ctx, {
        dur: 0.07,
        vol: 0.05,
        filter: "lowpass",
        f0: 1400,
        f1: 300,
        q: 1.1,
        when: t,
        dest: out,
      });
      break;
    }
    case "blade": {
      noise(ctx, {
        dur: 0.05,
        vol: 0.05,
        filter: "bandpass",
        f0: 1800,
        f1: 4200,
        q: 1.2,
        when: t,
        dest: out,
      });
      break;
    }
    case "spirit": {
      tone(ctx, { type: "sine", f0: 1568, f1: 784, dur: 0.3, vol: 0.02, when: t, dest: out });
      break;
    }
    default:
      break;
  }

  // ---- 5. 受击人声：把“命中”与“人物”绑定 ----
  const voiceAmount =
    o.voice ?? (o.material === "flesh" ? 0.58 : o.material === "spirit" ? 0.3 : 0);
  if (voiceAmount > 0) {
    voiceLayer(
      ctx,
      t + 0.012,
      o.material,
      power,
      voiceAmount,
      out,
      (o.voicePitch ?? 1) * rate,
    );
  }

  // ---- 6. 暴击 / 击杀强调 ----
  if (o.crit) {
    tone(ctx, {
      type: "triangle",
      f0: rand(1500, 1900) * rate,
      f1: 620,
      dur: 0.28,
      vol: 0.05,
      when: t,
      dest: out,
    });
    sub(ctx, t, 170, 44, 0.24, 0.1, out);
    noise(ctx, {
      dur: 0.12,
      vol: 0.04,
      filter: "highpass",
      f0: 2600,
      q: 0.8,
      when: t,
      dest: out,
    });
  }

  if (o.kill) {
    sample(ctx, "body_fall", t + 0.035, rand(0.84, 0.94), 0.48, out, {
      type: "lowpass",
      f: 4200,
    });
    sub(ctx, t + 0.02, 64, 26, 0.46, 0.22, out);
    noise(ctx, {
      dur: 0.3,
      vol: 0.05,
      filter: "lowpass",
      f0: 700,
      f1: 120,
      when: t + 0.03,
      dest: out,
    });
    if (o.material === "flesh") {
      voiceLayer(ctx, t + 0.06, "flesh", 0.8, 0.35, out, 0.82);
    }
  }
}
