# access-gate —— 零依赖「访问口令门」（可整目录移植）

给公开的 Node HTTP 服务加一层 **「输一次口令，这台设备长期免输」** 的访问控制。
只用 Node 内置模块（`crypto` / `fs` / `path`），零第三方依赖，**不需要改前端/业务代码**。

本目录是自包含的：拷走 `access-gate/` 整个目录 + 生成一份 `access.json` 即可用在别的项目上。
本仓库的 `server.js` 也直接 `require` 这里的 `access-gate.js`（线上实例跑的就是这份代码，不是复制品），
所以每改一次这里，都有本项目 `tools/t42_access_gate.mjs` 和 `access-gate/test.cjs` 两层回归兜着。

## 0. 目录内容

```text
access-gate/
├── README.md           ← 本文件：机制、接入方式、移植清单、注意事项
├── access-gate.js      ← 核心模块（CommonJS）：createAccessGate() / normPw
├── set-access.cjs      ← 命令行：生成/重设口令，写 access.json（scrypt 哈希 + HMAC secret）
├── example-http.js     ← 最小可运行示例（原生 http + 口令门 + WS 握手校验）
└── test.cjs            ← 自测（零依赖，Node ≥ 18）：19 项断言，直接 node access-gate/test.cjs
```

## 1. 结论先说

- **不用改前端/业务代码**。门在服务端 HTTP 层：未验证时根本不下发业务页面/接口，前端绕不过；WebSocket 握手在服务端再校验一次 Cookie。
- 前提：线上是**你控制的 Node HTTP 服务**（原生 `http` / Express / Koa 都行）。纯静态托管要加一个最小 Node 静态服务（`example-http.js` 可当骨架）。
- 它**不是账号系统**：一个口令全员共用，没有用户表、没有找回、不能单独吊销某台设备（要给所有人踢下线只能换 `secret`）。定位是「把公开链接变成只有知道口令的人能进」。

## 2. 快速试跑（不接任何项目）

```bash
node access-gate/set-access.cjs 你的口令     # 在当前目录生成 access.json（记得加进 .gitignore）
node access-gate/example-http.js            # http://127.0.0.1:3000 先看到登录页，输入口令后进示例页
ACCESS_OPEN=1 node access-gate/example-http.js   # 跳过口令门（本地开发/自测）
node access-gate/test.cjs                   # 模块自测（19 项）
```

## 3. 接入方式

### 3.1 原生 `http`（3 步）

```js
const http = require("http");
const path = require("path");
const { createAccessGate } = require("./access-gate/access-gate.js");

const gate = createAccessGate({
  configPath: path.join(__dirname, "access.json"),   // 不传默认 process.cwd()/access.json
  page: { title: "我的应用 · 请输入访问口令", h1: "我的应用", intro: "这个站点需要访问口令。" },
});

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname === "/health") { res.writeHead(200); res.end("ok"); return; }  // ① 探活放最前，不走门
  if (gate.intercept(req, res, u)) return;           // ② 口令门：登录页 / POST /__auth / 未登录 / 续期
  // ③ 以下只会在「已登录」时执行：你的静态服务 / API 路由
});

server.on("upgrade", (req, socket, head) => {        // ④ 有 WebSocket 就加这两行
  if (!gate.verify(req)) { gate.writeUpgrade401(socket); return; }
  // ... 你的 WS 升级逻辑 ...
});
```

如果自己伺服静态文件，别忘了把 `if (gate.isHiddenPath(p)) { 404 }` 放在读文件之前（挡住 `.git/`、`access.json` 等）。

### 3.2 Express / Koa（中间件形式）

```js
const gate = createAccessGate({ configPath: path.join(__dirname, "access.json") });
app.get("/health", (req, res) => res.send("ok"));   // 探活：必须挂在门之前
app.use(gate.createMiddleware());                    // 挂在静态目录与业务路由之前
app.use(express.static("public"));
// WS：wss = new WebSocketServer({ noServer: true });
// server.on("upgrade", (req, socket, head) => {
//   if (!gate.verify(req)) return gate.writeUpgrade401(socket);
//   wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
// });
```

> Koa 没有 `(req,res,next)` 形态，用原生 `http` 的接法或自己把 `intercept` 包一层 ctx adapter；机制不变。

### 3.3 静态文件服务的两个硬要求

