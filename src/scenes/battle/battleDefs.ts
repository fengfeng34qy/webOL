/** 战斗场景定义：站阵布局、特效配置、音效映射、视图结构。 */
import Phaser from "phaser";
import type { ClassId } from "../../data/units";
import type { HitMaterial, HitWeapon } from "../../audio/combat";
import type { UnitRuntime } from "../../systems/battle";
import type { ActorRig } from "../../render/actor";
import type { Standee } from "../../render/standee";
import type { FormationSlot } from "../../state/formation";

export interface BattleData {
  levelId: string;
  /** 缺省用默认阵型（已移除布阵界面） */
  formation?: FormationSlot[];
}

export const PLAYER_ORIGIN = { x: 720, y: 300 }; // 玩家在右
export const ENEMY_ORIGIN = { x: 240, y: 300 }; // 敌人在左
/** 斜向 5 位站阵：双方统一沿 "/" 排布（30°），实际 3v3 占中间 3 位 */
export const SLOT_X = 78;
export const SLOT_Y = 45; // 斜率 45/78 ≈ 30°
/** 槽位沿 "/" 斜线排布：槽越大越靠右上；双方同向，仅区域中心不同 */
export function slotPositionByIndex(
  origin: { x: number; y: number }, s: number,
): { x: number; y: number } {
  const x = origin.x + (s - 2) * SLOT_X;
  const y = origin.y - (s - 2) * SLOT_Y;
  return { x, y };
}

/**
 * 大话2 风格 10v10 两列斜阵：每方两列、每列 5 位，各沿"近垂直略右倾"的斜线排布。
 * 倾角按参考图绿色箭头：约 15°（相对垂直），即相邻位 x+18、y-70。
 * 我方（右）：人物列靠右、召唤兽列靠左（召唤兽在前/靠中央）；
 * 敌方（左）：人物列靠左、召唤兽列靠右（镜像，召唤兽同样靠中央）。
 * 同一 slot(0..4) 的人物与召唤兽横向并排一一对应；单人放中间 slot=2。
 *
 * slot 0=最后排(下方)，slot 4=最前排(上方)。
 */
export const GRID_STEP_X = 18; // 列内相邻位的水平偏移（轻微右倾）
export const GRID_STEP_Y = 70; // 列内相邻位的垂直间距（arctan(18/70)≈14.4°）
/** 立绘脚底在 root 容器内的 y 偏移（同时用于命中区换算） */
export const FEET_Y = 30;

/** 各列基准中心（slot=2 位）。召唤兽列相对人物列朝战场中央偏移 100px */
export const COL_BASE = {
  playerHero: { x: 720, y: 300 },
  playerPet: { x: 620, y: 300 },
  enemyHero: { x: 210, y: 300 },
  enemyPet: { x: 310, y: 300 },
};
export function gridPosition(isEnemy: boolean, isPet: boolean, slot: number): { x: number; y: number } {
  const s = Phaser.Math.Clamp(slot, 0, 4) - 2; // -2..2，中间为 0
  const base = isEnemy ? (isPet ? COL_BASE.enemyPet : COL_BASE.enemyHero)
                       : (isPet ? COL_BASE.playerPet : COL_BASE.playerHero);
  return { x: base.x + s * GRID_STEP_X, y: base.y - s * GRID_STEP_Y };
}

/** 玩家选择回合的倒计时（真实秒），超时自动普攻 */
export const TURN_TIMEOUT_SEC = 30;

/** 内丹法阵：圆形纹路整体逆时针流转，20 秒一圈 */
export const NEIDAN_ARRAY_PERIOD_MS = 20000;
/** 法阵显示边长（压扁前），较旧版 150 缩小一倍 */
export const NEIDAN_ARRAY_SIZE = 75;
/** 椭圆压扁比例：78/150，保持原观感 */
export const NEIDAN_ARRAY_FLATTEN = 78 / 150;

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface FxProfile {
  color: number;
  css: string;
  kind: "slash" | "wave" | "claw" | "crack" | "pierce";
  heavy: boolean;
}

