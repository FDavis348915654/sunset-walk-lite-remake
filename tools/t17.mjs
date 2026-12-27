import { startServer, launch, sleep, SHOTS } from "./harness.mjs";
import fs from "node:fs";
const PORT = 3150; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
const key = async (k, code, vk) => {
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
  await sleep(1200);
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};
const keyTap = async (k, code, vk) => {
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
  await sleep(200);
};
const mouse = (type, x, y, extra = {}) => b.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 0, ...extra });
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45`);
  await sleep(2400);
  console.log("0) chunk(0,0):", await b.evalJS("JSON.stringify(window.__chunkInfo(0,0))"));
  // 1. 按住 w 走
  const w0 = await W();
  await key("w", "KeyW", 87);
  const w1 = await W();
  console.log("1) walk W: z", w0.z, "→", w1.z, "dist", w0.dist, "→", w1.dist, "steps", w1.steps, "yaw", w1.yaw);
  // 2. 拖动视角 + 惯性
  await mouse("mousePressed", 640, 360);
  for (let i = 1; i <= 6; i++) { await mouse("mouseMoved", 640 + i * 14, 360); await sleep(16); }
  await mouse("mouseReleased", 724, 360);
  const y1 = await W(); await sleep(500); const y2 = await W();
  console.log("2) drag yaw:", y1.yaw, "→ after 0.5s:", y2.yaw, "(惯性应继续增大一点)");
  // 俯仰：向上拖 90px
  await mouse("mousePressed", 640, 420);
  for (let i = 1; i <= 6; i++) { await mouse("mouseMoved", 640, 420 - i * 15); await sleep(16); }
  await mouse("mouseReleased", 640, 330);
  const p1 = await W();
  console.log("   pitch after drag up:", p1.pitch, "(应 > 0 抬头)");
  // 回正
  await b.evalJS("window.__walkTp(120, 0, 0)");
  // 3. 暂停 / 快进
  await keyTap("t", "KeyT", 84); const c0 = (await W()).clock; await sleep(1000); const c1 = (await W()).clock;
  await keyTap("t", "KeyT", 84); console.log("3) pause: clock", c0, "→", c1, "paused=", (await W()).paused);
  await keyTap("r", "KeyR", 82); const c2 = (await W()).clock; await sleep(1000); const c3 = (await W()).clock;
  await keyTap("r", "KeyR", 82); console.log("   fast: +", (c3 - c2).toFixed(4), "clock per 1s (正常约 0.0054，快进约 0.054); fast now", (await W()).fast);
  // 4. 相片
  await b.evalJS(`window.__lastDL=null;HTMLAnchorElement.prototype.click=function(){window.__lastDL={name:this.download,len:this.href.length,href:this.href}};`);
  await keyTap("p", "KeyP", 80); await sleep(600);
  const dl = JSON.parse(await b.evalJS("JSON.stringify(window.__lastDL&&{name:window.__lastDL.name,len:window.__lastDL.len})"));
  console.log("4) photo:", JSON.stringify(dl), "photos=", (await W()).photos);
  const href = await b.evalJS("window.__lastDL?window.__lastDL.href:''");
  if (href.startsWith("data:image/png;base64,")) fs.writeFileSync(`${SHOTS}/photo_sample.png`, Buffer.from(href.split(",")[1], "base64"));
  // 5. 捡小发现
  const picks = JSON.parse(await b.evalJS("JSON.stringify(window.__near('pick', 0))"));
  console.log("5) near picks:", JSON.stringify(picks.slice(0, 2)));
  if (picks.length) {
    await b.evalJS(`window.__walkPlace(${picks[0].x + 4}, ${picks[0].z}, 0)`);
    await sleep(500);
    const w2 = await W();
    console.log("   picked:", w2.picked, "found:", w2.found, "toast:", await b.evalJS("document.getElementById('toast').textContent"));
    await b.shot("i_pick_toast");
  }
  // 6. 俯视点地面走过去 + 滚轮
  await keyTap("v", "KeyV", 86); await sleep(400);
  const t0 = await W();
  await mouse("mousePressed", 500, 300); await mouse("mouseReleased", 500, 300); await sleep(100);
  console.log("6) top tap target:", await b.evalJS("JSON.stringify(window.__tapTarget())"));
  await b.shot("i_top_target");
  await sleep(1600);
  const t1 = await W();
  console.log("   after 1.6s walking to target: x", t0.x, "→", t1.x, "z", t0.z, "→", t1.z, "top:", t1.top);
  await b.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 640, y: 360, deltaX: 0, deltaY: -400 });
  await sleep(400);
  await b.shot("i_top_zoom");
  await keyTap("v", "KeyV", 86);
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 8)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
