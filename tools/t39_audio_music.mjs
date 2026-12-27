// 背景音乐可听度回归：检测 musicBus 电平（musicRms），应明显大于旧版（约 0.005~0.01 量级）
import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3139; const srv = await startServer(PORT);
const b = await launch({ width: 1024, height: 640 });
const A = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__audio())"));
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45`);
  await sleep(2200);
  const samples = [];
  for (let i = 0; i < 24; i++) { await sleep(300); samples.push((await A()).musicRms); }
  const a = await A();
  const max = Math.max(...samples), avg = samples.reduce((s, v) => s + v, 0) / samples.length;
  console.log("audio", JSON.stringify(a));
  console.log("musicRms samples:", samples.map(v => v.toFixed(3)).join(" "));
  console.log("musicRms avg", avg.toFixed(4), "max", max.toFixed(4), "(旧版约 0.005~0.01，修复后应 > 0.02)");
  // 静音开关
  await b.evalJS("document.getElementById('bSound').click()"); await sleep(250);
  const m1 = await A();
  await b.evalJS("document.getElementById('bSound').click()"); await sleep(250);
  const m2 = await A();
  console.log("mute:", m1.muted, "master", m1.master, "-> unmute muted", m2.muted, "master", m2.master);
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 6)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
