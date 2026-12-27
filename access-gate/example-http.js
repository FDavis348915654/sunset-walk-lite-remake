/* 最小可运行示例：原生 http 服务 + 访问口令门 + WebSocket 握手校验（不需要真的实现 WS 业务）
   跑法（在项目根目录）：
     node access-gate/set-access.cjs 你的口令     # 先在当前目录生成 access.json（记得加进 .gitignore）
     node access-gate/example-http.js             # 打开 http://127.0.0.1:3000 ，会先看到登录页
     ACCESS_OPEN=1 node access-gate/example-http.js   # 跳过口令门（本地开发/自测）
   移植时把 gate.intercept / gate.verify 两处接到你自己的服务里即可，见 README.md。 */
"use strict";
const http = require("http");
const path = require("path");
const { createAccessGate } = require("./access-gate.js");

const PORT = Number(process.env.PORT) || 3000;
const gate = createAccessGate({
  configPath: path.join(process.cwd(), "access.json"),
  page: { title: "示例应用 · 请输入访问口令", h1: "示例应用", intro: "这个站点需要访问口令。" },
});

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://localhost");
  // ① 健康检查：放在最前，不走口令门（平台探活）
  if (u.pathname === "/health") { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }); res.end("ok"); return; }
  // ② 口令门：登录页 / POST /__auth / 未登录拦截 / Cookie 续期 —— 返回 true 表示已处理完
  if (gate.intercept(req, res, u)) return;
  // ③ 这里开始都是「已登录」才会走到的业务代码
  if (u.pathname === "/api/time") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ now: Date.now() })); return; }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end("<!doctype html><meta charset=utf-8><title>示例应用</title><h1>已进入受保护页面</h1><p>刷新或重开浏览器，这台设备不用再输口令。</p>");
});

// WebSocket（这里只演示握手阶段的 Cookie 校验；真实项目里把 gate.verify 放在 upgrade 处理最前面）
server.on("upgrade", (req, socket) => {
  if (!gate.verify(req)) { gate.writeUpgrade401(socket); return; }   // 未登录：401 并断开
  // ... 你的 WS 升级逻辑（用 ws 库时：先校验再 wss.handleUpgrade(...)）
  socket.write("HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  socket.destroy();
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("example listening on http://127.0.0.1:" + PORT + " [access gate: " + gate.note + "]");
});
