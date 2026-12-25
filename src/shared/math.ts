/** 通用数学小工具：区间钳制 / 插值 / 缓动 / 分段归一化。 */

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 三次缓出：t∈[0,1] → [0,1] */
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/** 把 t 在 [start, end] 区间内归一化到 [0,1] 并钳制 */
export const segment = (t: number, start: number, end: number): number =>
  clamp((t - start) / (end - start), 0, 1);
