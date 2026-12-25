/** 全局视觉主题的唯一来源：字体、色板、五行配色。 */
import type { Element } from "../data/units";

/** 宋体系（标题 / 大字号古风文字） */
export const SERIF = '"Songti SC","STSong","Noto Serif SC","SimSun","Source Han Serif SC",serif';
/** 宋体系紧凑写法（DOM 指令菜单等 CSS 场景） */
export const SERIF_COMPACT = '"Songti SC","STSong","Noto Serif SC","SimSun",serif';
/** 黑体系（≤12px 小字号，笔画均匀更清晰） */
export const UI_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';

/** 墨金基础色（Phaser Graphics 0xRRGGBB） */
export const GOLD = 0xe8d9a0;
export const INK = 0x071017;
export const SEAL = 0xa8382c;

/** 常用文字色（CSS） */
export const TEXT_GOLD = "#e8c868";
export const TEXT_LIGHT = "#f2e8d6";

/** 羊皮纸道具栏面板配色 */
export const PARCH = 0xd9c9a3;
export const PARCH_D = 0xc4b189;
export const FRAME_BROWN = 0x6b4a2a;
export const INK_TEXT = "#3a2a18";
export const CELL_BG = 0x1c1c1c;
export const CELL_EDGE = 0x8a7a5a;

/** 五行特效配色（Phaser 用） */
export const ELEMENT_COLOR: Record<Element, number> = {
  metal: 0xf0d080,
  wood: 0x8fd48a,
  water: 0x7fc8f0,
  fire: 0xff8a5c,
  earth: 0xd9b57a,
};

/** 五行指令菜单配色（DOM CSS 用） */
export const ELEMENT_CSS: Record<Element, { bg: string; line: string; text: string }> = {
  metal: { bg: "#2a2140", line: "#9b83c7", text: "#e6dcff" },
  wood: { bg: "#173329", line: "#69ad83", text: "#d9f6df" },
  water: { bg: "#152c40", line: "#6ca8d8", text: "#dcefff" },
  fire: { bg: "#3a1c1a", line: "#d07b5c", text: "#ffe0cf" },
  earth: { bg: "#33291a", line: "#c2a162", text: "#f5e8c8" },
};
