import { launch, sleep, SHOTS } from "./harness.mjs";
import fs from "node:fs";
import path from "node:path";
const [, , rel, x, y, w, h, scale, out] = process.argv;
const b = await launch({ width: 1280, height: 720 });
try {
  const url = "data:image/png;base64," + fs.readFileSync(rel).toString("base64");
  await b.navigate("about:blank");
  await b.evalJS(`(()=>{const i=new Image();i.src=${JSON.stringify(url)};i.style.cssText='position:fixed;left:0;top:0;width:1280px;height:720px';document.body.style.margin='0';document.body.appendChild(i);return true;})()`);
  await sleep(700);
  const r = await b.send("Page.captureScreenshot", { format: "png", clip: { x: +x, y: +y, width: +w, height: +h, scale: +scale } });
  fs.writeFileSync(path.join(SHOTS, out + ".png"), Buffer.from(r.data, "base64"));
  console.log("ok", out);
} catch (e) { console.error(e); } finally { b.close(); }
