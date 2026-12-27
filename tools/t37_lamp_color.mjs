import { startServer, launch, sleep, SHOTS } from "./harness.mjs";
const PORT = 3137; const srv = await startServer(PORT);
const b = await launch({ width: 1280, height: 720 });
try {
  await b.navigate(`http://127.0.0.1:${PORT}/?auto=1&z=120&x=0&yaw=0&t=0.92&rs=1`);
  await sleep(2500);
  await b.shot("lamp_night_fixed");
  console.log("walk", await b.evalJS("JSON.stringify({z:window.__walk().z,night:window.__walk().night})"));
} catch (e) { console.error(e); } finally { b.close(); srv.proc.kill(); }
