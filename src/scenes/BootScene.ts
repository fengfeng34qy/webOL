import Phaser from "phaser";
import { preloadCombatSamples } from "../audio/combatSamples";
import { PLAYER_UNITS } from "../data/units";
import { UNIT_IDS, unitAvatarKey, unitPortraitKey, unitTexKey } from "../render/standee";
import { currentDensity, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../render/quality";
import { sessionProvider } from "../state/session";

/** 加载立绘资源与占位纹理 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  preload(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(currentDensity());
    this.buildLoadingScreen();
    this.load.on("loaderror", (file: Phaser.Loader.File) => {
      console.warn("[Boot] asset missing, 回退程序化小人:", file.key);
    });
    void preloadCombatSamples();
    for (const id of UNIT_IDS) {
      this.load.image(unitTexKey(id), `assets/units/${id}.png`);
      this.load.image(unitPortraitKey(id), `assets/units/portrait_${id}.png`);
    }
    for (const def of Object.values(PLAYER_UNITS)) {
      this.load.image(unitAvatarKey(def.id), `assets/units/avatar_${def.id}.png`);
    }
  }

  create(): void {
    sessionProvider.start();
    this.scene.start("Title");
  }

  /** 极简加载画面：进度条 + 标题，避免白屏 */
  private buildLoadingScreen(): void {
    const w = LOGICAL_WIDTH, h = LOGICAL_HEIGHT;
    const bg = this.add.rectangle(w / 2, h / 2, w, h, 0x0b0e14).setDepth(-1000);
    const title = this.add
      .text(w / 2, h / 2 - 30, "仙 途", { fontFamily: "serif", fontSize: "34px", color: "#e8d9a0" })
      .setOrigin(0.5)
      .setDepth(-999);
    const barBg = this.add.rectangle(w / 2, h / 2 + 20, 300, 8, 0x242c38).setDepth(-999);
    const bar = this.add.rectangle(w / 2 - 150, h / 2 + 20, 0, 8, 0x6fb8d8).setOrigin(0, 0.5).setDepth(-998);
    this.load.on("progress", (p: number) => {
      bar.width = 300 * p;
    });
    this.load.on("complete", () => {
      bg.destroy(); title.destroy(); barBg.destroy(); bar.destroy();
    });
  }
}
