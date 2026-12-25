/** 大话2 原版法术施法音效映射：键为 game skillId，值为 public/assets 下的相对路径（wav 文件名 = 5 位特效编号去掉末位）。 */
import { audio } from "./AudioManager";

export const SPELL_CAST_SOUND: Record<string, string> = {
  /** 06050 天诛地灭 ← 0605.wav（仙族·天宫·雷系五阶） */
  tianzhudimie: "wav/magic/0605.wav",
};

/** 战斗开场预加载法术施法音效，避免首次施法时才拉取解码；加载失败静默，播放时再懒加载。 */
export function preloadSpellCastSounds(): void {
  for (const path of Object.values(SPELL_CAST_SOUND)) audio.preloadAsset(path);
}