1. `access.json`、点开头路径必须返回 404（用 `gate.isHiddenPath(pathname)` 判断，或把静态根目录限制为 `public/` 不要放配置在里头）。
2. 未登录访问**必须看到登录页而不是 401**（见 §5 设计取舍第 1 条）。

## 4. API 一览（`createAccessGate(options)` 返回值）

| 成员 | 说明 |
|---|---|
| `enabled` / `note` | 口令门是否生效 / 状态文本（`on (access.json)`、`on (env ACCESS_PASSWORD)`、`off…`），写启动日志用 |
| `intercept(req, res, url)` | **主入口**。处理 `/__auth`、未登录拦截（GET/HEAD→200 登录页，其它→401）、已登录快到期时自动 `Set-Cookie` 续期。返回 `true` = 请求已被处理完；`false` = 放行给业务 |
| `createMiddleware()` | Express 风格 `(req,res,next)`，内部就是 `intercept` |
| `verify(req)` | 只判断是否已登录（不写响应），给 WebSocket 升级 / 特殊路由用 |
| `writeUpgrade401(socket)` | 写 `HTTP/1.1 401` 并销毁 socket |
| `isHiddenPath(pathname)` | 点开头段或文件名命中 `hideNames`（默认 `access.json`）→ 应 404 |
| `checkPw(pw)` / `normPw` | 校验 / 归一化（NFKC → 只留字母数字 → 大写） |
| `cookieHeader(req)` / `tokenInfo(req)` / `clientIp(req)` / `loginPage(…)` | 底层件，一般不用直接调 |

### 配置项（都有默认值）

| 选项 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 显式开关：设 `false` 时完全不读配置、直接放行（`enabled=false`、`note="off (disabled)"`）。移植方想「代码里常驻关掉」就用它，别靠删 `access.json`（托管沙箱可能保留旧文件） |
| `configPath` | `process.cwd()/access.json` | 口令配置文件路径 |
| `page` | `{ title:"请输入访问口令", h1:"访问口令", intro:"这个站点需要访问口令。", placeholder:"访问口令", button:"进 入" }` | 登录页文案 |
| `cookieName` | `sw_access` | Cookie 名 |
| `cookieTtl` | 365 天 | 会话有效期（秒） |
| `renewWindow` | 300 天 | 剩余不足该值时，任意已登录请求自动续期 |
| `maxFail` / `lockMs` / `winMs` | 3 次 / 5 分钟 / 10 分钟 | 连续输错锁定策略与计数窗口 |
| `authPath` / `healthPath` | `/__auth` / `/health` | 登录提交路径 / 健康检查路径（`intercept` 对 health 直接放行给业务） |
| `secure` / `secureHostRe` | `"auto"` / `/\.workbuddy\.host(:\d+)?$/i` | Cookie 是否加 `Secure`：`auto` = `x-forwarded-proto: https` 或 host 命中正则；也可写死 `true/false` |
| `hideNames` | `["access.json"]` | `isHiddenPath` 额外隐藏的文件名 |

环境变量：`ACCESS_OPEN=1` 完全跳过口令门（本地开发/自动化测试）；`ACCESS_PASSWORD=明文` 只用于测试（不读文件，每次启动随机 secret，重启即掉登录）。

## 5. 机制（`access-gate.js` 里 7 块）

