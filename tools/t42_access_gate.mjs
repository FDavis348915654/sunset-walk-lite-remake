// 访问口令门回归：
// ① 未登录：所有页面只给登录页（200，不含游戏代码）；/health 仍 200；WS 升级 401；
// ② 错口令 401；正确口令（不区分大小写、省略符号/连字符、前后带空格回车）→ 303 + HttpOnly 长期 Cookie（Max-Age=31536000）；
// ③ 带 Cookie：首页返回真正 index.html；敏感文件 access.json 恒 404；篡改 Cookie 回到登录页；WS 升级 101；
// ④ 连续输错 3 次 → 锁定 5 分钟（429 + Retry-After，期间正确口令也不行；其它客户端 IP 不受影响）；
// ⑤ 默认启动（不设 ACCESS_GATE）时口令门关闭：直接返回游戏页面（本项目线上默认关闭）。
import { startServer, sleep } from "./harness.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
const ROOT = path.join(import.meta.dirname, "..");
const PORT = 3147; const srv = await startServer(PORT, { ACCESS_OPEN: "", ACCESS_PASSWORD: "test-pass-123", ACCESS_GATE: "1" });
const base = `http://127.0.0.1:${PORT}`;
const wsProbe = cookie => new Promise(res => {
  const headers = { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13" };
  if (cookie) headers.Cookie = cookie;
  const req = http.request({ host: "127.0.0.1", port: PORT, path: "/ws?room=gate", headers });
  req.on("upgrade", (r, socket) => { socket.destroy(); res(r.statusCode); });
  req.on("response", r => { r.resume(); res(r.statusCode); });
  req.on("error", () => res(0));
  req.end();
});
try {
  // ① 未登录
  let r = await fetch(base + "/"); let t = await r.text();
  console.log("1) unauth GET / →", r.status, "loginPage:", t.includes("访问口令"), "hasGame:", t.includes('id="game"') || t.includes("const VER="));
  r = await fetch(base + "/server.js"); t = await r.text();
  console.log("   unauth GET /server.js →", r.status, "blocked:", !t.includes("createServer"));
  r = await fetch(base + "/health"); console.log("   /health →", r.status, await r.text());
  console.log("   WS no cookie →", await wsProbe(null), "(应 401)");

  // ② 口令
  r = await fetch(base + "/__auth", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "pw=wrong&next=%2F", redirect: "manual" });
  t = await r.text();
  console.log("2) wrong pw →", r.status, "err:", t.includes("口令不对"));
  r = await fetch(base + "/__auth", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "pw=" + encodeURIComponent("\n  testpass123  \r\n") + "&next=" + encodeURIComponent("/?sharecode=abc"), redirect: "manual" });
  const sc = r.headers.get("set-cookie") || "";
  console.log("   right pw →", r.status, "loc:", r.headers.get("location"), "cookie:", sc.slice(0, 22) + "…", "| HttpOnly:", sc.includes("HttpOnly"), "MaxAge1y:", sc.includes("Max-Age=31536000"), "SameSite:", sc.includes("SameSite=Lax"));
  const cookie = sc.split(";")[0];

  // ③ 带 Cookie
  r = await fetch(base + "/", { headers: { cookie } }); t = await r.text();
  const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  console.log("3) with cookie GET / →", r.status, "is index.html:", t === idx);
  r = await fetch(base + "/access.json", { headers: { cookie } }); console.log("   GET /access.json →", r.status, "(应 404)");
  r = await fetch(base + "/", { headers: { cookie: cookie.replace(/.$/, c => (c === "A" ? "B" : "A")) } }); t = await r.text();
  console.log("   tampered cookie →", r.status, "backToLogin:", t.includes("访问口令") && !t.includes("const VER="));
  console.log("   WS with cookie →", await wsProbe(cookie), "(应 101)");

  // ④ 防爆破：同一客户端连续 3 次输错 → 锁 5 分钟（按 X-Forwarded-For 最左侧识别客户端，后面的代理跳忽略）
  const tryPw = (ip, pw) => fetch(base + "/__auth", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": ip + ", 10.0.0.99" }, body: "pw=" + encodeURIComponent(pw) + "&next=%2F", redirect: "manual" });
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await tryPw("203.0.113.7", "wrong" + i)).status);
  const locked = await tryPw("203.0.113.7", "test-pass-123"); const lt = await locked.text();
  const other = await tryPw("203.0.113.8", "test-pass-123");
  console.log("4) 3 wrong from A →", codes.join(","), "| 4th (correct pw) →", locked.status, "Retry-After:", locked.headers.get("retry-after"), "msg:", lt.includes("分钟后再试"), "| other client B correct →", other.status);
  // ⑤ 默认启动（不设 ACCESS_GATE）：本项目默认关闭口令门，直接给游戏页面
  const s2 = await startServer(PORT + 1, { ACCESS_OPEN: "", ACCESS_PASSWORD: "", ACCESS_GATE: "" });
  try {
    r = await fetch(`http://127.0.0.1:${PORT + 1}/`); t = await r.text();
    console.log("5) default (gate off) →", r.status, "isGame:", t === idx, "| POST /__auth →", (await fetch(`http://127.0.0.1:${PORT + 1}/__auth`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "pw=x", redirect: "manual" })).status, "(应 405)");
  } finally { s2.proc.kill(); }
  await sleep(100);
} catch (e) { console.error("ERR", e); } finally { srv.proc.kill(); }
