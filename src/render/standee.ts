import Phaser from "phaser";
import { ENEMY_DEFS } from "../data/chapters";
import UNIT_HITBOXES from "../data/unitHitboxes.json";
import { PLAYER_UNITS } from "../data/units";

/** 全部立绘单位 id（对应 public/assets/units/<id>.png） */
export const UNIT_IDS = [
  "diasha",
  "feijiannv",
  "hengpai",
  "humeiren",
  "hutouguai",
  "jianxiake",
  "langyao",
  "lieguan",
  "xuanjiane",
  "shituo",
  "shiwang",
  "shentianbing",
  "yaojiang",
  "yaojiang2",
  "yaojun",
  "xuetuan",
] as const;

export type UnitTexId = (typeof UNIT_IDS)[number];

export function unitTexKey(unitId: string): string {
  return `unit_${unitId}`;
}

export function unitPortraitKey(unitId: string): string {
  return `portrait_${unitId}`;
}

export function unitAvatarKey(unitId: string): string {
  return `avatar_${unitId}`;
}

/** 动作帧纹理 key：pose 为 charge(蓄力) / attack(出招) */
export function unitPoseKey(unitId: string, pose: "charge" | "attack"): string {
  return `pose_${unitId}_${pose}`;
}

export function hasUnitTex(scene: Phaser.Scene, unitId: string): boolean {
  return scene.textures.exists(unitTexKey(unitId));
}

export function hasPoseTex(scene: Phaser.Scene, unitId: string, pose: "charge" | "attack"): boolean {
  return scene.textures.exists(unitPoseKey(unitId, pose));
}

/** 动作序列帧纹理 key：如 unit_xuanjiane_seq_1 */
export function unitSeqKey(unitId: string, frame: number): string {
  return `unit_${unitId}_seq_${frame}`;
}

/** 是否存在某角色的动作序列帧（1..count） */
export function hasUnitSeq(scene: Phaser.Scene, unitId: string, count: number): boolean {
  for (let i = 1; i <= count; i++) {
    if (!scene.textures.exists(unitSeqKey(unitId, i))) return false;
  }
  return true;
}

/** 说话人 → 立绘单位 id（旁白等无立绘返回 null） */
export function unitIdForSpeaker(speaker: string): string | null {
  for (const def of Object.values(PLAYER_UNITS)) {
    if (def.name === speaker) return def.id;
  }
  for (const def of Object.values(ENEMY_DEFS)) {
    if (def.name === speaker) return def.unitId;
  }
  return null;
}

export interface StandeeOpts {
  /** 立绘显示高度（px） */
  height: number;
  /** 敌人朝左（横翻） */
  flipX?: boolean;
  /** 脚下椭圆投影 */
  shadow?: boolean;
  /** 投影透明度 */
  shadowAlpha?: number;
}

export interface Standee {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse | null;
  /** 立绘基准缩放（用于冲刺/受击等临时缩放） */
  baseScale: number;
  /** 脚底基准 y（容器本地坐标） */
  feetY: number;
  height: number;
}

/**
 * 在容器内放置立绘（脚底锚点）。纹理缺失返回 null，由调用方回退程序化小人。
 * 坐标均为容器本地坐标。
 */
export function addStandee(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  x: number,
  feetY: number,
  unitId: string,
  opts: StandeeOpts,
): Standee | null {
  if (!hasUnitTex(scene, unitId)) return null;
  const key = unitTexKey(unitId);
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const baseScale = opts.height / src.height;

  const image = scene.add.image(x, feetY, key).setOrigin(0.5, 1).setScale(baseScale);
  if (opts.flipX) image.setFlipX(true);
  container.add(image);

  let shadow: Phaser.GameObjects.Ellipse | null = null;
  if (opts.shadow !== false) {
    shadow = scene.add
      .ellipse(x, feetY + opts.height * 0.015, opts.height * 0.6, opts.height * 0.14, 0x000000, opts.shadowAlpha ?? 0.34)
      .setOrigin(0.5, 0.5);
    container.add(shadow);
  }

  return { image, shadow, baseScale, feetY, height: opts.height };
}

/** 世界坐标命中矩形：中心点 + 半宽半高，重叠时按归一化距离择优 */
export interface HitRect {
  centerX: number;
  centerY: number;
  halfWidth: number;
  halfHeight: number;
}

/**
 * 按立绘 alpha 紧致包围盒换算世界坐标命中区，避免 PNG 透明留白造成「没碰到人就选中」。
 * 脚底对齐 root.y + feetY；未收录的单位回退整张纹理，无立绘时回退程序化小人尺寸。
 */
export function standeeHitRect(
  rootX: number,
  rootY: number,
  feetY: number,
  standee: Standee | null,
  unitId: string,
  padX = 4,
  padY = 4,
): HitRect {
  if (!standee) {
    return { centerX: rootX, centerY: rootY + feetY - 32, halfWidth: 22 + padX, halfHeight: 32 + padY };
  }
  const box = UNIT_HITBOXES[unitId as keyof typeof UNIT_HITBOXES];
  const scale = box ? standee.height / box.sh : 1;
  const bw = box ? box.w * scale : standee.image.displayWidth;
  const bh = box ? box.h * scale : standee.image.displayHeight;
  const cx = box ? (box.x + box.w / 2 - box.sw / 2) * scale : 0;
  const cy = box ? (box.y + box.h / 2 - box.sh) * scale : -bh / 2;
  return {
    centerX: rootX + cx,
    centerY: rootY + feetY + cy,
    halfWidth: bw / 2 + padX,
    halfHeight: bh / 2 + padY,
  };
}

/** 头肩头像：使用预生成的圆形贴图（Phaser 4 WebGL 不支持 GeometryMask） */
export function makePortrait(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  unitId: string,
  depth: number,
): Phaser.GameObjects.Image | null {
  const key = unitPortraitKey(unitId);
  if (!scene.textures.exists(key)) return null;
  const tex = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const scale = (radius * 2) / tex.height;
  return scene.add.image(x, y, key).setScale(scale).setDepth(depth);
}
