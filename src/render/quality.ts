import Phaser from "phaser";

/** 世界内容坐标系（所有场景的布局坐标） */
export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;
export const QUALITY_CHANGE_EVENT = "gamequalitychange";

/**
 * 视口模式：
 * - wide：960×540（16:9，标题/地图等场景）
 * - classic：800×600（4:3，大话2 官方大界面战斗）；世界内容按高度等比铺满，
 *   左右各裁去 120 世界单位，使特效 640×479 在 800×600 下几乎严丝合缝。
 */
interface ViewportSpec {
  width: number;
  height: number;
  scale: number;
  baseScrollX: number;
  baseScrollY: number;
  clip: string;
}
const VIEWPORTS: Record<"wide" | "classic", ViewportSpec> = {
  wide: { width: 960, height: 540, scale: 1, baseScrollX: 0, baseScrollY: 0, clip: "" },
  classic: {
    width: 800,
    height: 600,
    scale: 600 / 540,
    baseScrollX: (LOGICAL_WIDTH - 800 / (600 / 540)) / 2,
    baseScrollY: 0,
    clip: "inset(0 12.5%)",
  },
};
let viewportMode: "wide" | "classic" = "wide";

/** 切换战斗 4:3 官方视口；切换后重算游戏尺寸、相机 zoom 与所有叠加层 */
export function setBattleViewport(enabled: boolean): void {
  const next = enabled ? "classic" : "wide";
  if (next === viewportMode) return;
  viewportMode = next;
  if (boundGame) applyDensity(boundGame);
}

interface TextureRecipe {
  scene: Phaser.Scene;
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  density: number;
}

const recipes = new Map<string, TextureRecipe>();
let density = 1;
let boundGame: Phaser.Game | null = null;
let dprQuery: MediaQueryList | null = null;

export function currentDensity(): number {
  return density;
}

export function canvasTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: TextureRecipe["draw"],
): void {
  const previous = recipes.get(key);
  if (previous) {
    previous.scene = scene;
    if (previous.density === density && scene.textures.exists(key)) return;
  }

  let texture: Phaser.Textures.CanvasTexture | null = null;
  if (scene.textures.exists(key)) {
    const existing = scene.textures.get(key);
    if (existing instanceof Phaser.Textures.CanvasTexture) {
      existing.setSize(width * density, height * density);
      texture = existing;
    } else {
      scene.textures.remove(key);
    }
  }
  if (!texture) texture = scene.textures.createCanvas(key, width * density, height * density);
  if (!texture) return;
  texture.context.setTransform(density, 0, 0, density, 0, 0);
  draw(texture.context, width, height);
  texture.update();
  texture.source[0].resolution = density;
  const frame = texture.get();
  Object.defineProperties(frame, {
    realWidth: { value: width, configurable: true },
    realHeight: { value: height, configurable: true },
  });
  recipes.set(key, { scene, width, height, draw, density });
}

function usedTextureKeys(game: Phaser.Game): Set<string> {
  const used = new Set<string>();
  const visit = (objects: Phaser.GameObjects.GameObject[]): void => {
    for (const object of objects) {
      if (object instanceof Phaser.GameObjects.Image && recipes.has(object.texture.key)) {
        used.add(object.texture.key);
      } else if (object instanceof Phaser.GameObjects.Container) {
        visit(object.list);
      }
    }
  };
  for (const scene of game.scene.getScenes(true)) visit(scene.children.list);
  return used;
}

function refreshTextures(game: Phaser.Game): void {
  const used = usedTextureKeys(game);
  for (const [key, recipe] of recipes) {
    if (!used.has(key)) {
      if (recipe.scene.textures.exists(key)) recipe.scene.textures.remove(key);
      recipes.delete(key);
    }
  }
  for (const key of used) {
    const recipe = recipes.get(key)!;
    canvasTexture(recipe.scene, key, recipe.width, recipe.height, recipe.draw);
  }
}

/** 按当前视口设置单个场景相机 */
export function applyCameraViewport(camera: Phaser.Cameras.Scene2D.Camera): void {
  const v = VIEWPORTS[viewportMode];
  camera.setOrigin(0, 0).setZoom(density * v.scale);
  // Phaser 的 centerOn 用像素宽度而非缩放后宽度，这里直接按世界坐标设 scroll
  camera.scrollX = v.baseScrollX;
  camera.scrollY = v.baseScrollY;
}