| 块 | 函数 | 做什么 |
|---|---|---|
| ① 配置加载 | 模块初始化 | `ACCESS_OPEN=1` → 关闭；`ACCESS_PASSWORD` → 环境明文模式；否则读 `access.json`：`salt` + `hash`(scrypt) + `secret`(HMAC 密钥)。读不到就**自动关闭**（启动日志会显示 `off (no access.json)`，不会把站锁死） |
| ② 口令校验 | `normPw` / `checkPw` | 归一化（NFKC → 只留 `[0-9A-Za-z]` → 大写；空格/回车/连字符/全角都忽略）→ `scryptSync(pw, salt, 32)` → `timingSafeEqual`。**明文不落盘**，`access.json` 只有随机盐和哈希 |
| ③ 会话 Cookie | `signExp` / `makeToken` / `cookieHeader` / `tokenInfo` | `sw_access=<过期时间戳>.<HMAC-SHA256(secret,"sw1\|"+exp)>`；`HttpOnly; SameSite=Lax; Max-Age=31536000; Path=/`（按需 `Secure`）。服务端**无状态**验签+验过期；剩余不足 `renewWindow` 时任意已登录请求自动续期 → 活跃设备永不过期 |
| ④ 请求拦截 | `intercept` | 顺序：`healthPath` 放行 → `authPath` 交给 `handleAuth` → 未登录：GET/HEAD 返 **200 登录页**、其它方法 401 → 已登录：放行，必要时续期 Cookie |
| ⑤ 登录页/提交 | `loginPage` / `handleAuth` | 表单 `POST authPath`，`action` 保留当前查询串（平台要求的 `?sharecode=` 等不会丢）；`next` 只允许站内单斜杠路径；成功 `303` + `Set-Cookie` 跳回 `next`；失败 `401` 登录页只提示「口令不对，再试一次」；被锁 `429` + `Retry-After`，提示「请约 N 分钟后再试」 |
| ⑥ 防爆破 | `clientIp` / `authLocked` / `authFail` / `authOk` | 同一客户端连续输错 `maxFail`(3) 次即锁 `lockMs`(5 分钟)，第 3 次就锁、锁定期内正确口令也要等；成功登录 / 窗口过期 / 锁定解除后重新计数；计数在内存（重启清零、多实例不共享）。客户端识别取 `X-Forwarded-For` **最左侧**（见 §6） |
| ⑦ WS 握手 | `verify` / `writeUpgrade401` | 升级请求前验 Cookie，不过就 `401` 断 socket——只拦页面不拦 WS 等于没拦 |

### 一次访问的时序

```text
首次打开链接
  GET /?xxx ─────────────────► 无有效 Cookie → 200 登录页（不含业务页面）
  输入口令 → POST /__auth?xxx
     ├─ 口令错（第 1、2 次）──► 401 登录页「口令不对」
     ├─ 第 3 次错 ───────────► 锁 5 分钟，之后一律 429 + Retry-After（显示剩余分钟）
     └─ 口令对 ──────────────► 303 Location: next
                                Set-Cookie: sw_access=exp.sig; HttpOnly; SameSite=Lax; Max-Age=31536000
  GET /?xxx (带 Cookie) ─────► 200 业务页面
  WS /ws (带 Cookie) ────────► 101 升级成功

同一浏览器之后：自动带 Cookie 直接进；剩余 < 300 天时自动续期
```

### 为什么这么设计（取舍）

1. **未登录 GET 回 200 登录页，不回 401/403**：托管平台的健康探测/边缘会检查状态码，401 可能被判服务挂掉；200 登录页对浏览器效果相同，且不含任何业务内容。
2. **登录态放 HttpOnly Cookie，不放 localStorage / 前端遮罩**：前端遮罩看源码就能绕过；Cookie 由服务端签发校验，页面脚本读不到改不了。
3. **无状态 HMAC，不做服务端会话表**：重启、重新部署、多实例都不掉登录；代价是不能单独吊销某个 Cookie，要全员失效只能换 `secret`（`set-access.cjs` 默认保留旧 `secret`，所以只改口令不踢老设备）。
4. **口令只存哈希，`access.json` 不进公开仓库**：仓库泄露 ≠ 口令泄露；但部署时它必须随目录上传到服务端。
5. **`next` 白名单**：只允许 `/` 开头的站内路径，防登录后被跳到外站（开放重定向）。
6. **登录页表单保留当前查询串**：平台入口常带 `?sharecode=` / `?invite=` 之类参数，提交 `POST /__auth` 时必须带上，否则边缘可能拦掉或丢参数。
7. **登录页不写任何规则说明**：不暴露口令格式、锁定策略、运维命令；规则只写在文档里。
8. **连续输错锁定**：防误输/低强度试探；不是防暴力破解的主力（主力是 16 位高熵口令 + scrypt）。

## 6. 部署注意事项 / 已知限制

