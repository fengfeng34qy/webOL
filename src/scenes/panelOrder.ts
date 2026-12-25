import Phaser from "phaser";

let nextDepth = 300;

export function raisePanel(root: Phaser.GameObjects.Container): number {
  const depth = ++nextDepth;
  root.setDepth(depth);
  return depth;
}

export function bindPanelRaiseOnPointerDown(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  onRaise: () => void,
): () => void {
  const handler = (pointer: Phaser.Input.Pointer): void => {
    const top = scene.input.hitTestPointer(pointer)[0];
    let current: Phaser.GameObjects.GameObject | null = top ?? null;
    while (current) {
      if (current === root) {
        onRaise();
        return;
      }
      current = current.parentContainer;
    }
  };
  scene.input.on(Phaser.Input.Events.POINTER_DOWN, handler);
  return () => scene.input.off(Phaser.Input.Events.POINTER_DOWN, handler);
}
