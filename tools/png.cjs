// 极简 PNG 读取（8-bit RGB/RGBA，非隔行）：给截图采样颜色用
const fs = require("fs"), zlib = require("zlib");
function readPNG(p) {
  const b = fs.readFileSync(p); let o = 8, W = 0, H = 0, ct = 0, bd = 0; const idat = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString("ascii", o + 4, o + 8), data = b.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") { W = data.readUInt32BE(0); H = data.readUInt32BE(4); bd = data[8]; ct = data[9]; }
    else if (type === "IDAT") idat.push(data); else if (type === "IEND") break;
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 0 ? 1 : 0;
  if (!ch || bd !== 8) throw new Error("unsupported png ct=" + ct + " bd=" + bd);
  const out = Buffer.alloc(W * H * ch), stride = W * ch; let pos = 0;
  for (let y = 0; y < H; y++) {
    const f = raw[pos++], row = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const v = raw[pos++], a = x >= ch ? row[x - ch] : 0, up = y > 0 ? out[(y - 1) * stride + x] : 0, c = (x >= ch && y > 0) ? out[(y - 1) * stride + x - ch] : 0;
      let r;
      if (f === 0) r = v; else if (f === 1) r = v + a; else if (f === 2) r = v + up; else if (f === 3) r = v + ((a + up) >> 1);
      else { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
      row[x] = r & 255;
    }
  }
  const px = (x, y) => { const i = (y * W + x) * ch; return [out[i], out[i + 1], out[i + 2]]; };
  const px4 = (x, y) => { const i = (y * W + x) * ch; return ch === 4 ? [out[i], out[i + 1], out[i + 2], out[i + 3]] : [out[i], out[i + 1], out[i + 2], 255]; };
  return { W, H, ch, px, px4 };
}
module.exports = { readPNG };
if (require.main === module) {
  const [, , file, ...pts] = process.argv; const im = readPNG(file); console.log(file, im.W, im.H, im.ch);
  for (const s of pts) { const [x, y] = s.split(",").map(Number); console.log(s, im.px4(x, y).join(",")); }
}
