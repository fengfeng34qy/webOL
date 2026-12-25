/** 背景音乐：加载 mp3 资源，经 Web Audio 总线循环播放（音量/静音沿用 AudioManager 的 bgmBus）。 */

export type BgmTrack = "calm" | "battle";

/** 轨道 → mp3 路径（public/assets/mp3 下的文件，打包后位于站点根）。
 *  场景/战斗原声均来自大话2官网。 */
const TRACK_SRC: Record<BgmTrack, string> = {
  calm: "assets/mp3/scene/长安.mp3",
  battle: "assets/mp3/battle/天穹.mp3",
};

interface Playback {
  el: HTMLAudioElement;
  node: MediaElementAudioSourceNode;
}

export class BgmPlayer {
  private track: BgmTrack | null = null;
  private playback: Playback | null = null;
  private fallbackTimer?: ReturnType<typeof setInterval>;

  constructor(
    private ctx: AudioContext,
    private dest: AudioNode,
  ) {}

  get current(): BgmTrack | null {
    return this.track;
  }

  play(track: BgmTrack): void {
    if (this.track === track && this.playback) return;
    this.stop();

    // 未配置音源的轨道（如 battle）保持静默，不报错
    const src = TRACK_SRC[track];
    if (!src) {
      this.track = null;
      return;
    }

    try {
      const el = new Audio(encodeURI(src));
      el.loop = true;
      el.preload = "auto";
      // MediaElementSource 只能对同一元素创建一次，这里每次新建元素故无冲突
      const node = this.ctx.createMediaElementSource(el);
      node.connect(this.dest);
      this.playback = { el, node };
      void el.play().catch(() => {
        // 自动播放被拦截或文件缺失：交给手势后 playBgm 再试；不阻塞游戏
      });
    } catch {
      this.playback = null;
    }
    this.track = track;
  }

  stop(): void {
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = undefined;
    }
    if (this.playback) {
      this.playback.el.pause();
      this.playback.el.currentTime = 0;
      try { this.playback.node.disconnect(); } catch { /* ignore */ }
      this.playback = null;
    }
    this.track = null;
  }
}
