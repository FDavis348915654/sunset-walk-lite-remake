import { startServer, launch, sleep } from "./harness.mjs";
const PORT = 3164; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
const drag = async (x0, y0, x1, y1, steps = 6) => {
  await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) { await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps, button: "left", buttons: 1 }); await sleep(16); }
  await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", buttons: 0, clickCount: 1 });
};
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=58&x=0&yaw=0&t=0.64&rs=1`);
  await sleep(2300);
  await b.evalJS("window.__walkPlace(48, 58, -1.25)");   // 路中心偏左，斜向看溪边
  await sleep(200);
  await drag(640, 300, 640, 470);   // 低头看水面
  await sleep(700);
  console.log("pitch", JSON.parse(await b.evalJS("JSON.stringify(window.__walk())")).pitch, "gl", JSON.stringify(JSON.parse(await b.evalJS("JSON.stringify(window.__gl())")).adds));
  await b.shot("w2_creek_golden");
  await b.evalJS("window.__walkAt(0.50)");
  await sleep(700);
  await b.shot("w2_creek_day");
  await b.evalJS("window.__walkAt(0.86)");
  await sleep(800);
  await b.shot("w2_creek_night");
  console.log("logs", JSON.stringify(b.logs.slice(0, 5)));
} catch (e) { console.error("ERR", e); console.log(b.logs); } finally { b.close(); srv.proc.kill(); }