function refreshScenes(game: Phaser.Game): void {
  for (const scene of game.scene.getScenes(true)) {
    applyCameraViewport(scene.cameras.main);
    const visit = (objects: Phaser.GameObjects.GameObject[]): void => {
      for (const object of objects) {
        if (object instanceof Phaser.GameObjects.Text) {
          const resolution = object.getData("qualityExplicitResolution")
            ? object.style.resolution
            : density;
          object.setResolution(resolution);
        }
        if (object instanceof Phaser.GameObjects.Container) visit(object.list);
      }
    };
    visit(scene.children.list);
  }
}

function displayDensity(game: Phaser.Game): number {
  const v = VIEWPORTS[viewportMode];
  const parent = game.canvas.parentElement;
  const fit = parent && parent.clientWidth > 0 && parent.clientHeight > 0
    ? Math.min(parent.clientWidth / v.width, parent.clientHeight / v.height)
    : Math.min(game.scale.displayScale.x, game.scale.displayScale.y);
  return Math.max(1, Math.ceil(fit * (window.devicePixelRatio || 1)));
}

function applyDensity(game: Phaser.Game): void {
  const v = VIEWPORTS[viewportMode];
  const next = displayDensity(game);
  if (next === density && game.scale.width === v.width * density
    && game.scale.height === v.height * density) return;

  density = next;
  game.scale.setGameSize(v.width * density, v.height * density);
  refreshTextures(game);
  refreshScenes(game);
  window.dispatchEvent(new Event(QUALITY_CHANGE_EVENT));
}

function watchDpr(): void {
  dprQuery?.removeEventListener("change", onDprChange);
  dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  dprQuery.addEventListener("change", onDprChange);
}

function onDprChange(): void {
  if (boundGame) {
    watchDpr();
    applyDensity(boundGame);
  }
}

export function initializeQuality(game: Phaser.Game): void {
  if (boundGame === game) return;
  boundGame = game;
  game.scale.on(Phaser.Scale.Events.RESIZE, () => applyDensity(game));
  window.addEventListener("resize", applyWindowSize);
  watchDpr();
  applyDensity(game);
}

function applyWindowSize(): void {
  if (boundGame) applyDensity(boundGame);
}

export function canvasLayerRect(canvas: HTMLCanvasElement): {
  left: number; top: number; width: number; height: number;
} {
  const rect = canvas.getBoundingClientRect();
  const parent = canvas.offsetParent instanceof HTMLElement
    ? canvas.offsetParent.getBoundingClientRect()
    : { left: 0, top: 0 };
  return {
    left: rect.left - parent.left,
    top: rect.top - parent.top,
    width: rect.width,
    height: rect.height,
  };
}

export function syncCanvasLayer(layer: HTMLElement, canvas: HTMLCanvasElement): void {
  const rect = canvasLayerRect(canvas);
  const v = VIEWPORTS[viewportMode];
  if (v.scale === 1) {
    layer.style.left = `${rect.left}px`;
    layer.style.top = `${rect.top}px`;
    layer.style.width = `${rect.width}px`;
    layer.style.height = `${rect.height}px`;
    layer.style.clipPath = "";
    return;
  }
  // 4:3 视口：叠加层内部仍按 960×540 世界坐标绘制，CSS 等比放大并按画布矩形裁剪
  const ratio = LOGICAL_WIDTH * v.scale / v.width;
  layer.style.left = `${rect.left - rect.width * (ratio - 1) / 2}px`;
  layer.style.top = `${rect.top}px`;
  layer.style.width = `${rect.width * ratio}px`;
  layer.style.height = `${rect.height}px`;
  layer.style.clipPath = v.clip;
}

/** 当前视口参数：把世界坐标换算到视口像素（供 DOM 弹窗定位） */
export function overlayViewport(): { scale: number; offsetX: number; width: number; height: number } {
  const v = VIEWPORTS[viewportMode];
  return {
    scale: v.scale,
    offsetX: (LOGICAL_WIDTH * v.scale - v.width) / 2,
    width: v.width,
    height: v.height,
  };
}

/** 叠加层跟随相机抖动/平移：基准偏移已在 syncCanvasLayer 中处理，这里只算相对位移 */
export function overlayCameraTranslate(
  camera: Phaser.Cameras.Scene2D.Camera,
  layer: HTMLElement,
): string {
  const v = VIEWPORTS[viewportMode];
  const dx = -(camera.scrollX - v.baseScrollX) * layer.clientWidth / LOGICAL_WIDTH;
  const dy = -(camera.scrollY - v.baseScrollY) * layer.clientHeight / LOGICAL_HEIGHT;
  return `translate(${dx}px, ${dy}px)`;
}
