import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3130; const srv = await startServer(PORT);
const b1 = await launch({ width: 1280, height: 720 });
const b2 = await launch({ width: 1024, height: 640 });
const J = async (b, expr) => JSON.parse(await b.evalJS(`JSON.stringify(${expr})`));
try {
  await b1.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=200&x=0&yaw=0&t=0.50`);
  await b2.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=262&x=0&yaw=3.14&t=0.50&name=${encodeURIComponent("小满")}`);
  await sleep(1800);
  console.log("b1 walk", JSON.stringify(await J(b1, "window.__walk()")));
  console.log("b1 net", JSON.stringify(await J(b1, "window.__net()")));
  console.log("b2 net", JSON.stringify(await J(b2, "window.__net()")));
  console.log("b1 peerState", JSON.stringify(await J(b1, "window.__peerState()")));
  await b1.shot("mp_see_peer"); await b2.shot("mp_b2_view");
  // b2 走两步（按住 w 1.2 秒）
  await b2.evalJS(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'w'}))`);
  await sleep(600);
  console.log("b1 mid-walk peer", JSON.stringify(await J(b1, "window.__peerState()")));
  await sleep(600);
  await b2.evalJS(`window.dispatchEvent(new KeyboardEvent('keyup',{key:'w'}))`);
  await sleep(300);
  console.log("b2 walk", JSON.stringify(await J(b2, "window.__walk()")));
  console.log("b1 after peer", JSON.stringify(await J(b1, "window.__peerState()")));
  // b2 发表情
  await b2.evalJS(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'g'}));document.querySelectorAll('.ebtn')[4].click()`);
  await sleep(450);
  await b1.shot("mp_peer_emote");
  console.log("b1 sees emote", await b1.evalJS("JSON.stringify([...net_peers()])").catch(() => ""), JSON.stringify(await J(b1, "window.__peerState()")));
  // b2 优雅离开（about:blank → pagehide 发 leave）
  await b2.navigate("about:blank");
  await sleep(1200);
  console.log("after b2 leave: b1 walk", JSON.stringify(await J(b1, "window.__walk()")));
  // b2 重新进入（同浏览器但新 sid）→ 再关闭浏览器进程（非优雅断线，应 8s 宽限后 bye）
  await b2.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=300&x=0&yaw=3.14&t=0.50`);
  await sleep(1500);
  console.log("b2 rejoin b1 walk", JSON.stringify(await J(b1, "window.__walk()")));
  b2.close();
  await sleep(2500);
  console.log("2.5s after b2 kill (grace 内应仍在): b1", JSON.stringify(await J(b1, "window.__walk()")));
  await sleep(7000);
  console.log("9.5s after b2 kill (宽限后应离开): b1", JSON.stringify(await J(b1, "window.__walk()")));
  console.log("LOGS", JSON.stringify(b1.logs.concat(b2.logs).slice(0, 8)));
} catch (e) { console.error("ERR", e); console.log(b1.logs, b2.logs); } finally { b1.close(); try { b2.close(); } catch (e) {} srv.proc.kill(); }
