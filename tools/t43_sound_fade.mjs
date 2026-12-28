// 静音开关平滑过渡回归（v2.0.15）：
// 点声音按钮后 master.gain 必须在 ~0.15s 内平滑爬坡（中间采样应有 0<master<0.6），不能瞬间从 0.6 跳到 0（会产生「啪」的爆音）。
// 静音完成后应为 0，恢复后应回到 0.6；连点两次不应卡在中间值。
import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3143; const srv = await startServer(PORT);
const b = await launch({ width: 1024, height: 640 });
const A = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__audio())"));
const sampleToggle = (ms = 420) => b.evalJS(`new Promise(res=>{
  const out=[]; const t0=performance.now();
  document.getElementById('bSound').click();
  const tick=()=>{ const t=performance.now()-t0; const a=window.__audio(); out.push([Math.round(t), a.master, a.muted]); if(t<${ms}) setTimeout(tick, 25); else res(JSON.stringify(out)); };
  tick();
})`);
const fmt = arr => arr.map(([t, m, mu]) => `${t}ms:${m}${mu ? "m" : ""}`).join(" ");
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&rs=1&z=120&x=0&yaw=0&t=0.45`);
  await sleep(2200);
  if (await b.evalJS("document.getElementById('veil') && !document.getElementById('veil').classList.contains('hide')")) {
    await b.evalJS("document.getElementById('bStart') && document.getElementById('bStart').click()");
    await sleep(1800);
  }
  const a0 = await A();
  console.log("start: state", a0.state, "muted", a0.muted, "master", a0.master);

  const off = JSON.parse(await sampleToggle(420));
  console.log("mute  :", fmt(off));
  const midOff = off.filter(([t, m]) => t > 20 && t < 160 && m > 0.02 && m < 0.58).length;
  const endOff = off[off.length - 1];
  console.log("  mid samples:", midOff, "(应 ≥2，说明有渐变) | final master:", endOff[1], "muted:", endOff[2]);

  await sleep(250);
  const on = JSON.parse(await sampleToggle(420));
  console.log("unmute:", fmt(on));
  const midOn = on.filter(([t, m]) => t > 20 && t < 160 && m > 0.02 && m < 0.58).length;
  const endOn = on[on.length - 1];
  console.log("  mid samples:", midOn, "(应 ≥2) | final master:", endOn[1], "muted:", endOn[2]);

  // 快速连点两次（回到原状态），等淡入完成应回到 0.6 而非卡在中间值
  await b.evalJS("document.getElementById('bSound').click(); document.getElementById('bSound').click();");
  await sleep(400);
  const afterRapid = await A();
  console.log("rapid double click → muted", afterRapid.muted, "master", afterRapid.master, "(应 false / 0.6)");

  const ok = midOff >= 2 && midOn >= 2 && endOff[1] === 0 && endOff[2] === true && Math.abs(endOn[1] - 0.6) < 0.02 && endOn[2] === false && afterRapid.muted === false && Math.abs(afterRapid.master - 0.6) < 0.02;
  console.log(ok ? "PASS smooth fade" : "FAIL check fade");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 6)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
