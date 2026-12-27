/* 走到日落 · 重制版 —— 静态页面 + 同源 WebSocket 房间广播（零第三方依赖）
   只用 Node 内置模块（http / fs / path / crypto），自己实现最小 RFC6455 服务端。
   协议（JSON 文本帧）：
     客户端 → 服务端：{t:"pos",x,z,y,s} | {t:"emote",e} | {t:"ping",t0} | {t:"leave"}
     服务端 → 客户端：welcome / peers / join / p / emote / bye / count / pong
   房间：/?room=xxx（默认 lobby，单房间上限 60 人）；断线宽限 8s 内同 sid 重连复用原 id。
   加入广播时机：收到某人的第一条 pos 后才向房间广播 join（避免在 (0,0) 闪一下再滑过去）。 */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

/* ---------------- 访问口令门 ----------------
   实现全部在独立目录 access-gate/（零依赖、可整目录拷到别的项目；机制与移植说明见 access-gate/README.md）：
     - 线上：读仓库根 access.json（{salt, hash, secret}；已 .gitignore 不进 GitHub，随部署上传；用 node access-gate/set-access.cjs 生成/修改）
     - 本地/自测：ACCESS_OPEN=1 跳过口令门（tools/harness.mjs 默认设置）；ACCESS_PASSWORD=明文 仅测试用
     - 页面标题/文案在下面 GATE 选项里；/ws 升级在 server.on("upgrade") 里再校验一次 Cookie。 */
const { createAccessGate } = require(path.join(__dirname, "access-gate", "access-gate.js"));
const GATE = createAccessGate({
  // 本项目线上默认关闭口令门（2026-12-27 Davis 要求直接进游戏）。
  // 以后要重新启用：放回 access.json（node access-gate/set-access.cjs），并用 ACCESS_GATE=1 node server.js 启动（或把这里的默认值改回 true）。
  enabled: process.env.ACCESS_GATE === "1",
  configPath: path.join(ROOT, "access.json"),
  page: {
    title: "走到日落 · 请输入访问口令",
    h1: "走到日落 · 重制版",
    intro: "这个站点需要访问口令。输入一次后，这台设备会记住（一年内免再输入，常用会自动续期）。"
  }
});

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

/* ---------------- 静态文件服务 ---------------- */
const server = http.createServer((req, res) => {
  let u;
  try { u = new URL(req.url, "http://localhost"); } catch (e) { res.writeHead(400); res.end(); return; }
  if (u.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }
  if (u.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
  // 访问口令门（access-gate/）：POST /__auth、未登录只返回登录页（GET 200 / 其它 401）、快到期自动续 Cookie
  if (GATE.intercept(req, res, u)) return;
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch (e) { res.writeHead(400); res.end(); return; }
  if (p === "/") p = "/index.html";
  if (GATE.isHiddenPath(p)) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("not found"); return; }
  const file = path.normalize(path.join(ROOT, p));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("not found"); return; }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(data);
  });
});

/* ---------------- 最小 WebSocket（RFC6455） ---------------- */
const ROOM_MAX = 60;     // 单房间人数上限（同一链接的人都在 lobby；?room= 可进自定义房间）
const GRACE_MS = 8000;   // 非主动断线的会话宽限：同 sid 在 8s 内重连复用同一个 id，别人看不到“闪退”
const PING_MS = 20000;   // 协议层 ping 周期：连续两个周期没有任何数据才清理僵尸连接
const MAX_ROOM_NAME = 24, MAX_SID = 40, MAX_NAME = 12;

const rooms = new Map();   // room -> Set<client>
const sids = new Map();    // sid -> { id, c, timer, meta:{x,z,y,s,n} }
const clients = new Set();
let seq = 1;

function encodeFrame(op, payload) {
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x80 | op, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}
function sendFrame(c, op, payload) {
  if (!c || c.dead) return;
  try { c.socket.write(encodeFrame(op, payload)); } catch (e) { /* 写失败交给 close 清理 */ }
}
function send(c, obj) { sendFrame(c, 0x1, Buffer.from(JSON.stringify(obj), "utf8")); }
function roomCount(room) {
  const s = rooms.get(room);
  if (!s) return 0;
  let n = 0;
  for (const p of s) if (!p.dead) n++;
  return n;
}
function broadcast(room, obj, except) {
  const set = rooms.get(room);
  if (!set) return;
  const buf = encodeFrame(0x1, Buffer.from(JSON.stringify(obj), "utf8"));
  for (const p of set) {
    if (p === except || p.dead) continue;
    try { p.socket.write(buf); } catch (e) { /* ignore */ }
  }
}

