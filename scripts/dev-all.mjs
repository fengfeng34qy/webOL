/**
 * 一键启动：Node 配置服务（3001）+ Vite 开发服务（5173）。
 *
 * 用法：npm run dev:all
 *
 * 为什么需要两个服务：游戏启动时会 fetch /api/config，Vite 把 /api 代理到
 * 3001 的 Node 服务，Node 服务再查 MySQL。只起 Vite 会得到 500。
 *
 * 本脚本用 Node 原生 spawn，跨平台（macOS/Windows/Linux），零额外依赖。
 * 任一子进程退出时，另一个也会被终止，避免留下孤儿进程。
 */
import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const children = [];

function start(name, args) {
  const child = spawn(npm, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });
  child.on("exit", (code, signal) => {
    if (!shuttingDown && code !== 0) {
      console.error(`\n[dev:all] ${name} 退出（code=${code}, signal=${signal}），正在停止其它服务…`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  // 给一点时间让子进程清理，再强制退出
  setTimeout(() => process.exit(code), 300);
}

function onSignal(sig) {
  console.log(`\n[dev:all] 收到 ${sig}，正在停止服务…`);
  shutdown(0);
}
process.on("SIGINT", () => onSignal("SIGINT"));
process.on("SIGTERM", () => onSignal("SIGTERM"));

console.log("[dev:all] 启动 Node 配置服务（:3001）与 Vite（:5173）…");
console.log("[dev:all] 按 Ctrl+C 同时停止两个服务。\n");

start("server", ["run", "server"]);
start("vite", ["run", "dev"]);
