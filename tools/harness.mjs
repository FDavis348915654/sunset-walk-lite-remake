// 无头浏览器自测底座：起本地 server.js + 启动 Chrome/Edge（CDP），供 t*.mjs 使用。
// 依赖：Node >= 18（内置 fetch/WebSocket）；本机装有 Chrome / Edge / Chromium（或用环境变量 CHROME_PATH 指定）。
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const SHOTS = path.join(ROOT, ".shots");
fs.mkdirSync(SHOTS, { recursive: true });
export const sleep = ms => new Promise(r => setTimeout(r, ms));

function findBrowser() {
  const list = [];
  if (process.env.CHROME_PATH) list.push(process.env.CHROME_PATH);
  if (process.platform === "win32") {
    list.push("C:/Program Files/Google/Chrome/Application/chrome.exe");
    list.push("C:/Program Files (x86)/Google/Chrome/Application/chrome.exe");
    list.push((process.env.LOCALAPPDATA || "") + "/Google/Chrome/Application/chrome.exe");
    list.push("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe");
    list.push("C:/Program Files/Microsoft/Edge/Application/msedge.exe");
  } else if (process.platform === "darwin") {
    list.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
    list.push("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
    list.push("/Applications/Chromium.app/Contents/MacOS/Chromium");
  } else {
    list.push("/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge");
  }
  for (const p of list) if (p && fs.existsSync(p)) return p;
  throw new Error("未找到 Chrome/Edge/Chromium，请安装浏览器或设置环境变量 CHROME_PATH 指向可执行文件");
}

export async function startServer(port, extraEnv = {}) {
  // 自测默认 ACCESS_OPEN=1 跳过访问口令门；要测口令门就传 { ACCESS_OPEN: "" }（可再带 ACCESS_PASSWORD）
  const p = spawn(process.execPath, ["server.js"], { cwd: ROOT, env: { ...process.env, ACCESS_OPEN: "1", PORT: String(port), ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", d => { out += d; });
  p.stderr.on("data", d => { out += d; });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) break; } catch (e) {}
    await sleep(120);
  }
  return { proc: p, out: () => out };
}

export async function launch({ width = 1280, height = 720, dpr = 1, touch = false } = {}) {
  const port = 9400 + Math.floor(Math.random() * 300);
  const ud = path.join(os.tmpdir(), "sunset-walk-chrome-" + port);
  fs.rmSync(ud, { recursive: true, force: true });
  const chrome = findBrowser();
  const args = [
    "--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + ud,
    "--window-size=" + width + "," + height, "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--mute-audio", "--autoplay-policy=no-user-gesture-required",
    "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
    "--allow-file-access-from-files", "about:blank"
  ];
  const proc = spawn(chrome, args, { stdio: ["ignore", "ignore", "pipe"] });
  let cerr = ""; proc.stderr.on("data", d => { cerr += d; });
  let list = null;
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/list`); list = await r.json(); if (list && list.some(t => t.type === "page")) break; } catch (e) {}
    await sleep(200);
  }
  if (!list) throw new Error("chrome devtools not reachable: " + cerr.slice(0, 400));
  const page = list.find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws err")); });
  let id = 0; const pending = new Map(); const logs = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id) {
      const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
      return;
    }
    if (m.method === "Runtime.exceptionThrown") logs.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning"))
      logs.push("CONSOLE " + m.params.type + " " + m.params.args.map(a => a.value ?? a.description ?? "").join(" "));
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") logs.push("LOG " + m.params.entry.text);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable");
  if (touch) { await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); }
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });
  const evalJS = async expr => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async name => { const r = await send("Page.captureScreenshot", { format: "png" }); const f = path.join(SHOTS, name + ".png"); fs.writeFileSync(f, Buffer.from(r.data, "base64")); return f; };
  const navigate = async url => { await send("Page.navigate", { url }); await sleep(400); };
  const setViewport = async (w, h, scale = 1) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  const close = () => { try { ws.close(); } catch (e) {} try { proc.kill(); } catch (e) {} setTimeout(() => { try { fs.rmSync(ud, { recursive: true, force: true }); } catch (e) {} }, 900); };
  return { send, evalJS, shot, navigate, setViewport, close, logs, cerr: () => cerr };
}
