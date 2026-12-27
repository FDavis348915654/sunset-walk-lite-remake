// 太阳轨迹回归：东升西落（方位角随时间扫过半圈）+ 日出朝东/日落朝西可见
import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3138; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
const setT = async t => { await b.evalJS(`window.__walkAt(${t})`); await sleep(350); };
const face = async (z, yaw) => { await b.evalJS(`window.__walkTp(${z}, ${yaw}, 0)`); await sleep(250); };
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45&rs=1`);
  await sleep(1600);
  const rows = [];
  for (const t of [0.06, 0.08, 0.20, 0.39, 0.55, 0.66, 0.70, 0.72, 0.88, 0.99, 0.0]) {
    await setT(t);
    const w = await W();
    rows.push({ t, az: w.sunAz, e: w.sun });
  }
  console.log("t / sunAz / elev:");
  for (const r of rows) console.log(" ", r.t.toFixed(2), r.az.toFixed(2), r.e.toFixed(2));
  const azAt = t => rows.find(r => r.t === t).az;
  const diff = Math.abs(Math.atan2(Math.sin(azAt(0.70) - azAt(0.08)), Math.cos(azAt(0.70) - azAt(0.08))));
  console.log("日出方位", azAt(0.08), "日落方位", azAt(0.70), "夹角(rad)", diff.toFixed(2), "(应≈3.14)");
  const noon = azAt(0.39);
  console.log("正午方位", noon, "（应≈ -1.45，位于两者中间侧向）");

  // 日出：面向东方（yaw=π）应看到太阳圆盘；面向西方（yaw=0）看不到
  await setT(0.10); await face(120, Math.PI);
  const wE = await W();
  console.log("sunrise facing east: yaw", wE.yaw, "sunAz", wE.sunAz, "d", Math.atan2(Math.sin(wE.sunAz - wE.yaw), Math.cos(wE.sunAz - wE.yaw)).toFixed(2));
  await b.shot("sun_rise_east");
  await face(120, 0);
  const wW = await W();
  console.log("sunrise facing west: yaw", wW.yaw, "sunAz", wW.sunAz, "d", Math.atan2(Math.sin(wW.sunAz - wW.yaw), Math.cos(wW.sunAz - wW.yaw)).toFixed(2), "(应≈±3，看不到太阳)");
  await b.shot("sun_rise_west");
  // 日落：面向西方（yaw=0）应看到太阳
  await setT(0.685); await face(120, 0);
  const wS = await W();
  console.log("sunset facing west: yaw", wS.yaw, "sunAz", wS.sunAz, "d", Math.atan2(Math.sin(wS.sunAz - wS.yaw), Math.cos(wS.sunAz - wS.yaw)).toFixed(2));
  await b.shot("sun_set_west");
  // 正午：面向太阳侧（yaw=sunAz）
  await setT(0.39); await face(120, -1.45);
  await b.shot("sun_noon");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 5)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
