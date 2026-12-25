import Phaser from "phaser";
import { equipmentUI } from "./systems/equipmentUI";
import { BootScene } from "./scenes/BootScene";
import { TitleScene } from "./scenes/TitleScene";
import { StageMapScene } from "./scenes/StageMapScene";
import { DialogueScene } from "./scenes/DialogueScene";
import { BattleScene } from "./scenes/BattleScene";
import { currentDensity, initializeQuality, LOGICAL_HEIGHT, LOGICAL_WIDTH } from "./render/quality";
import { applyConfig } from "./data/configStore";
import { createInitialSession, sessionProvider } from "./state/session";
import { listRoles, loadGameData, saveUserSession } from "./state/sessionStore";
import { getAccountId, getCurrentRoleId, setCurrentRoleId } from "./state/roleStore";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-container",
  width: LOGICAL_WIDTH,
  height: LOGICAL_HEIGHT,
  backgroundColor: "#0b0e14",
  pixelArt: false,
  // 关闭圆像素对齐：高清立绘缩放时避免边缘锯齿毛边
  roundPixels: false,
  render: {
    antialias: true,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [
    BootScene,
    TitleScene,
    StageMapScene,
    DialogueScene,
    BattleScene,
  ],
};

/**
 * 全局文字清晰度：游戏逻辑画布 960×540 被 FIT 模式放大显示，
 * 文字按当前物理密度渲染到其内部 canvas，放大后依然锐利。不改任何坐标/布局。
 *
 * 另外：宋体系（Songti SC/STSong/SimSun）在 12px 及以下时横细竖粗、
 * 笔画糊成一团；对小字号统一切换到黑体（无衬线、笔画均匀、字面饱满），
 * 大字号仍保留宋体以维持古风美术风格。此为全局兜底，
 * 各面板（如道具栏）也可在自身显式指定字体。
 */
const SMALL_TEXT_FONT = '"PingFang SC","Microsoft YaHei","Heiti SC","Noto Sans CJK SC",sans-serif';
const textFactory = Phaser.GameObjects.GameObjectFactory.prototype.text;
if (textFactory) {
  Phaser.GameObjects.GameObjectFactory.prototype.text = function (
    this: Phaser.GameObjects.GameObjectFactory,
    ...args: Parameters<typeof textFactory>
  ): Phaser.GameObjects.Text {
    const text = textFactory.apply(this, args);
    const style = (args[2] ?? {}) as {
      fontSize?: string | number;
      fontFamily?: string;
      resolution?: number;
    };
    text.setResolution(style.resolution && style.resolution > 0 ? style.resolution : currentDensity());
    text.setData("qualityExplicitResolution", Boolean(style.resolution && style.resolution > 0));
    const fontSize = typeof style.fontSize === "string"
      ? parseInt(style.fontSize, 10)
      : style.fontSize;
    if (typeof fontSize === "number" && fontSize <= 12) {
      text.setFontFamily(SMALL_TEXT_FONT);
    }
    return text;
  };
}

/**
 * 启动流程：本地 userId → POST /api/game 一次拿配置 + 用户数据（都来自数据库）。
 * 注入 config 后游戏所有内容都从 DB 来；接口不可用时降级到构建期种子。
 */
async function boot(): Promise<void> {
  const accountId = getAccountId();
  try {
    const roles = await listRoles(accountId);
    if (roles.length > 0) {
      // 已有角色：选当前角色并加载其存档。当前角色失效时回退到第一个。
      const remembered = getCurrentRoleId();
      const roleId = roles.some((r) => r.roleId === remembered) ? remembered! : roles[0].roleId;
      const { config, session } = await loadGameData(roleId);
      applyConfig(config);
      if (session) sessionProvider.adoptSession(session);
      else sessionProvider.adoptSession(createInitialSession()); // 存档异常兜底，不写库
      setCurrentRoleId(roleId);
      sessionProvider.setCommitHook((next) => {
        void saveUserSession(roleId, next, accountId).catch((err) => {
          console.warn("[仙途] 数据写回失败：", err);
        });
      });
    } else {
      // 全新账号：只从 DB 拉全局配置，绝不写库、绝不建角色/账号记录。
      // 标题页用内存空会话展示；真正的建档发生在用户点"进入游戏"创建角色时。
      const { config } = await loadGameData(accountId);
      applyConfig(config);
      sessionProvider.adoptSession(createInitialSession());
      sessionProvider.setCommitHook(null);
    }
    console.info("[仙途] 配置已从数据库加载");
  } catch (err) {
    console.warn("[仙途] 数据接口不可用，使用本地种子：", err);
  }

  const game = new Phaser.Game(config);
  initializeQuality(game);

  // Alt+E（macOS 为 Option+E）：地图/对话场景打开/关闭装备栏，首页不响应
  // 用 e.code 判断物理键位——macOS 上 Option+E 的 e.key 是死键字符（如 ´），不是 "e"
  // Windows 下 Alt 即 e.altKey，同样通过 e.code 判断物理键位，行为一致
  const EQUIP_SCENES = new Set(["StageMap", "Dialogue"]);
  document.addEventListener("keydown", (e: KeyboardEvent) => {
    if (!e.altKey || e.code !== "KeyE" || e.repeat) return;
    const active = game.scene.getScenes(true);
    if (!active.some((s) => EQUIP_SCENES.has(s.scene.key))) return;
    e.preventDefault();
    equipmentUI.toggle(game);
  });

  // 调试入口：控制台可 game.scene.getScenes(true) 查看当前场景
  (window as unknown as { game: Phaser.Game }).game = game;
}

void boot();
