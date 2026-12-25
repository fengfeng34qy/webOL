/** 通用设置弹层：音量（BGM/SFX）、静音，标题页与战斗页共用。 */

import Phaser from "phaser";
import { audio } from "../audio/AudioManager";
import { SERIF } from "../render/titleArt";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";

const GOLD = 0xe8d9a0;
const INK = 0x0a1018;

export interface SettingsPanel {
  container: Phaser.GameObjects.Container;
  destroy(): void;
}

/**
 * 弹出设置面板。返回句柄，调用方保留；点“关闭”或遮罩外部 Destroy。
 */
export function openSettings(scene: Phaser.Scene, depth = 200): SettingsPanel {
  const width = LOGICAL_WIDTH;
  const height = LOGICAL_HEIGHT;
  const container = scene.add.container(0, 0).setDepth(depth);

  const shade = scene.add
    .rectangle(0, 0, width, height, 0x05070c, 0.72)
    .setOrigin(0)
    .setInteractive({ useHandCursor: true });
  container.add(shade);

  const pw = 420;
  const ph = 300;
  const px = (width - pw) / 2;
  const py = (height - ph) / 2;

  const bg = scene.add.graphics();
  bg.fillStyle(INK, 0.98);
  bg.fillRoundedRect(px, py, pw, ph, 12);
  bg.lineStyle(1, GOLD, 0.45);
  bg.strokeRoundedRect(px, py, pw, ph, 12);
  bg.lineStyle(1, GOLD, 0.16);
  bg.strokeRoundedRect(px + 6, py + 6, pw - 12, ph - 12, 9);
  container.add(bg);

  const title = scene.add
    .text(width / 2, py + 36, "设 置", {
      fontFamily: SERIF,
      fontSize: "24px",
      color: "#e8d9a0",
    })
    .setOrigin(0.5);
  container.add(title);

  const destroy = (): void => container.destroy();
  shade.on("pointerdown", destroy);

  const makeSlider = (
    label: string,
    rowY: number,
    get: () => number,
    set: (v: number) => void,
  ): void => {
    const lab = scene.add
      .text(px + 40, rowY, label, {
        fontFamily: SERIF,
        fontSize: "16px",
        color: "#cfe3f5",
      })
      .setOrigin(0, 0.5);
    container.add(lab);

    const trackX = px + 150;
    const trackW = 210;
    const trackY = rowY;
    const track = scene.add.graphics();
    const knob = scene.add.circle(trackX + trackW * get(), trackY, 9, GOLD);
    const pct = scene.add
      .text(px + pw - 34, rowY, `${Math.round(get() * 100)}%`, {
        fontFamily: SERIF,
        fontSize: "13px",
        color: "#8d7b55",
      })
      .setOrigin(1, 0.5);
    container.add([track, knob, pct]);

    const redraw = (): void => {
      const v = get();
      track.clear();
      track.fillStyle(0x1c2740, 1);
      track.fillRoundedRect(trackX, trackY - 3, trackW, 6, 3);
      track.fillStyle(GOLD, 0.75);
      track.fillRoundedRect(trackX, trackY - 3, Math.max(0, trackW * v), 6, 3);
      knob.x = trackX + trackW * v;
      pct.setText(`${Math.round(v * 100)}%`);
    };
    redraw();

    const hit = scene.add
      .zone(trackX + trackW / 2, trackY, trackW, 30)
      .setInteractive({ useHandCursor: true });
    container.add(hit);
    const applyFromPointer = (pointer: Phaser.Input.Pointer): void => {
      const position = pointer.positionToCamera(scene.cameras.main) as Phaser.Math.Vector2;
      set(Phaser.Math.Clamp((position.x - trackX) / trackW, 0, 1));
      redraw();
    };
    hit.on("pointerdown", applyFromPointer);
    hit.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) applyFromPointer(pointer);
    });
  };

  makeSlider("音乐", py + 110, () => audio.volumes.bgm, (v) => audio.setVolume("bgm", v));
  makeSlider("音效", py + 160, () => audio.volumes.sfx, (v) => audio.setVolume("sfx", v));

  const muteBtn = scene.add
    .text(width / 2, py + 216, audio.muted ? "当前：静音（点击开启）" : "当前：有声（点击静音）", {
      fontFamily: SERIF,
      fontSize: "14px",
      color: "#a8bbd0",
    })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true });
  muteBtn.on("pointerdown", () => {
    const on = audio.toggleMute();
    muteBtn.setText(on ? "当前：静音（点击开启）" : "当前：有声（点击静音）");
  });
  container.add(muteBtn);

  const close = scene.add
    .text(width / 2, py + ph - 28, "关 闭", {
      fontFamily: SERIF,
      fontSize: "15px",
      color: "#e8d9a0",
      backgroundColor: "#1a2436",
      padding: { x: 18, y: 6 },
    })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true });
  close.on("pointerdown", destroy);
  container.add(close);

  return { container, destroy };
}
