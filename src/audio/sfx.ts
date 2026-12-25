/** 音效库：全部由 synth.ts 程序合成，零素材零版权 */

import { makeSpace, noise, tone } from "./synth";

export type SfxName =
  | "click"
  | "hover"
  | "page"
  | "whoosh"
  | "hit"
  | "crit"
  | "ult"
  | "death"
  | "round"
  | "rageReady"
  | "coin"
  | "levelup"
  | "victory"
  | "defeat"
  | "star"
  | "chime"
  | "stamp";

type Ctx = AudioContext;

function starDing(ctx: Ctx, dest: AudioNode, n: number): void {
  const base = 1174.66 * Math.pow(1.122, n); // 逐星升高
  tone(ctx, { type: "sine", f0: base, dur: 0.5, vol: 0.28, dest });
  tone(ctx, { type: "sine", f0: base * 2, dur: 0.35, vol: 0.1, dest });
}

const table: Record<SfxName, (ctx: Ctx, dest: AudioNode) => void> = {
  click: (ctx, dest) => {
    tone(ctx, { type: "square", f0: 920, f1: 640, dur: 0.07, vol: 0.16, dest });
    noise(ctx, { dur: 0.04, vol: 0.06, filter: "highpass", f0: 2500, dest });
  },
  hover: (ctx, dest) => {
    tone(ctx, { type: "sine", f0: 1250, dur: 0.04, vol: 0.06, dest });
  },
  page: (ctx, dest) => {
    noise(ctx, { dur: 0.09, vol: 0.1, filter: "bandpass", f0: 900, f1: 1600, q: 1.2, dest });
  },
  whoosh: (ctx, dest) => {
    noise(ctx, { dur: 0.16, vol: 0.22, filter: "bandpass", f0: 420, f1: 1500, q: 1.4, dest });
    tone(ctx, { type: "sine", f0: 220, f1: 440, dur: 0.12, vol: 0.08, dest });
  },
  hit: (ctx, dest) => {
    noise(ctx, { dur: 0.1, vol: 0.34, filter: "lowpass", f0: 2200, f1: 500, dest });
    tone(ctx, { type: "sine", f0: 190, f1: 55, dur: 0.14, vol: 0.4, dest });
  },
  crit: (ctx, dest) => {
    noise(ctx, { dur: 0.14, vol: 0.42, filter: "highpass", f0: 900, dest });
    noise(ctx, { dur: 0.12, vol: 0.3, filter: "lowpass", f0: 3500, f1: 700, dest });
    tone(ctx, { type: "square", f0: 340, f1: 70, dur: 0.18, vol: 0.2, dest });
    tone(ctx, { type: "sine", f0: 240, f1: 50, dur: 0.22, vol: 0.45, dest });
  },
  ult: (ctx, dest) => {
    const space = makeSpace(ctx, dest);
    noise(ctx, { dur: 0.5, vol: 0.4, filter: "lowpass", f0: 4200, f1: 260, dest: space });
    tone(ctx, { type: "sawtooth", f0: 160, f1: 42, dur: 0.55, vol: 0.3, dest: space });
    tone(ctx, { type: "sine", f0: 90, f1: 36, dur: 0.6, vol: 0.4, dest: space });
    tone(ctx, { type: "triangle", f0: 880, f1: 220, dur: 0.3, vol: 0.12, delay: 0.03, dest: space });
  },
  death: (ctx, dest) => {
    tone(ctx, { type: "sawtooth", f0: 300, f1: 48, dur: 0.38, vol: 0.22, dest });
    noise(ctx, { dur: 0.3, vol: 0.16, filter: "lowpass", f0: 1600, f1: 200, dest });
  },
  round: (ctx, dest) => {
    tone(ctx, { type: "sine", f0: 660, dur: 0.2, vol: 0.14, dest });
    tone(ctx, { type: "sine", f0: 880, dur: 0.3, vol: 0.14, delay: 0.09, dest });
  },
  rageReady: (ctx, dest) => {
    [880, 1108.7, 1318.5].forEach((f, i) => {
      tone(ctx, { type: "triangle", f0: f, dur: 0.22, vol: 0.14, delay: i * 0.06, dest });
    });
  },
  coin: (ctx, dest) => {
    tone(ctx, { type: "square", f0: 988, dur: 0.07, vol: 0.16, dest });
    tone(ctx, { type: "square", f0: 1318.5, dur: 0.14, vol: 0.16, delay: 0.07, dest });
  },
  levelup: (ctx, dest) => {
    [659.3, 784, 987.8, 1318.5].forEach((f, i) => {
      tone(ctx, { type: "triangle", f0: f, dur: 0.24, vol: 0.2, delay: i * 0.1, dest });
      tone(ctx, { type: "sine", f0: f * 2, dur: 0.18, vol: 0.07, delay: i * 0.1, dest });
    });
  },
  victory: (ctx, dest) => {
    const mel: Array<[number, number]> = [
      [523.3, 0],
      [659.3, 0.14],
      [784, 0.28],
      [1046.5, 0.42],
      [784, 0.6],
      [1046.5, 0.74],
    ];
    for (const [f, d] of mel) {
      tone(ctx, { type: "triangle", f0: f, dur: 0.3, vol: 0.2, delay: d, dest });
      tone(ctx, { type: "sine", f0: f / 2, dur: 0.3, vol: 0.1, delay: d, dest });
    }
    tone(ctx, { type: "sine", f0: 130.8, dur: 1.1, vol: 0.14, delay: 0.42, dest });
  },
  defeat: (ctx, dest) => {
    const mel: Array<[number, number]> = [
      [392, 0],
      [349.2, 0.22],
      [261.6, 0.44],
    ];
    for (const [f, d] of mel) {
      tone(ctx, { type: "triangle", f0: f, dur: 0.4, vol: 0.18, delay: d, dest });
    }
    tone(ctx, { type: "sine", f0: 130.8, dur: 0.9, vol: 0.12, delay: 0.44, dest });
  },
  star: (ctx, dest) => starDing(ctx, dest, 0),
  chime: (ctx, dest) => {
    // 磬声：基音 + 三度泛音 + 长尾
    tone(ctx, { type: "sine", f0: 1046.5, dur: 1.6, vol: 0.16, dest });
    tone(ctx, { type: "sine", f0: 1568, dur: 1.1, vol: 0.06, delay: 0.01, dest });
    tone(ctx, { type: "triangle", f0: 523.3, dur: 1.8, vol: 0.07, dest });
  },
  stamp: (ctx, dest) => {
    // 落印：低频闷响 + 短噪声
    tone(ctx, { type: "sine", f0: 150, f1: 62, dur: 0.16, vol: 0.3, dest });
    noise(ctx, { dur: 0.07, vol: 0.16, filter: "lowpass", f0: 1200, f1: 260, dest });
  },
};

/** 评星音：第 n 颗星（0 起）音高递增 */
export function playStar(ctx: Ctx, dest: AudioNode, n: number): void {
  starDing(ctx, dest, n);
}

export function playSfxRaw(ctx: Ctx, dest: AudioNode, name: SfxName): void {
  table[name](ctx, dest);
}
