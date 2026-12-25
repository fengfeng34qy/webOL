/** 面板生命周期公共工具：统一 sessionProvider 订阅与退订，避免各面板重复样板。 */
import { sessionProvider } from "../state/session";

/**
 * 订阅会话变化，仅在面板存活时执行 refresh。
 * 返回幂等退订函数（destroy 时调用；重复调用安全）。
 */
export function bindSessionRefresh(
  refresh: () => void,
  isDestroyed: () => boolean,
): () => void {
  const unsubscribe = sessionProvider.subscribe(() => {
    if (!isDestroyed()) refresh();
  });
  let unsubscribed = false;
  return () => {
    if (unsubscribed) return;
    unsubscribed = true;
    unsubscribe();
  };
}