function parseFrames(c) {
  for (;;) {
    const buf = c.buf;
    if (buf.length < 2) return;
    const b0 = buf[0], b1 = buf[1];
    const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) {
      if (buf.length < 4) return;
      len = buf.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (buf.length < 10) return;
      len = Number(buf.readBigUInt64BE(2)); off = 10;
    }
    if (!masked) { drop(c); return; }               // 客户端帧必须带掩码
    if (buf.length < off + 4) return;
    const mask = [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
    off += 4;
    if (len > 8192) { drop(c); return; }
    if (buf.length < off + len) return;
    const payload = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) payload[i] = buf[off + i] ^ mask[i & 3];
    c.buf = buf.subarray(off + len);
    c.alive = true;
    if (op === 0x8) { drop(c); return; }            // close
    if (op === 0x9) { sendFrame(c, 0xa, payload); continue; }   // ping → pong
    if (op === 0xa) continue;                       // pong
    if (op === 0x0 || op === 0x1) {
      c.frag.push(payload);
      if (fin) {
        const msg = Buffer.concat(c.frag).toString("utf8");
        c.frag = [];
        if (msg.length <= 4096) handleMsg(c, msg);
      }
    }
  }
}
function drop(c) {
  try { c.socket.destroy(); } catch (e) { /* ignore */ }
}

function handleMsg(c, msg) {
  let m;
  try { m = JSON.parse(msg); } catch (e) { return; }
  if (!m || typeof m !== "object") return;
  const t = m.t;
  if (t === "ping") { send(c, { t: "pong", t0: Number(m.t0) || 0 }); return; }
  if (t === "leave") { c.leave = true; drop(c); return; }
  if (t === "emote") {
    const now = Date.now();
    if (now - c.lastEmote < 250) return;            // 表情限频：每秒最多 4 个
    const e = Array.from(String(m.e == null ? "" : m.e)).slice(0, 2).join("");
    if (!e) return;
    c.lastEmote = now;
    broadcast(c.room, { t: "emote", id: c.id, e }, c);
    return;
  }
  if (t === "pos") {
    const now = Date.now();
    if (now - c.lastPos < 60) return;               // 位置限频：最多约 16Hz
    const x = Number(m.x), z = Number(m.z);
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 1e6 || Math.abs(z) > 1e6) return;
    const y = Number(m.y), s = m.s ? 1 : 0;
    c.lastPos = now;
    c.x = Math.round(x); c.z = Math.round(z);
    c.y = Number.isFinite(y) ? Math.round(y * 100) / 100 : 0;
    c.s = s;
    if (c.rec) { c.rec.meta.x = c.x; c.rec.meta.z = c.z; c.rec.meta.y = c.y; c.rec.meta.s = s; }
    if (!c.announced) {
      // 第一条真实位置：此刻才向房间广播“有人加入”，避免在原点闪现
      c.announced = true;
      broadcast(c.room, { t: "join", id: c.id, x: c.x, z: c.z, y: c.y, s: c.s, n: c.name }, c);
      broadcast(c.room, { t: "count", n: roomCount(c.room) });
    }
    broadcast(c.room, { t: "p", id: c.id, x: c.x, z: c.z, y: c.y, s: c.s }, c);
  }
}

