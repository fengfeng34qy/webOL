/** CC0 战斗采样清单：预取 ArrayBuffer，首次手势创建 AudioContext 后再解码。 */

export type CombatSampleKey =
  | "hit_light_01"
  | "hit_light_02"
  | "hit_light_03"
  | "hit_heavy_01"
  | "hit_heavy_02"
  | "hit_heavy_03"
  | "hit_blunt_01"
  | "hit_blunt_02"
  | "hit_blunt_03"
  | "hit_metal_01"
  | "hit_metal_02"
  | "hit_metal_03"
  | "whoosh_light_01"
  | "whoosh_light_02"
  | "whoosh_light_03"
  | "whoosh_heavy_01"
  | "whoosh_heavy_02"
  | "bow_release"
  | "body_fall";

const MANIFEST: Record<CombatSampleKey, string> = {
  hit_light_01: "assets/sfx/combat/hit_light_01.wav",
  hit_light_02: "assets/sfx/combat/hit_light_02.wav",
  hit_light_03: "assets/sfx/combat/hit_light_03.wav",
  hit_heavy_01: "assets/sfx/combat/hit_heavy_01.wav",
  hit_heavy_02: "assets/sfx/combat/hit_heavy_02.wav",
  hit_heavy_03: "assets/sfx/combat/hit_heavy_03.wav",
  hit_blunt_01: "assets/sfx/combat/hit_blunt_01.wav",
  hit_blunt_02: "assets/sfx/combat/hit_blunt_02.wav",
  hit_blunt_03: "assets/sfx/combat/hit_blunt_03.wav",
  hit_metal_01: "assets/sfx/combat/hit_metal_01.wav",
  hit_metal_02: "assets/sfx/combat/hit_metal_02.wav",
  hit_metal_03: "assets/sfx/combat/hit_metal_03.wav",
  whoosh_light_01: "assets/sfx/combat/whoosh_light_01.wav",
  whoosh_light_02: "assets/sfx/combat/whoosh_light_02.wav",
  whoosh_light_03: "assets/sfx/combat/whoosh_light_03.wav",
  whoosh_heavy_01: "assets/sfx/combat/whoosh_heavy_01.wav",
  whoosh_heavy_02: "assets/sfx/combat/whoosh_heavy_02.wav",
  bow_release: "assets/sfx/combat/bow_release.wav",
  body_fall: "assets/sfx/combat/body_fall.wav",
};

const raw = new Map<CombatSampleKey, ArrayBuffer>();
const decoded = new Map<CombatSampleKey, AudioBuffer>();
let prefetch: Promise<void> | null = null;
let decodePromise: Promise<void> | null = null;
let warned = false;

/** 尽早开始网络预取；失败时静默回退到合成层。 */
export function preloadCombatSamples(): Promise<void> {
  if (prefetch) return prefetch;
  const entries = Object.entries(MANIFEST) as Array<[CombatSampleKey, string]>;
  prefetch = Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        raw.set(key, await res.arrayBuffer());
      } catch {
        if (!warned) {
          warned = true;
          console.warn("[audio] combat samples unavailable, using synth fallback");
        }
      }
    }),
  ).then(() => undefined);
  return prefetch;
}

const TRIM_IMPULSES = new Set<CombatSampleKey>([
  "hit_light_01",
  "hit_light_02",
  "hit_light_03",
  "hit_heavy_01",
  "hit_heavy_02",
  "hit_heavy_03",
  "hit_blunt_01",
  "hit_blunt_02",
  "hit_blunt_03",
  "hit_metal_01",
  "hit_metal_02",
  "hit_metal_03",
  "body_fall",
]);

/**
 * 命中采样预裁切：去掉起音前的空白/弱起，把冲击瞬态对齐到 0ms。
 * 这是“音效与命中不同步”的关键修复——原始采样常带 20~90ms 预滚。
 */
function trimImpulse(ctx: AudioContext, buffer: AudioBuffer): AudioBuffer {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const threshold = 0.018;
  let first = buffer.length;
  let last = 0;

  for (let ch = 0; ch < channels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      if (Math.abs(d[i]) > threshold) {
        if (i < first) first = i;
        break;
      }
    }
    for (let i = d.length - 1; i >= 0; i--) {
      if (Math.abs(d[i]) > threshold) {
        if (i > last) last = i;
        break;
      }
    }
  }

  if (first >= last) return buffer;

  const preRoll = Math.floor(sr * 0.002);
  const tail = Math.floor(sr * 0.02);
  const start = Math.max(0, first - preRoll);
  const end = Math.min(buffer.length, last + tail);
  const len = end - start;
  if (len < 16) return buffer;

  const out = ctx.createBuffer(channels, len, sr);
  const fade = Math.max(1, Math.floor(sr * 0.002));
  for (let ch = 0; ch < channels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      let v = src[start + i];
      if (i < fade) v *= i / fade;
      const remain = len - i;
      if (remain < fade) v *= remain / fade;
      dst[i] = v;
    }
  }
  return out;
}

/** AudioContext 可用后解码全部采样；幂等。 */
export function decodeCombatSamples(ctx: AudioContext): Promise<void> {
  if (decodePromise) return decodePromise;
  decodePromise = (async () => {
    await preloadCombatSamples();
    await Promise.all(
      [...raw.entries()].map(async ([key, data]) => {
        try {
          const buf = await ctx.decodeAudioData(data.slice(0));
          decoded.set(key, TRIM_IMPULSES.has(key) ? trimImpulse(ctx, buf) : buf);
        } catch {
          /* 单个文件损坏不阻塞战斗 */
        }
      }),
    );
  })();
  return decodePromise;
}

export function combatSample(key: CombatSampleKey): AudioBuffer | undefined {
  return decoded.get(key);
}

export function combatSamplesReady(): boolean {
  return decoded.size > 0;
}