export const CLASS_PROFILE: Record<ClassId, FxProfile> = {
  ren: { color: 0xe4c47f, css: "#ffe3a6", kind: "slash", heavy: false },
  mo: { color: 0xb983e6, css: "#dfb8ff", kind: "claw", heavy: true },
  xian: { color: 0x7fc8f0, css: "#b8e4ff", kind: "pierce", heavy: false },
  chongwu: { color: 0xd8ecf8, css: "#eaf6ff", kind: "claw", heavy: false },
};

export const SKILL_PROFILE: Record<string, FxProfile> = {
  guanyunjian: { color: 0x9ff0b4, css: "#c9ffd8", kind: "pierce", heavy: true },
  yaozhua: { color: 0xc08cff, css: "#d9bcff", kind: "claw", heavy: false },
  bolan: { color: 0xc08cff, css: "#d9bcff", kind: "wave", heavy: false },
  lieci: { color: 0xb48cff, css: "#d0baff", kind: "pierce", heavy: false },
  shikuilei: { color: 0xb8a98f, css: "#d8ccb6", kind: "crack", heavy: true },
  yaojiang: { color: 0xff7a5c, css: "#ffb09a", kind: "slash", heavy: true },
  shilingbo: { color: 0xb066ff, css: "#d8b0ff", kind: "wave", heavy: true },
  shixinkuangluan: { color: 0xd9a7ff, css: "#ead0ff", kind: "wave", heavy: false },
  bairimian: { color: 0x8fc7e8, css: "#c8e7ff", kind: "wave", heavy: false },
  simianchuge: { color: 0xd7bb73, css: "#f4dfa7", kind: "pierce", heavy: false },
  qiankunjiesu: { color: 0x8fe0c0, css: "#c8ffe8", kind: "wave", heavy: false },
  moshenfushen: { color: 0xef8f68, css: "#ffc2a5", kind: "crack", heavy: true },
  yanluozhuiming: { color: 0x9e6bd4, css: "#d8b3ff", kind: "claw", heavy: true },
  diyuliehuo: { color: 0xff6b35, css: "#ffb08a", kind: "crack", heavy: true },
  tianleinuhuo: { color: 0xff8747, css: "#ffc09b", kind: "wave", heavy: false },
  sanweizhenhuo: { color: 0xffa53d, css: "#ffd39a", kind: "wave", heavy: false },
  liehuojiaoyang: { color: 0xffc45c, css: "#ffe4a3", kind: "pierce", heavy: true },
  jiuyinchunhuo: { color: 0xb94bff, css: "#e2b7ff", kind: "wave", heavy: true },
  leitingpili: { color: 0xb99aff, css: "#e0d2ff", kind: "pierce", heavy: true },
  rizhaoguanghua: { color: 0xffe6a3, css: "#fff4cf", kind: "pierce", heavy: false },
  leishennuji: { color: 0xc49bff, css: "#e8d7ff", kind: "crack", heavy: true },
  dianshanleiming: { color: 0x9db8ff, css: "#d5e1ff", kind: "pierce", heavy: false },
  tianzhudimie: { color: 0xf1eaff, css: "#ffffff", kind: "crack", heavy: true },
  longjuanyuji: { color: 0x69c8f0, css: "#bceeff", kind: "wave", heavy: false },
  longtengshuijian: { color: 0x76dcf4, css: "#c9f5ff", kind: "wave", heavy: true },
  longxiaojiusian: { color: 0x4da9e8, css: "#b5e5ff", kind: "wave", heavy: true },
  jiaolongchuhai: { color: 0x55cbe8, css: "#bff4ff", kind: "wave", heavy: true },
  jiulongbingfeng: { color: 0x8fdcff, css: "#d5f5ff", kind: "wave", heavy: true },
};

