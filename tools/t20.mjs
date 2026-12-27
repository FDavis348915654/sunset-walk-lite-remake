import { startServer, sleep } from "./harness.mjs";
const PORT = 3162; const srv = await startServer(PORT);
const base = `ws://127.0.0.1:${PORT}/ws?room=cap&name=`;
const open = (i) => new Promise((res) => {
  const ws = new WebSocket(base + "p" + i);
  let done = false;
  ws.onopen = () => { if (!done) { done = true; res({ ok: true, ws }); } };
  ws.onclose = () => { if (!done) { done = true; res({ ok: false }); } };
  ws.onerror = () => {};
});
try {
  const conns = [];
  let fails = 0;
  for (let i = 0; i < 60; i++) { const r = await open(i); if (r.ok) { conns.push(r.ws); r.ws.send(JSON.stringify({ t: "pos", x: i, z: i })); } else fails++; }
  console.log("开 60 个: 成功", conns.length, "失败", fails);
  await sleep(300);
  // 61 个应被拒
  const over = await Promise.race([open(999), sleep(1500).then(() => ({ ok: "timeout" }))]);
  console.log("第 61 个连接结果(应 ok:false):", over.ok);
  // 一个主动离开后应能进
  conns[0].send(JSON.stringify({ t: "leave" })); conns[0].close();
  await sleep(400);
  const again = await Promise.race([open(1000), sleep(1500).then(() => ({ ok: "timeout" }))]);
  console.log("有人离开后再连(应 ok:true):", again.ok);
  again.ws && again.ws.close();
  for (const ws of conns) { try { ws.close(); } catch (e) {} }
  // 房间隔离：room=cap2 能看到的是空房
  const r2 = await new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?room=other&name=solo`); ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.t === "peers") { res(m); ws.close(); } }; });
  console.log("room=other peers 快照(应空):", JSON.stringify(r2));
  // 非法 room 名过滤
  const r3 = await new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?room=${encodeURIComponent("../<b>x")}&name=${encodeURIComponent("<script>坏名字")}`); ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.t === "welcome") { res(m); ws.close(); } }; });
  console.log("脏参数清洗:", JSON.stringify(r3));
} catch (e) { console.error("ERR", e); } finally { srv.proc.kill(); }
