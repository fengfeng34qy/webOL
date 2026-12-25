/**
 * dragonbones-pixijs 的 package.json exports 未暴露 dist-types，TS 无法自动解析。
 * 这里只声明本模块用到的最小 API 面。
 */
declare module "dragonbones-pixijs" {
  import type { Container } from "pixi.js";

  export interface DbSlot {
    displayIndex: number;
  }

  export interface DbArmature {
    getSlot(name: string): DbSlot | null;
  }

  export interface DbAnimation {
    play(name: string, playTimes?: number): unknown;
    stop(name?: string | null): void;
    timeScale: number;
    readonly animationNames: string[];
    readonly isPlaying: boolean;
  }

  export interface DbArmatureDisplay {
    x: number;
    y: number;
    alpha: number;
    visible: boolean;
    scale: { x: number; y: number; set(x: number, y?: number): void };
    readonly armature: DbArmature;
    readonly animation: DbAnimation;
    destroy(): void;
  }

  export interface DbFactory {
    parseDragonBonesData(data: unknown, name?: string): unknown;
    parseTextureAtlasData(data: unknown, texture: unknown, name?: string): unknown;
    buildArmatureDisplay(armatureName: string, dragonBonesName?: string): DbArmatureDisplay | null;
  }

  export const PixiFactory: { factory: DbFactory };

  export type DbDisplayContainer = Container;
}
