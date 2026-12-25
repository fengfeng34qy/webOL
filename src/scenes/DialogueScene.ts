import Phaser from "phaser";
import type { DialogueLine } from "../data/chapters";
import { audio } from "../audio/AudioManager";
import { currentDensity, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { hasUnitTex, makePortrait, unitIdForSpeaker } from "../render/standee";
import {
  ambientParticles,
  driftMist,
  paintRidge,
  paintSky,
  paintTreeClump,
  paintVignette,
} from "../render/painterly";

interface DialogueData {
  lines: DialogueLine[];
  nextScene: string;
  nextData?: Record<string, unknown>;
}

const SPEED_KEY = "xiantu.dialogSpeed.v1";
/** 打字机速度（毫秒/字），两档持久化；0=正常(28) 1=快速(12) */
function loadTypeSpeed(): number {
  try {
    return localStorage.getItem(SPEED_KEY) === "1" ? 12 : 28;
  } catch {
    return 28;
  }
}
function toggleTypeSpeed(): number {
  const next = loadTypeSpeed() === 28 ? 12 : 28;
  try {
    localStorage.setItem(SPEED_KEY, next === 12 ? "1" : "0");
  } catch {
    /* ignore */
  }
  return next;
}

/** 对话场景：打字机 + 点击推进，见策划案 4.3 / 8.2 */
export class DialogueScene extends Phaser.Scene {
  private data_!: DialogueData;
  private index = 0;
  private fullText = "";
  private shown = 0;
  private typing = false;
  private textObj!: Phaser.GameObjects.Text;
  private nameObj!: Phaser.GameObjects.Text;
  private portrait!: Phaser.GameObjects.Graphics;
  private portraitRing!: Phaser.GameObjects.Graphics;
  private portraitImg: Phaser.GameObjects.Image | null = null;
  private portraitInit!: Phaser.GameObjects.Text;
  private portraitX = 100;
  private portraitY = 0;
  private tip!: Phaser.GameObjects.Text;
  private timer?: Phaser.Time.TimerEvent;

  constructor() {
    super("Dialogue");
  }

  init(data: DialogueData): void {
    this.data_ = data;
    this.index = 0;
  }

  create(): void {
    const width = LOGICAL_WIDTH, height = LOGICAL_HEIGHT;
    this.cameras.main.setOrigin(0, 0).setZoom(currentDensity());

    // ---- 背景：压暗的暮色山峦（保证文字可读） ----
    const sky = this.add.graphics().setDepth(0);
    paintSky(sky, width, height, 0x0a0e18, 0x243448, { horizon: 1 });
    const far = this.add.graphics().setDepth(1);
    paintRidge(far, width, height, { baseY: height * 0.58, amp: 40, color: 0x141e30, seed: 19 });
    const mid = this.add.graphics().setDepth(2);
    paintRidge(mid, width, height, { baseY: height * 0.72, amp: 34, color: 0x0d1524, seed: 31 });
    paintTreeClump(mid, 90, height * 0.74, 1.4, 0x0d1524, 6);
    driftMist(this, { w: width, y: height * 0.78, count: 2, alpha: 0.1, depth: 3 });
    ambientParticles(this, {
      w: width,
      h: height,
      count: 10,
      color: 0x9fd4ff,
      yMin: height * 0.3,
      depth: 4,
      alpha: 0.45,
      seed: 8,
    });
    // 压暗层（对话可读性）
    this.add.rectangle(0, 0, width, height, 0x05070c, 0.34).setOrigin(0).setDepth(5);
    paintVignette(this, width, height, { strength: 0.55, depth: 6 });

    // 底部对话框
    const box = this.add.graphics().setDepth(10);
    box.fillStyle(0x0a0e16, 0.88);
    box.fillRect(40, height - 170, width - 80, 140);
    box.lineStyle(2, 0x3a4a66, 1);
    box.strokeRect(40, height - 170, width - 80, 140);

    // 头像：底圈（回退用）+ 立绘（裁剪遮罩）+ 外环
    this.portraitX = 100;
    this.portraitY = height - 100;
    this.portrait = this.add.graphics().setDepth(10);
    this.portrait.fillStyle(0x243450, 1);
    this.portrait.fillCircle(this.portraitX, this.portraitY, 44);
    this.portrait.setVisible(false);

    this.portraitInit = this.add
      .text(this.portraitX, this.portraitY, "", {
        fontSize: "30px",
        color: "#8fb4d8",
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setDepth(11)
      .setVisible(false);

    this.portraitRing = this.add.graphics().setDepth(12);
    this.portraitRing.lineStyle(2, 0x7fb4e0, 1);
    this.portraitRing.strokeCircle(this.portraitX, this.portraitY, 44);

    this.nameObj = this.add
      .text(160, height - 158, "", {
        fontSize: "18px",
        color: "#f0d080",
        fontStyle: "bold",
      })
      .setVisible(false)
      .setDepth(11);

    this.textObj = this.add.text(160, height - 128, "", {
      fontSize: "17px",
      color: "#dce6f2",
      wordWrap: { width: width - 240 },
      lineSpacing: 8,
    }).setDepth(11);

    this.tip = this.add
      .text(width - 70, height - 50, "▼ 点击继续", {
        fontSize: "13px",
        color: "#6a7a94",
      })
      .setVisible(false)
      .setDepth(11);

    // 跳过
    const skip = this.add
      .text(width - 60, 30, "跳过 »", {
        fontSize: "15px",
        color: "#8aa0b8",
        backgroundColor: "#1a2436",
        padding: { x: 12, y: 6 },
      })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true })
      .setDepth(11);
    skip.on("pointerdown", () => this.finish());

    // 文字速度切换（正常/快速），持久化
    const speedBtn = this.add
      .text(width - 150, 30, loadTypeSpeed() === 12 ? "文字 快" : "文字 常", {
        fontSize: "13px",
        color: "#8aa0b8",
        backgroundColor: "#1a2436",
        padding: { x: 8, y: 6 },
      })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true })
      .setDepth(11);
    speedBtn.on("pointerdown", () => {
      const v = toggleTypeSpeed();
      speedBtn.setText(v === 12 ? "文字 快" : "文字 常");
    });

    audio.playBgm("calm");
    audio.bindScene(this);
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      // 点到可交互对象（如“跳过”）时由其自身处理，避免重复推进
      if (this.input.hitTestPointer(p).length === 0) this.advance();
    });
    this.input.keyboard?.on("keydown-SPACE", () => this.advance());
    this.input.keyboard?.on("keydown-ENTER", () => this.advance());

    this.showLine();
  }

  private showLine(): void {
    const line = this.data_.lines[this.index];
    if (!line) {
      this.finish();
      return;
    }
    this.fullText = line.text;
    this.shown = 0;
    this.typing = true;
    this.tip.setVisible(false);
    this.nameObj.setVisible(true).setText(line.speaker);
    this.showPortrait(line);
    this.textObj.setText("");
    this.timer?.remove();
    this.timer = this.time.addEvent({
      delay: loadTypeSpeed(),
      repeat: this.fullText.length - 1,
      callback: () => {
        this.shown += 1;
        this.textObj.setText(this.fullText.slice(0, this.shown));
        if (this.shown >= this.fullText.length) {
          this.typing = false;
          this.tip.setVisible(true);
        }
      },
    });
  }

  /** 逐行切换头像：有立绘用圆形裁剪头肩；否则回退底圈 + 首字 */
  private showPortrait(line: DialogueLine): void {
    this.portraitImg?.destroy();
    this.portraitImg = null;

    const unitId = line.portrait ?? unitIdForSpeaker(line.speaker);
    if (unitId && hasUnitTex(this, unitId)) {
      this.portrait.setVisible(false);
      this.portraitInit.setVisible(false);
      this.portraitImg = makePortrait(
        this,
        this.portraitX,
        this.portraitY,
        44,
        unitId,
        11,
      );
      return;
    }
    this.portrait.setVisible(true);
    this.portraitInit
      .setText(line.speaker.charAt(0))
      .setVisible(line.speaker !== "旁白");
  }

  private advance(): void {
    audio.play("page");
    if (this.typing) {
      // 立即显示全文
      this.timer?.remove();
      this.shown = this.fullText.length;
      this.textObj.setText(this.fullText);
      this.typing = false;
      this.tip.setVisible(true);
      return;
    }
    this.index += 1;
    if (this.index >= this.data_.lines.length) {
      this.finish();
    } else {
      this.showLine();
    }
  }

  private finish(): void {
    this.timer?.remove();
    const { nextScene, nextData } = this.data_;
    this.scene.start(nextScene, nextData ?? {});
  }
}
