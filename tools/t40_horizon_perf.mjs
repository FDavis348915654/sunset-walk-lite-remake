// 地平线平滑 + 性能自适应回归：
// 1) 行走时天际线轮廓（__sil）单次采样变化应很小（不再一段段跳）；
// 2) 低帧率环境（无头 SwiftShader）下 renderScale 应自动降档。
import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3140; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45`);
  await sleep(1800);
  await b.evalJS("window.__walkTp(500, 0, 0)");
  await sleep(600);
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
  let prev = JSON.parse(await b.evalJS("JSON.stringify(window.__sil())")), maxStep = 0;
  for (let i = 0; i < 18; i++) {
    await sleep(110);
    const cur = JSON.parse(await b.evalJS("JSON.stringify(window.__sil())"));
    for (let j = 0; j < cur.length; j++) maxStep = Math.max(maxStep, Math.abs(cur[j] - prev[j]));
    prev = cur;
  }
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
  const w = await W();
  console.log("walk sil max step per ~110ms:", maxStep.toFixed(2), "px (平滑应 < 8px；旧版重算瞬间会整段跳十几像素) z", w.z);
  const rs0 = (await W()).rs;
  await sleep(6000);
  const w2 = await W();
  console.log("renderScale", rs0, "->", w2.rs, "(无头低帧率下应下降，最低 0.6)");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 4)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