export const YAO_PROFILE: FxProfile = { color: 0xc08cff, css: "#d9bcff", kind: "claw", heavy: false };
export const CONTROL_LABELS = { chaos: "混乱", sleep: "昏睡", seal: "封印" } as const;
export const BUFF_LABELS = { atk: "攻击", def: "防御", spd: "速度" } as const;

/** 技能 → 命中武器层，决定“剑入肉/钝器砸甲/爪撕/箭镞/灵法”的音色。 */
export const WEAPON_BY_SKILL: Record<string, HitWeapon> = {
  guanyunjian: "arrow",
  yaozhua: "claw",
  bolan: "spirit",
  lieci: "spirit",
  shikuilei: "blunt",
  yaojiang: "blade",
  shilingbo: "spirit",
};

export const WEAPON_BY_CLASS: Record<ClassId, HitWeapon> = {
  ren: "blade",
  mo: "blunt",
  xian: "spirit",
  chongwu: "claw",
};

export function weaponFor(
  material: HitMaterial,
  skillId: string,
  classId: ClassId | undefined,
  ranged: boolean,
): HitWeapon {
  if (ranged) return "arrow";
  const bySkill = WEAPON_BY_SKILL[skillId];
  if (bySkill) return bySkill;
  if (classId) return WEAPON_BY_CLASS[classId];
  switch (material) {
    case "armor":
    case "stone":
    case "wood":
      return "blunt";
    case "spirit":
      return "spirit";
    case "blade":
      return "blade";
    default:
      return "claw";
  }
}

/** 单位 → 受击人声：男低/女高/妖低吼/石傀闷响/灵体尖啸。 */
export const VOICE_BY_UNIT: Record<string, { voice: number; pitch: number }> = {
  xuanjiane: { voice: 0.5, pitch: 1.18 },
  jianxiake: { voice: 0.58, pitch: 0.96 },
  hutouguai: { voice: 0.72, pitch: 0.7 },
  yaojun: { voice: 0.55, pitch: 0.88 },
  langyao: { voice: 0.62, pitch: 0.8 },
  shituo: { voice: 0.28, pitch: 0.7 },
  hengpai: { voice: 0.58, pitch: 0.78 },
  lieguan: { voice: 0.55, pitch: 0.9 },
  diasha: { voice: 0.5, pitch: 1.06 },
  yaojiang: { voice: 0.72, pitch: 0.76 },
  yaojiang2: { voice: 0.7, pitch: 0.72 },
  shiwang: { voice: 0.55, pitch: 1.32 },
};

export function voiceFor(defId: string, side: "player" | "enemy"): { voice: number; pitch: number } {
  return VOICE_BY_UNIT[defId] ?? (side === "player" ? { voice: 0.5, pitch: 1 } : { voice: 0.55, pitch: 0.86 });
}

export interface UnitView {
  root: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Graphics;
  nameText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  /** 立绘（纹理缺失时为 null，回退程序化小人） */
  standee: Standee | null;
  /** 回退小人的受击闪光块 */
  flashRect: Phaser.GameObjects.Rectangle | null;
  runtime: UnitRuntime;
  rig: ActorRig | null;
  /** 血条延迟残影比例 */
  ghostPct: number;
  ghostTw?: Phaser.Tweens.Tween;
  homeX: number;
  homeY: number;
  /** 内丹法阵旋转体（圆形纹理；无内丹为 null） */
  neidanArray: Phaser.GameObjects.Image | null;
  /** 法阵外壳：把圆形旋转压扁成椭圆，使纹路沿椭圆流转 */
  neidanArrayRoot: Phaser.GameObjects.Container | null;
  /** 法阵流转补间（死亡时停止） */
  neidanTw?: Phaser.Tweens.Tween;
}

/** 战斗表现层：按序回放引擎事件（策划案 6.4/6.5 打击感与关键帧） */
