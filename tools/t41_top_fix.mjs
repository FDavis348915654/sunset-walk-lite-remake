// 俯视图回归：① 自动走中点地图应停掉自动走并走向落点（对齐原版）；
//             ② 水系必须画在树冠下面（按样式遍历所有可见区块）。
import { startServer, launch, sleep, SHOTS } from "./harness.mjs";
const PORT = 3141; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const W = async () => JSON.parse(await b.evalJS("JSON.stringify(window.__walk())"));
const keyTap = async (k, code, vk) => {
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
  await sleep(250);
};
const mouse = (type, x, y) => b.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.45&rs=1`);
  await sleep(1800);
  await keyTap("v", "KeyV", 86);                    // 切俯视
  await keyTap("f", "KeyF", 70);                    // 自动走
  await sleep(900);
  const a1 = await W(); await sleep(900); const a2 = await W();
  console.log("1) auto on:", a1.auto, "z", a1.z, "->", a2.z, "(增加=" + (a2.z > a1.z) + ")");
  // 点地图空白处（屏幕中左，不在按钮上）
  await mouse("mousePressed", 430, 380); await mouse("mouseReleased", 430, 380); await sleep(150);
  const t1 = await W();
  const tgt = JSON.parse(await b.evalJS("JSON.stringify(window.__tapTarget())"));
  console.log("   tap: auto", t1.auto, "tapTarget", JSON.stringify(tgt), "top", t1.top);
  // 站着不动的情况下应开始走向落点
  await sleep(1300);
  const t2 = await W();
  console.log("   after 1.3s: auto", t2.auto, "x", t1.x, "->", t2.x, "z", t1.z, "->", t2.z);
  // 2) 河边（大湖段 z=2800）俯视截图
  const rx = (z => 68 * Math.sin(z * .0021 + .5) + 32 * Math.sin(z * .0059 + 2.2) + 520 + 120 * Math.sin(z * .0016 + .9) + 40 * Math.sin(z * .0047 + 2.3))(2800);
  await b.evalJS(`window.__walkPlace(${rx - 150}, 2800, 0)`);
  await sleep(400);
  await b.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 640, y: 360, deltaX: 0, deltaY: 120 });
  await sleep(500);
  await b.shot("top_river_fix");
  console.log("LOGS", JSON.stringify(b.logs.slice(0, 5)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
