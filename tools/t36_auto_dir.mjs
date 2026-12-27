import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3136; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
const clickAuto = () => b.evalJS("document.getElementById('autoBtn').click()");
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45`);
  await sleep(1800);
  // 1 面向 +z（日落方向）启动自动走
  await clickAuto(); await sleep(2600);
  const r1 = await W();
  console.log("1) 面向+yaw0: auto", r1.auto, "sign", r1.autoSign, "z 120 ->", r1.z, "yaw", r1.yaw);
  await clickAuto(); await sleep(300);
  // 2 面向 -z（回程）启动自动走
  await b.evalJS("window.__walkTp(800, Math.PI, 0)");
  await sleep(500);
  await clickAuto(); await sleep(2600);
  const r2 = await W();
  console.log("2) 面向-yawPI: auto", r2.auto, "sign", r2.autoSign, "z 800 ->", r2.z, "yaw", r2.yaw);
  // 3 行进中视线转到 +z 一侧 → 应掉头
  await b.evalJS(`window.__walkTp(${r2.z}, 0, 0)`);
  await sleep(2600);
  const r3 = await W();
  console.log("3) 转头向+yaw0: sign", r3.autoSign, "z", r2.z, "->", r3.z, "yaw", r3.yaw);
  // 4 横对路（yaw=PI/2）不应翻转方向
  await b.evalJS(`window.__walkTp(${r3.z}, Math.PI/2, 0)`);
  await sleep(1000);
  const r4 = await W();
  console.log("4) 横对路: sign", r4.autoSign, "(应保持1) z", r3.z, "->", r4.z, "yaw", r4.yaw);
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 5)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
