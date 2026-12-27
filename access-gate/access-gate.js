/* access-gate.js —— 零依赖「访问口令门」：给公开的 Node HTTP 服务加一层
   「输一次口令，这台设备长期免输」的访问控制。
   只用到 Node 内置模块（crypto / fs / path）。不需要改前端/业务代码。

   用法（原生 http）：
     const { createAccessGate } = require("./access-gate/access-gate.js");
     const gate = createAccessGate({ configPath: path.join(__dirname, "access.json") });
     const server = http.createServer((req, res) => {
       const u = new URL(req.url, "http://localhost");
       if (gate.intercept(req, res, u)) return;   // 登录页 / 提交 / 未登录 → 已处理
       // ... 你自己的路由 ...
     });
     server.on("upgrade", (req, socket) => {
       if (!gate.verify(req)) { gate.writeUpgrade401(socket); return; }   // WS 握手也校验 Cookie
       // ... 你自己的 WS 升级 ...
     });

   Express 见 createMiddleware() 或 README。完整说明 / 移植步骤见同目录 README.md。
   "use strict"; */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const VERSION = "1.0.0";
const DEFAULTS = {
  enabled: true,                    // false = 显式关闭口令门（不读配置文件，启动 note 为 off (disabled)）
  configPath: null,                 // access.json 路径；默认 process.cwd()/access.json
  cookieName: "sw_access",          // 会话 Cookie 名
  cookieTtl: 365 * 24 * 3600,       // 365 天（秒）
  renewWindow: 300 * 24 * 3600,     // 剩余不足 300 天时访问自动续期（秒）
  maxFail: 3,                       // 同一客户端连续输错次数
  lockMs: 5 * 60 * 1000,            // 锁定时长（毫秒）
  winMs: 10 * 60 * 1000,            // 失败计数窗口（毫秒）
  authPath: "/__auth",              // 登录提交路径
  healthPath: "/health",            // 健康检查路径（不走口令门）
  secure: "auto",                   // Cookie Secure：true / false / "auto"（x-forwarded-proto=https 或 host 命中 secureHostRe）
  secureHostRe: /\.workbuddy\.host(:\d+)?$/i,
  hideNames: ["access.json"],       // isHiddenPath() 要隐藏的文件名（配置文件等）
  page: {
    title: "请输入访问口令",
    h1: "访问口令",
    intro: "这个站点需要访问口令。",
    placeholder: "访问口令",
    button: "进 入",
  },
};

/* 口令归一化：NFKC + 只保留字母数字 + 转大写。
   空格、回车、连字符、全角符号全部忽略；"TRPT-WK6P-TWJT-QCVB" 与 "trptwk6ptwjtqcvb" 等价。 */
function normPw(str) {
  let s = String(str == null ? "" : str);
  try { s = s.normalize("NFKC"); } catch (e) { /* 老运行时无 NFKC */ }
  return s.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

function escHtml(v) {
  return String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function safeNext(v) {
  v = String(v || "/");
  if (!v.startsWith("/") || v.startsWith("//") || /[\r\n]/.test(v)) return "/";
  return v.slice(0, 400);
}
function readBody(req, limit) {
  return new Promise(resolve => {
    let n = 0, out = "";
    req.on("data", d => { n += d.length; if (n > limit) { resolve(null); req.destroy(); return; } out += d; });
    req.on("end", () => resolve(out));
    req.on("error", () => resolve(null));
  });
}

/* 取客户端 IP 用于失败限速：X-Forwarded-For 最左侧（原始客户端）。
   注意：链式代理时后面的跳可能每请求都在变（WorkBuddy 线上实测 XFF=客户端, 客户端, 边缘IP, 内网IP），
   用末位会导致每次换桶、锁定永远不生效。客户端伪造 XFF 前缀可绕过限速——此锁只防误输，口令本身够强。
   换平台请先打日志看 XFF 实际格式。 */
function clientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "");
  const first = xff.split(",")[0].trim();
  return first || (req.socket && req.socket.remoteAddress) || "?";
}

