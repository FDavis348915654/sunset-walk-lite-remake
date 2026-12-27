import { startServer, launch, sleep, SHOTS } from "./harness.mjs";
import fs from "node:fs";
import path from "node:path";
const PORT = 3180; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=480&x=0&yaw=0&t=0.58&rs=1`);
  await sleep(2300);
  const bench = JSON.parse(await b.evalJS("JSON.stringify(window.__near('bench',10))"));
  console.log("bench", JSON.stringify(bench));
  const o = bench[0], side = o.side;
  // 站在路上、略微侧前方看长椅
  const sx = o.x - side * 150, sz = o.z - 40;
  const yaw = Math.atan2(o.x - sx, o.z - sz);
  await b.evalJS(`window.__walkPlace(${sx}, ${sz}, ${yaw})`);
  await sleep(300);
  const pid = await b.evalJS(`window.__peerAdd(${o.x - side * 4}, ${o.z}, '坐着的散步者')`);
  await sleep(200);
  await b.evalJS(`window.__peerMove(${JSON.stringify(pid)}, ${o.x - side * 4}, ${o.z}, ${o.a}, 1)`);
  await sleep(1200);
  console.log("peer", await b.evalJS("JSON.stringify(window.__peerState())"));
  await b.shot("sitfix_full");
  // 放大裁剪长椅区域
  const r = await b.send("Page.captureScreenshot", { format: "png", clip: { x: 700, y: 220, width: 360, height: 320, scale: 2 } });
  fs.writeFileSync(path.join(SHOTS, "sitfix_zoom.png"), Buffer.from(r.data, "base64"));
  console.log("logs", JSON.stringify(b.logs.slice(0, 6)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