/* ---------------- 连接升级 ---------------- */
server.on("upgrade", (req, socket, head) => {
  let u;
  try { u = new URL(req.url, "http://localhost"); } catch (e) { socket.destroy(); return; }
  if (u.pathname !== "/ws") { socket.destroy(); return; }
  if (!GATE.verify(req)) { GATE.writeUpgrade401(socket); return; }
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }

  const room = ((u.searchParams.get("room") || "lobby").replace(/[^\w-]/g, "") || "lobby").slice(0, MAX_ROOM_NAME);
  let set = rooms.get(room);
  if (set && roomCount(room) >= ROOM_MAX) {
    try { socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); } catch (e) { /* ignore */ }
    socket.destroy();
    return;
  }
  if (!set) { set = new Set(); rooms.set(room, set); }

  let name = "散步者";
  try { name = decodeURIComponent(u.searchParams.get("name") || ""); } catch (e) { name = ""; }
  name = String(name).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, MAX_NAME) || "散步者";

  const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    "Sec-WebSocket-Accept: " + accept + "\r\n\r\n"
  );
  try { socket.setNoDelay(true); } catch (e) { /* ignore */ }
  socket.isAlive = true;

  // 会话恢复：带 ?sid= 重连时，宽限期内的旧会话复用同一个 id（对房间里其他人透明）
  const sid = (u.searchParams.get("sid") || "").replace(/[^\w-]/g, "").slice(0, MAX_SID);
  let rec = sid ? sids.get(sid) : null;
  if (rec && rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
  const c = {
    socket, id: rec ? rec.id : String(seq++), room, sid, name,
    x: 0, z: 0, y: 0, s: 0,
    announced: !!rec,                    // 复用的旧会话：其他人那边本来就有这个人，不用再广播 join
    buf: Buffer.alloc(0), frag: [], alive: true, dead: false, leave: false,
    lastEmote: 0, lastPos: 0, rec: null
  };
  if (rec) { c.x = rec.meta.x; c.z = rec.meta.z; c.y = rec.meta.y; c.s = rec.meta.s; }
  if (sid) {
    if (!rec) { rec = { id: c.id, c, timer: null, meta: { x: 0, z: 0, y: 0, s: 0, n: name } }; sids.set(sid, rec); }
    else { rec.c = c; rec.meta.n = name; }
    c.rec = rec;
  }
  set.add(c);
  clients.add(c);

  // 1) 欢迎（自己的 id / 房间 / 在线人数）
  send(c, { t: "welcome", id: c.id, room, n: name, count: roomCount(room) });
  // 2) 现有玩家快照（新加入者立刻能看到房间里已有的人，不用等下一轮 pos）
  const list = [];
  for (const p of set) if (p !== c && p.announced && !p.dead) list.push({ id: p.id, x: p.x, z: p.z, y: p.y, s: p.s, n: p.name });
  send(c, { t: "peers", list });

  const onData = chunk => {
    c.alive = true;
    c.buf = c.buf.length ? Buffer.concat([c.buf, chunk]) : chunk;
    parseFrames(c);
  };
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    c.dead = true;
    clients.delete(c);
    set.delete(c);
    if (!set.size && rooms.get(room) === set) rooms.delete(room);
    const byeAndCount = () => {
      broadcast(room, { t: "bye", id: c.id });
      broadcast(room, { t: "count", n: roomCount(room) });
    };
    const myRec = c.rec;
    if (myRec && myRec.c !== c) return;     // 已被同一 sid 的新连接接管：这个旧 socket 安静退场，不广播 bye
    if (myRec) {
      if (c.leave) {
        // 主动离开（关页/离开）：不宽限，立即通知
        if (myRec.timer) clearTimeout(myRec.timer);
        myRec.timer = null;
        if (sids.get(c.sid) === myRec) sids.delete(c.sid);
        if (c.announced) byeAndCount();
      } else if (c.announced) {
        // 非主动断线：保留 8s 等重连；超时才真正 bye 并清理会话
        myRec.timer = setTimeout(() => {
          myRec.timer = null;
          if (sids.get(c.sid) === myRec) sids.delete(c.sid);
          byeAndCount();
        }, GRACE_MS);
      } else {
        if (sids.get(c.sid) === myRec && myRec.c === c) sids.delete(c.sid);
      }
    } else if (c.announced) {
      byeAndCount();
    }
  };
  socket.on("data", onData);
  socket.on("close", cleanup);
  socket.on("error", cleanup);
  socket.on("end", cleanup);
  if (head && head.length) onData(head);
});

// 协议层心跳：20s 一轮 ping，连续两轮没有任何数据才判定僵尸连接
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) { drop(c); continue; }
    c.alive = false;
    sendFrame(c, 0x9, Buffer.alloc(0));
  }
}, PING_MS).unref?.();

server.listen(PORT, "0.0.0.0", () => {
  console.log("sunset-walk-lite-remake listening on http://127.0.0.1:" + PORT + " [access gate: " + GATE.note + "]");
});
