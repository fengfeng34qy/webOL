import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    port: 5173,
    host: true,
    // 开发时把 /api 转发到 Node 配置服务（从 MySQL 读数据）
    proxy: { "/api": "http://localhost:3001" },
  },
  build: { target: "es2022" },
});
