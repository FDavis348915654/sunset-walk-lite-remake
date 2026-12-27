/* 访问口令门自测（零依赖，Node ≥ 18 内置 fetch）：
   临时目录里生成 access.json（真实 scrypt 配置），起一个挂了 gate 的最小 http 服务并逐项断言。
   跑法：node access-gate/test.cjs      （全部通过时退出码 0，并打印 PASS 总数） */
"use strict";
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { createAccessGate, normPw } = require("./access-gate.js");

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log("  PASS " + label); }
  else { fail++; console.error("  FAIL " + label + (extra ? "  → " + extra : "")); }
}

const PASSWORD = "Test-Pass-123";

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "access-gate-"));
  const cfgPath = path.join(dir, "access.json");
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(normPw(PASSWORD), salt, 32);
  const secret = crypto.randomBytes(32);
  fs.writeFileSync(cfgPath, JSON.stringify({ v: 1, salt: salt.toString("hex"), hash: hash.toString("hex"), secret: secret.toString("hex") }));

  const gate = createAccessGate({
    configPath: cfgPath,
    page: { title: "TST", h1: "TST", intro: "需要口令" },
  });
  ok(gate.enabled === true && gate.note === "on (access.json)", "加载 access.json 开启口令门", gate.note);
  const offGate = createAccessGate({ configPath: cfgPath, enabled: false });
  ok(offGate.enabled === false && offGate.note === "off (disabled)", "enabled:false 显式关闭口令门", offGate.note);

  const APP = "<!doctype html><h1 id=app>REAL APP</h1>";
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname === "/health") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return; }
    if (gate.intercept(req, res, u)) return;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(APP);
  });
  server.on("upgrade", (req, socket) => {
    if (!gate.verify(req)) { gate.writeUpgrade401(socket); return; }
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: test\r\n\r\n");
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const base = "http://127.0.0.1:" + port;

  const post = (pw, xff) => fetch(base + "/__auth?sharecode=abc", {
    method: "POST",
    headers: Object.assign({ "content-type": "application/x-www-form-urlencoded" }, xff ? { "x-forwarded-for": xff } : {}),
    body: "pw=" + encodeURIComponent(pw) + "&next=" + encodeURIComponent("/?sharecode=abc"),
    redirect: "manual",
  });
  const wsProbe = cookie => new Promise(res => {
    const headers = { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13" };
    if (cookie) headers.Cookie = cookie;
    const req = http.request({ host: "127.0.0.1", port, path: "/ws", headers });
    req.on("upgrade", (r, socket) => { socket.destroy(); res(r.statusCode); });
    req.on("response", r => { r.resume(); res(r.statusCode); });
    req.on("error", () => res(0));
    req.end();
  });

  try {
    // ① 未登录
    let r = await fetch(base + "/?sharecode=abc"); let t = await r.text();
    ok(r.status === 200 && t.includes("需要口令") && !t.includes("REAL APP"), "未登录 GET 只返回登录页（200，不含业务内容）");
    ok(t.includes('action="/__auth?sharecode=abc"'), "登录表单保留当前查询串（?sharecode=）");
    ok(!/class="tip"/.test(t) && !/不分大小写|连字符/.test(t), "登录页不写口令规则说明");
    r = await fetch(base + "/health"); t = await r.text();
    ok(r.status === 200 && t === "ok", "/health 不走口令门");
    r = await fetch(base + "/api", { method: "POST" }); t = await r.text();
    ok(r.status === 401 && t === "login required", "未登录的非 GET 请求 401");
    ok(await wsProbe(null) === 401, "未登录 WS 升级 401");
    ok(gate.isHiddenPath("/access.json") && gate.isHiddenPath("/.git/config") && !gate.isHiddenPath("/index.html"), "isHiddenPath 挡住 access.json 与点文件");

    // ② 口令（不区分大小写、忽略空格/连字符、前后带空白回车）
    r = await post("wrong"); t = await r.text();
    ok(r.status === 401 && t.includes("口令不对"), "错口令 401 且显示提示");
    r = await post("\n  testpass123  \r\n");
    const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get("set-cookie") || ""]).join("\n");
    const cookie = sc.split("\n").map(c => c.split(";")[0]).find(c => c.startsWith("sw_access=")) || "";
    ok(r.status === 303, "正确口令 303（省略连字符 + 小写 + 前后空白）", "status=" + r.status);
    ok(r.headers.get("location") === "/?sharecode=abc", "303 跳回 next");
    ok(/Max-Age=31536000/.test(sc) && /HttpOnly/.test(sc) && /SameSite=Lax/.test(sc), "Cookie 带 Max-Age 1 年 / HttpOnly / SameSite=Lax", sc.slice(0, 120));

    // ③ 已登录
    r = await fetch(base + "/?sharecode=abc", { headers: { cookie } }); t = await r.text();
    ok(r.status === 200 && t === APP, "带 Cookie 拿到业务页面");
    ok(await wsProbe(cookie) === 101, "带 Cookie WS 升级 101");
    const tampered = cookie.replace(/.$/, c => (c === "A" ? "B" : "A"));
    r = await fetch(base + "/?sharecode=abc", { headers: { cookie: tampered } }); t = await r.text();
    ok(r.status === 200 && t.includes("需要口令") && !t.includes("REAL APP"), "篡改 Cookie 回到登录页");

    // ④ 防爆破：同一客户端连错 3 次 → 锁 5 分钟；另一客户端不受影响
    const A = "203.0.113.7", B = "203.0.113.8";
    const st = [];
    for (let i = 0; i < 3; i++) st.push((await post("wrong" + i, A + ", 10.0.0.99")).status);
    ok(st.join(",") === "401,401,401", "同一客户端前 3 次错口令均 401", st.join(","));
    r = await post(PASSWORD, A + ", 10.0.0.99"); t = await r.text();
    ok(r.status === 429 && Number(r.headers.get("retry-after")) > 250 && t.includes("分钟后再试"), "第 4 次即使口令正确也 429 + Retry-After + 剩余分钟提示", r.status + " / " + r.headers.get("retry-after"));
    r = await post(PASSWORD, B + ", 10.0.0.99");
    ok(r.status === 303, "另一客户端同口令不受锁定影响（303）", "status=" + r.status);

    // ⑤ 关闭口令门（ACCESS_OPEN 由 harness/调用方控制；这里只验证构造参数外的行为已覆盖）
    ok(normPw("  TRPT-WK6P  twjt-qcvb ") === "TRPTWK6PTWJTQCVB", "normPw 归一化");
  } catch (e) {
    fail++; console.error("ERR", e);
  } finally {
    server.close();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
  console.log((fail ? "FAILED" : "ALL PASS") + "  pass=" + pass + " fail=" + fail);
  process.exit(fail ? 1 : 0);
})();
