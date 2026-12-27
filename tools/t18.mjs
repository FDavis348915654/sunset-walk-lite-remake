import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3160; const srv = await startServer(PORT);
const b = await launch({ width: 390, height: 844, dpr: 2, touch: true });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
try {
  await b.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await b.navigate(`http://127.0.0.1:3160/?auto=1&z=140&x=0&yaw=0&t=0.58`);
  await sleep(2600);
  console.log("touch?", await b.evalJS("JSON.stringify({touch:document.body.classList.contains('touch'),joy:getComputedStyle(document.getElementById('joy')).display,act:getComputedStyle(document.getElementById('act')).display,inner:[innerWidth,innerHeight]})"));
  const rect = JSON.parse(await b.evalJS("(()=>{const r=document.getElementById('joy').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width})})()"));
  console.log("joy rect", JSON.stringify(rect));
  const w0 = await W();
  await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: rect.x, y: rect.y, id: 1 }] });
  await sleep(80);
  for (let i = 1; i <= 5; i++) { await b.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: rect.x, y: rect.y - i * 7, id: 1 }] }); await sleep(50); }
  await sleep(1200);
  const w1 = await W();
  await b.shot("m_touch_walk");
  await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(250);
  console.log("joy moved player: z", w0.z, "→", w1.z, "dist", w0.dist, "→", w1.dist);
  console.log("joy reset:", await b.evalJS("document.querySelector('#joy i').style.transform"));
  // 触摸拖动画面：右滑 → yaw 增大
  await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 420, id: 2 }] });
  for (let i = 1; i <= 6; i++) { await b.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 + i * 12, y: 420, id: 2 }] }); await sleep(16); }
  await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(200);
  const w2 = await W();
  console.log("swipe right: yaw", w1.yaw, "→", w2.yaw);
  await b.shot("m_touch_view");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 8)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