function createAccessGate(options) {
  const o = Object.assign({}, DEFAULTS, options || {});
  const page = Object.assign({}, DEFAULTS.page, (options && options.page) || {});
  const configPath = o.configPath || path.join(process.cwd(), "access.json");
  const AUTH_PATH = o.authPath, HEALTH_PATH = o.healthPath;
  const COOKIE_NAME = o.cookieName, COOKIE_TTL = o.cookieTtl, COOKIE_RENEW = o.renewWindow;
  const MAX_FAIL = o.maxFail, LOCK_MS = o.lockMs, WIN_MS = o.winMs;

  /* ---------- 配置加载：ACCESS_OPEN=1 跳过；ACCESS_PASSWORD 仅测试；否则读 access.json ---------- */
  let AUTH = null, NOTE = "off";
  if (o.enabled === false) {
    AUTH = null; NOTE = "off (disabled)";
  } else if (process.env.ACCESS_OPEN !== "1") {
    try {
      if (process.env.ACCESS_PASSWORD) {
        AUTH = { envPlain: normPw(process.env.ACCESS_PASSWORD), secret: crypto.randomBytes(32) };
        NOTE = "on (env ACCESS_PASSWORD)";
      } else {
        const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
        if (cfg && cfg.salt && cfg.hash && cfg.secret) {
          AUTH = { salt: Buffer.from(cfg.salt, "hex"), hash: Buffer.from(cfg.hash, "hex"), secret: Buffer.from(cfg.secret, "hex") };
          NOTE = "on (access.json)";
        }
      }
    } catch (e) { AUTH = null; NOTE = "off (no access.json)"; }
  }

  /* ---------- 口令校验：scrypt + 恒时比较（明文不落盘） ---------- */
  function checkPw(input) {
    if (!AUTH) return true;
    const pw = normPw(input);
    if (!pw) return false;
    try {
      if (AUTH.envPlain !== undefined) {
        const a = crypto.createHash("sha256").update(pw).digest();
        const b = crypto.createHash("sha256").update(AUTH.envPlain).digest();
        return crypto.timingSafeEqual(a, b);
      }
      const h = crypto.scryptSync(pw, AUTH.salt, 32);
      return h.length === AUTH.hash.length && crypto.timingSafeEqual(h, AUTH.hash);
    } catch (e) { return false; }
  }

  /* ---------- 会话 Cookie：<过期时间戳>.<HMAC-SHA256(secret,"sw1|"+exp)>（服务端无状态） ---------- */
  function signExp(exp) { return crypto.createHmac("sha256", AUTH.secret).update("sw1|" + exp).digest("base64url"); }
  function makeToken() { const exp = Math.floor(Date.now() / 1000) + COOKIE_TTL; return exp + "." + signExp(exp); }
  function isSecure(req) {
    if (o.secure === true) return true;
    if (o.secure === false) return false;
    const host = String(req.headers.host || ""), xf = String(req.headers["x-forwarded-proto"] || "");
    return xf === "https" || (o.secureHostRe ? o.secureHostRe.test(host) : false);
  }
  function cookieHeader(req) {
    return COOKIE_NAME + "=" + makeToken() + "; Path=/; Max-Age=" + COOKIE_TTL + "; HttpOnly; SameSite=Lax" + (isSecure(req) ? "; Secure" : "");
  }
  function readCookie(req) {
    const raw = String(req.headers.cookie || "");
    for (const part of raw.split(";")) {
      const i = part.indexOf("=");
      if (i > 0 && part.slice(0, i).trim() === COOKIE_NAME) return part.slice(i + 1).trim();
    }
    return "";
  }
  function tokenInfo(req) {
    if (!AUTH) return { ok: true, renew: false };
    const tk = readCookie(req); if (!tk) return { ok: false };
    const dot = tk.indexOf("."); if (dot <= 0) return { ok: false };
    const exp = Number(tk.slice(0, dot)), sig = tk.slice(dot + 1), now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(exp) || exp <= now) return { ok: false };
    const want = signExp(exp);
    const a = Buffer.from(sig), b = Buffer.from(want);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false };
    return { ok: true, renew: exp - now < COOKIE_RENEW };
  }

  /* ---------- 登录页：只保留标题 + 一句说明 + 输入框 + 按钮（不展示口令规则/运维说明） ---------- */
  function loginPage(err, next, query) {
    const action = AUTH_PATH + (query || "");
    return [
      "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">",
      "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"theme-color\" content=\"#f2b27a\">",
      "<title>" + escHtml(page.title) + "</title><link rel=\"icon\" href=\"data:,\">",
      "<style>",
      "html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;background:linear-gradient(180deg,#f2b27a 0%,#e9a070 38%,#5d4b6b 72%,#20243f 100%);font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#2b2622}",
      ".card{width:min(88vw,360px);background:rgba(255,250,242,.93);border-radius:22px;padding:26px 24px 22px;box-shadow:0 18px 50px rgba(20,16,40,.35)}",
      "h1{font-size:19px;margin:0 0 6px;letter-spacing:1px}p{font-size:13px;line-height:1.7;color:#6b5a4a;margin:0 0 16px}",
      "input[type=password]{width:100%;box-sizing:border-box;font-size:16px;padding:11px 12px;border-radius:12px;border:1px solid #d8c4ac;background:#fffdf8;outline:none}",
      "input[type=password]:focus{border-color:#e29a5c;box-shadow:0 0 0 3px rgba(226,154,92,.22)}",
      "button{margin-top:12px;width:100%;padding:11px 0;font-size:15px;border:0;border-radius:12px;background:#e8975a;color:#fff;font-weight:600;letter-spacing:2px;cursor:pointer}",
      "button:active{transform:scale(.98)}.err{color:#b23b2e;font-size:13px;margin:0 0 10px}",
      "</style></head><body><form class=\"card\" method=\"POST\" action=\"" + escHtml(action) + "\">",
      "<h1>" + escHtml(page.h1) + "</h1>",
      err ? "<p class=\"err\">" + escHtml(err) + "</p>" : "<p>" + escHtml(page.intro) + "</p>",
      "<input type=\"password\" name=\"pw\" placeholder=\"" + escHtml(page.placeholder) + "\" autocomplete=\"current-password\" autofocus required>",
      "<input type=\"hidden\" name=\"next\" value=\"" + escHtml(next || "/") + "\">",
      "<button type=\"submit\">" + escHtml(page.button) + "</button>",
      "</form></body></html>"
    ].join("");
  }

  /* ---------- 防爆破：连续输错 MAX_FAIL 次 → 锁 LOCK_MS ---------- */
  const FAILS = new Map();
  function authLocked(ip) { const r = FAILS.get(ip); return r && r.lockUntil > Date.now() ? r.lockUntil : 0; }
  function authFail(ip) {
    const now = Date.now(); let r = FAILS.get(ip);
    if (!r || now - r.start > WIN_MS || (r.lockUntil && now >= r.lockUntil)) r = { n: 0, start: now, lockUntil: 0 };
    r.n++; if (r.n >= MAX_FAIL) r.lockUntil = now + LOCK_MS;   // 满次数即锁，锁定期内正确口令也要等解锁
    FAILS.set(ip, r);
    if (FAILS.size > 500) for (const [k, v] of FAILS) if (now - v.start > WIN_MS && v.lockUntil <= now) FAILS.delete(k);
  }
  function authOk(ip) { FAILS.delete(ip); }

  /* ---------- POST /__auth ---------- */
  async function handleAuth(req, res, u) {
    if (!AUTH || req.method !== "POST") { res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" }); res.end("method not allowed"); return; }
    const ip = clientIp(req);
    const lock = authLocked(ip);
    if (lock) {
      res.writeHead(429, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": String(Math.ceil((lock - Date.now()) / 1000)) });
      res.end(loginPage("试错次数太多，请约 " + Math.max(1, Math.ceil((lock - Date.now()) / 60000)) + " 分钟后再试。", "/", u.search)); return;
    }
    const body = await readBody(req, 4096);
    if (body === null) { res.writeHead(413); res.end(); return; }
    let form; try { form = new URLSearchParams(body); } catch (e) { form = new URLSearchParams(); }
    const next = safeNext(form.get("next"));
    if (checkPw(form.get("pw"))) {
      authOk(ip);
      res.writeHead(303, { "Location": next, "Set-Cookie": cookieHeader(req), "Cache-Control": "no-store" });
      res.end(); return;
    }
    authFail(ip);
    res.writeHead(401, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(loginPage("口令不对，再试一次。", next, u.search));
  }

  /* ---------- 拦截入口：返回 true 表示请求已被口令门处理完 ---------- */
  function intercept(req, res, u) {
    if (u.pathname === HEALTH_PATH) return false;            // 健康检查交给应用（平台探活不能进登录页）
    if (u.pathname === AUTH_PATH) { handleAuth(req, res, u); return true; }
    if (!AUTH) return false;
    const ti = tokenInfo(req);
    if (!ti.ok) {
      // 未登录：GET/HEAD 返 200 登录页（不能 401，平台探活会判挂），其它方法 401
      if (req.method === "GET" || req.method === "HEAD") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        res.end(req.method === "HEAD" ? undefined : loginPage("", safeNext(u.pathname + u.search), u.search));
      } else {
        res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("login required");
      }
      return true;
    }
    if (ti.renew) res.setHeader("Set-Cookie", cookieHeader(req));   // 快到期自动续期
    return false;
  }

  /* 应用的静态文件服务应跳过这些路径：点开头的段（.git 等）与配置文件（默认 access.json） */
  function isHiddenPath(pathname) {
    const segs = String(pathname || "").split("/");
    if (segs.some(s => s.startsWith("."))) return true;
    const base = segs[segs.length - 1] || "";
    return (o.hideNames || []).indexOf(base) >= 0;
  }

  /* WebSocket 握手校验：通过返回 true；失败可调 writeUpgrade401(socket) 回 401 并断开 */
  function verify(req) { return !AUTH || tokenInfo(req).ok; }
  function writeUpgrade401(socket) {
    try { socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); } catch (e) { /* ignore */ }
    try { socket.destroy(); } catch (e) { /* ignore */ }
  }

  /* Express/Koa 风格中间件：挂在静态目录与业务路由之前（/health 路由要挂它前面，或让它自己处理） */
  function createMiddleware() {
    return function accessGateMiddleware(req, res, next) {
      let u;
      try { u = new URL(req.originalUrl || req.url, "http://localhost"); } catch (e) { return next(); }
      if (intercept(req, res, u)) return;
      next();
    };
  }

  return {
    version: VERSION,
    enabled: !!AUTH,
    note: NOTE,
    configPath,
    normPw, checkPw,
    cookieHeader, tokenInfo, clientIp,
    loginPage,
    intercept, createMiddleware,
    isHiddenPath, verify, writeUpgrade401,
  };
}

module.exports = { createAccessGate, normPw, VERSION };