- **客户端 IP 取 `X-Forwarded-For` 最左侧**：本项目线上实测链是 `客户端IP, 客户端IP, 边缘节点IP, 内网IP` —— 后面几跳**每个请求都在变**（43.x / 101.x / 10.137.x），所以 **不能用最后一跳**（用 `pop()` 会每次换桶、锁定永远不生效，已踩过），也不能用 `x-real-ip`（是内网且会变）。取最左侧的代价：客户端故意伪造 XFF 前缀可绕过限速（只影响防误输限流，不影响口令校验）。**移植到新平台先打日志看 XFF 实际格式再决定**；平台完全不传 XFF 时会退化成 socket 地址（反代后可能所有人共用一个 IP，一人输错 3 次锁所有人 5 分钟）。
- **锁定计数在内存**：重启/重新部署清零；多实例不共享（每实例独立）。
- **`Secure` 判定**：默认 `x-forwarded-proto=https` 或 host 命中 `secureHostRe`；换域名后若是 HTTPS 可把 `secure` 设 `true`（或改正则），不加 `Secure` 也能用（HttpOnly 仍在）。
- **`ACCESS_OPEN` 不要带上线**；忘了放 `access.json` 会自动关闭口令门而不是锁死全站，启动日志会打印状态（`[access gate: ...]`）。
- **口令归一化规则**：不区分大小写，空格/回车/连字符/全角都忽略；`set-access.cjs` 与模块共用同一个 `normPw`，不会对不上。
- **改口令后要重新部署**（平台按目录上传，运行中的进程不会自动读新文件）；已登录设备因 `secret` 保留而不掉线。

## 7. 移植到其它项目（清单）

1. **拷目录**：把 `access-gate/` 整个拷进目标项目（或只在部署产物里带上）。零依赖，不用 npm install。
2. **生成配置**：在目标项目根执行 `node access-gate/set-access.cjs`（随机口令）或 `node access-gate/set-access.cjs 你的口令`；把 `access.json` 写进 `.gitignore`（**不要进公开仓库**，但要随部署上传）。
3. **接门**（按 §3）：`createAccessGate({ configPath, page })` → `/health` 放行 → `gate.intercept(req,res,u)` → 静态/业务路由；有 WebSocket 在 `upgrade` 最前面 `gate.verify`；静态服务前加 `gate.isHiddenPath` 404 判断。
4. **本地/CI**：`ACCESS_OPEN=1` 跳过口令门；测口令本身用 `ACCESS_PASSWORD=xxx` 或临时 `access.json`。可直接照抄 `access-gate/test.cjs`（起一个挂了 gate 的最小 http 服务逐项断言）。
5. **上线验证**（curl / fetch 五步）：
   ```bash
   curl -i "https://域名/?sharecode=..."                         # 200 且是登录页，不含业务内容
   curl -i -X POST "https://域名/__auth?sharecode=..." -d "pw=口令"   # 303 + Set-Cookie: sw_access=...
   curl -i -H "Cookie: sw_access=..." "https://域名/?sharecode=..."   # 200 业务页面
   curl -i "https://域名/access.json?sharecode=..."              # 404（或登录页）
   # 同一 IP 连错 3 次 → 第 4 次即使口令对也 429 + Retry-After ≈ 300
   ```
6. **健康检查**：确认 `/health` 在门之前且返回 200；确认平台探活路径不是别的名字（改 `healthPath`）。

### 需要多用户 / 找回 / 按人吊销？

那是账号系统（注册、登录、会话库）的活，不在本模块范围。想「几个人各自一个口令」：把 `access.json` 改成数组按 `id` 存多个 `{salt,hash}`、登录页多传一个 `id`、`checkPw` 按 `id` 找哈希即可——机制不变，当前版本没做。

## 8. 与主项目的关系

- 本仓库 `server.js` 顶部 `createAccessGate({ enabled: process.env.ACCESS_GATE === "1", configPath: path.join(ROOT, "access.json"), page: {…走到日落的文案… } })`（**本项目默认关闭**；`ACCESS_GATE=1` 才启用）；
  请求处理里一行 `if (GATE.intercept(req, res, u)) return;`，静态文件前 `GATE.isHiddenPath(p)`，WS 升级前 `if (!GATE.verify(req)) { GATE.writeUpgrade401(socket); return; }`。
- 本仓库的 `access.json` 由 `access-gate/set-access.cjs` 生成，`.gitignore` 忽略。
- 回归：`node access-gate/test.cjs`（模块级）与 `node tools/t42_access_gate.mjs`（真实 `server.js` + 本仓库 `access.json` 结构）。
- 版本：目录内模块 `VERSION = "1.0.0"`，与主项目版本号各自独立；主项目把本目录当普通源码随仓库走。
