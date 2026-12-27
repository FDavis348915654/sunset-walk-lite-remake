import { startServer, launch, sleep, SHOTS } from "./harness.mjs";
import fs from "node:fs";
const PORT = 3170; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
const tapKey = async (k, code, vk) => { await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk }); await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk }); await sleep(260); };
try {
  // ——— 1. 真实「出发」流程（点按钮）———
  await b.navigate(`http://127.0.0.1:3170/?t=0.47&rs=1`);
  await sleep(1500);
  await b.shot("final_01_veil");
  await b.evalJS("document.getElementById('nameIn').value='阿远';document.getElementById('bStart').click()");
  await sleep(1200);
  const wStart = await W();
  console.log("1) started? dist", wStart.dist, "peers net", wStart.net, "audio", await b.evalJS("JSON.stringify(window.__audio())"), "name", (await b.evalJS("JSON.stringify(window.__net())")).slice(0, 120));
  await b.shot("final_02_start");
  // 固定位置拍各时刻
  await b.evalJS("window.__walkAt(0.45);window.__walkTp(120,0,0)");
  await sleep(1000);
  await b.shot("final_03_afternoon");
  // ——— 2. 自动走 / 停下 / 暂停 / 快进 ———
  await b.evalJS("window.__walkAt(0.45);window.__walkTp(120,0,0)"); await sleep(200);
  const a0 = await W();
  await tapKey("f", "KeyF", 70); await sleep(1300);
  const a1 = await W();
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "s", code: "KeyS", windowsVirtualKeyCode: 83 });
  await sleep(350);
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "s", code: "KeyS", windowsVirtualKeyCode: 83 });
  const a2 = await W();
  console.log("2) auto: z", a0.z, "→", a1.z, "(auto", a1.auto + ")", "按 S 后 auto:", a2.auto);
  // ——— 3. 各时刻镜头 ———
  await b.evalJS("window.__walkAt(0.50);window.__walkTp(120,0,0)"); await sleep(900);
  const shots = [[0.665, "final_04_sunset"], [0.745, "final_05_dusk"], [0.86, "final_06_night"], [0.12, "final_07_dawn"]];
  for (const [t, n] of shots) { await b.evalJS(`window.__walkAt(${t})`); await sleep(1000); await b.shot(n); }
  // 相片：日落时刻存一张
  await b.evalJS(`window.__walkAt(0.66);window.__walkTp(120,0,0)`); await sleep(900);
  await b.evalJS(`window.__lastDL=null;window.__origClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){window.__lastDL={name:this.download,href:this.href}};`);
  await tapKey("p", "KeyP", 80); await sleep(600);
  const dl = JSON.parse(await b.evalJS("JSON.stringify({name:window.__lastDL.name,len:window.__lastDL.href.length})"));
  const href = await b.evalJS("window.__lastDL.href");
  fs.writeFileSync(`${SHOTS}/final_08_photo.png`, Buffer.from(href.split(",")[1], "base64"));
  await b.evalJS("HTMLAnchorElement.prototype.click=window.__origClick");
  console.log("3) photo:", JSON.stringify(dl));
  // 俯视（切视角 + 点地面走路，途中切回第一人称应继续走）
  await b.evalJS("window.__walkAt(0.60);window.__walkTp(300,0,0)"); await sleep(900);
  await tapKey("v", "KeyV", 86); await sleep(700);
  await b.shot("final_09_topview");
  await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 500, y: 280, button: "left", buttons: 1, clickCount: 1 });
  await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 500, y: 280, button: "left", buttons: 0, clickCount: 1 });
  await sleep(450);
  const tg = JSON.parse(await b.evalJS("JSON.stringify(window.__tapTarget())"));
  await tapKey("v", "KeyV", 86);   // 走路途中切回第一人称
  const m0 = await W(); await sleep(700); const m1 = await W();
  console.log("4) topTap→切回第一人称继续走: target", JSON.stringify(tg), "top", m1.top, "pos", m0.x + "," + m0.z, "→", m1.x + "," + m1.z);
  // ——— 5. 长椅 / 表情 / 面板 ———
  await b.evalJS("window.__walkAt(0.50)");
  const bench = JSON.parse(await b.evalJS("JSON.stringify(window.__near('bench',10))"));
  if (bench.length) {
    const o = bench[0];
    await b.evalJS(`window.__walkPlace(${o.x - o.side * 78}, ${o.z - 20}, ${o.side * Math.PI / 2 + 0.3})`);
    await sleep(900);
    await b.shot("final_10_bench");
    await b.evalJS(`window.__walkPlace(${o.x - o.side * 34}, ${o.z}, ${o.side * Math.PI / 2})`);
    await sleep(500);
    await tapKey("e", "KeyE", 69); await sleep(1000);
    console.log("5) sit:", (await W()).sitState, "eye", (await W()).eye);
    const pid = await b.evalJS(`(function(){var id=window.__peerAdd(${o.x - o.side * 40}, ${o.z + 26}, '小满');return id;})()`);
    await sleep(700);
    await b.evalJS(`window.__peerEmote(${JSON.stringify(pid)},'🌸')`);
    await sleep(350);
    await b.shot("final_11_sit_peer");
    await b.evalJS(`window.__peerDel(${JSON.stringify(pid)})`);
    await tapKey("e", "KeyE", 69); await sleep(800);
    console.log("   stood:", (await W()).sitting === false);
  }
  await tapKey("h", "KeyH", 72); await sleep(400);
  await b.shot("final_12_panel");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 8)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
