import { startServer, sleep } from "./harness.mjs";
const PORT = 3140; const srv = await startServer(PORT);
const URL = `ws://127.0.0.1:${PORT}/ws?room=testroom&name=`;
const log = [];
function conn(sid, name) {
  const ws = new WebSocket(URL + encodeURIComponent(name) + (sid ? "&sid=" + sid : ""));
  ws.msgs = [];
  ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } ws.msgs.push(m); log.push(`[${name}] ${m.t} ${JSON.stringify(m)}`); };
  ws.open = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return ws;
}
const send = (ws, o) => ws.send(JSON.stringify(o));
const pos = (ws, x, z, s = 0) => send(ws, { t: "pos", x, z, y: 0, s });
const has = (ws, pred) => ws.msgs.filter(pred);
try {
  const A = conn("", "A"); await A.open; pos(A, 10, 20);
  await sleep(150);
  const B = conn("", "B"); await B.open; pos(B, 30, 40);
  await sleep(300);
  console.log("1) A 收到的消息类型:", A.msgs.map(m => m.t).join(","));
  console.log("   B 的 peers 快照:", JSON.stringify(B.msgs.find(m => m.t === "peers")));
  console.log("   B 收到 A 的 join:", JSON.stringify(B.msgs.find(m => m.t === "join")));
  console.log("   A 收到 B 的 join:", JSON.stringify(A.msgs.find(m => m.t === "join")));
  // emote
  send(B, { t: "emote", e: "👋" }); await sleep(120);
  console.log("2) A 收到 emote:", JSON.stringify(has(A, m => m.t === "emote").pop()));
  // ping
  send(A, { t: "ping", t0: 123 }); await sleep(120);
  console.log("   pong:", JSON.stringify(has(A, m => m.t === "pong").pop()));
  // 限频：ame 60ms 内两条 pos 只应转发一条
  const before = has(A, m => m.t === "p").length;
  pos(B, 31, 41); pos(B, 32, 42); await sleep(120);
  console.log("3) 60ms 内两条 pos 转发条数(应1):", has(A, m => m.t === "p").length - before);
  // 主动 leave
  send(B, { t: "leave" }); B.close(); await sleep(300);
  console.log("4) B leave 后 A 收到 bye:", JSON.stringify(has(A, m => m.t === "bye").pop()), "count:", JSON.stringify(has(A, m => m.t === "count").pop()));
  console.log("   A 现有 peers:", JSON.stringify(A.msgs.filter(m => m.t === "join").length), "joins total");
  // sid 会话恢复
  const C1 = conn("sameSid1", "C1"); await C1.open; pos(C1, 50, 60); await sleep(200);
  const id1 = C1.msgs.find(m => m.t === "welcome").id;
  const byeN0 = has(A, m => m.t === "bye" && m.id === id1).length;
  C1.close(); await sleep(400);
  console.log("5) C1 断线 0.4s 后 A 是否收到 bye(应0):", has(A, m => m.t === "bye" && m.id === id1).length - byeN0);
  const C2 = conn("sameSid1", "C1"); await C2.open; pos(C2, 55, 65); await sleep(250);
  console.log("   同 sid 重连 id 是否复用:", C2.msgs.find(m => m.t === "welcome").id === id1, "id=" + id1);
  console.log("   重连后 B 侧不应再收到 join:", (has(A, m => m.t === "join" && m.id === id1)).length, "(应仍为1)");
  console.log("   重连后 A 能否收到 p:", JSON.stringify(has(A, m => m.t === "p").pop()));
  C2.close(); await sleep(2500);
  console.log("6) 2.5s（宽限内）A 收到 bye:", has(A, m => m.t === "bye" && m.id === id1).length - byeN0, "(应0)");
  await sleep(6500);
  console.log("   9s（宽限后）A 收到 bye:", has(A, m => m.t === "bye" && m.id === id1).length - byeN0, "(应1)");
  console.log("   A 最终 count:", JSON.stringify(has(A, m => m.t === "count").pop()));
  // 自定义房间隔离
  const D = conn("", "D"); await D.open;
  D.close();
  A.close();
  console.log("LOGS 全文→\n" + log.join("\n"));
} catch (e) { console.error("ERR", e); } finally { srv.proc.kill(); }
