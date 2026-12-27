# 走到日落 · 重制版（sunset-walk-lite-remake）

第一人称散步模拟器《走到日落》的**同主题升级重制版**：沿着一条林间小路一直走，看太阳慢慢落到山后面，天自己黑下来、亮起来。
**单文件纯前端，零构建、零外部素材依赖** —— 天空 / 远山 / 云 / 星月 / 地面由 Canvas 2D 实时绘制，所有需要真实遮挡的物体（路面、水面、长椅、树、草、人物）由自研 WebGL 深度层统一 z-buffer 渲染；音乐与音效全部由 WebAudio 实时合成；附带零依赖的 Node 同源 WebSocket 服务，支持同房间多人一起散步、发表情。

> 本作是作者旧作 **[sunset-walk-lite](https://github.com/FDavis348915654/sunset-walk-lite)**（v1.6.3）的同主题升级重制版：沿用其题材、玩法骨架与技术路线，**代码从零重写**，并升级了画面、光影、地图、发现物与联机协议。
>
> **在线试玩**（作者部署的联机实例）：https://sunset-walk-remake.app.workbuddy.host/?sharecode=WHZOP6YKOI —— 也可以按下面「快速开始」在本机运行。

![走到日落 · 重制版](docs/screenshots/photo.png)

| 午后 | 日落 | 暮色萤火 |
|---|---|---|
| ![](docs/screenshots/afternoon.png) | ![](docs/screenshots/sunset.png) | ![](docs/screenshots/dusk.png) |

| 深夜（月亮 · 路灯 · 萤火） | 清晨薄雾 |
|---|---|
| ![](docs/screenshots/night.png) | ![](docs/screenshots/dawn.png) |

| 俯视 2.5D 地图 | 长椅近景（低模多面体） | 手机竖屏 |
|---|---|---|
| ![](docs/screenshots/topview.png) | ![](docs/screenshots/bench.png) | ![](docs/screenshots/mobile.png) |

出发界面与「怎么玩」面板：

![出发界面](docs/screenshots/veil.png)
![怎么玩](docs/screenshots/panel.png)

---

## 快速开始

**只玩单机**：直接双击 `index.html` 就能跑（`file://` 下自动退回单机散步，不连服务器）。

**带联机 / 本机服务器**（只需要 Node，无第三方依赖）：

```bash
node server.js            # 或 npm start
# 浏览器打开 http://127.0.0.1:3000
```

- 同一个链接 / 同一个房间的人会互相看见（小人、名字牌、坐姿、表情气泡）；左上角徽标显示在线人数。
- `?room=房间名` 进自定义房间，默认 `lobby`；**单房间上限 60 人**，干净地回到"所有人都在同一个房间"的体验。
- 纯静态托管（GitHub Pages 等）只能单机散步；联机需要运行 `server.js`。
- 访问口令门（见下）是可选开关：**本项目线上默认关闭**（`server.js` 里 `enabled: process.env.ACCESS_GATE === "1"`，默认 `false`，打开链接直接进游戏）；想启用见下。本机想跳过口令门用 `ACCESS_OPEN=1 node server.js`。

### 访问口令（输一次，设备长期免输入）

线上实例由独立模块 [`access-gate/`](access-gate/README.md) 提供访问口令门（`server.js` 引入它，业务/游戏代码不用改）：未验证时任何页面只显示登录页；输入口令后服务端下发 **HttpOnly 长期 Cookie（365 天，剩余不足 300 天时活跃访问自动续期）**，同一台设备/浏览器之后长期免再输，换设备才需要再输一次；联机 `/ws` 同样校验这份 Cookie。

- 口令配置在仓库根 `access.json`（scrypt 哈希 + HMAC 密钥；**已 `.gitignore`，不进 GitHub**，随部署上传服务端）。没有 `access.json` 时口令门也会自动关闭（启动日志 `[access gate: off (no access.json)]`）。
- **本项目当前默认关闭**：`server.js` 传 `enabled: process.env.ACCESS_GATE === "1"`，默认 `false`（启动日志 `[access gate: off (disabled)]`，即使目录里还有 `access.json` 也不拦）。重新启用：`node access-gate/set-access.cjs` 生成 `access.json`，并用 `ACCESS_GATE=1 node server.js` 启动（部署时 startCmd 写 `ACCESS_GATE=1 node server.js`），或把 `server.js` 里的默认值改回 `true`。原配置备份在本地 `.workbuddy/access-backup.json`（不入库、不随部署上传）。
- 重设口令：`node access-gate/set-access.cjs`（随机生成强口令并打印）或 `node access-gate/set-access.cjs 你的口令`；不区分大小写，空格/连字符等符号可省略（如 `trptwk6ptwjtqcvb` 等价于 `TRPT-WK6P-TWJT-QCVB`）；会保留签名密钥，已登录设备不掉线；**改完需重新部署线上生效**。
- 防爆破：同一客户端**连续输错 3 次锁定 5 分钟**（期间正确口令也要等解锁；按真实客户端 IP 计数，反代后不会互相误锁）。登录页只保留输入框与进入按钮，不展示任何口令规则/运维说明。
- 实现机制、接入方式（原生 http / Express / WebSocket）、设计取舍与**移植到其它项目线上部署的步骤**见 [access-gate/README.md](access-gate/README.md)（同目录自带 `example-http.js` 示例与 `test.cjs` 自测）。
- 本地开发 / 自测：`tools/harness.mjs` 起的服务默认 `ACCESS_OPEN=1` 跳过口令门；直接打开 `index.html`（`file://`）不经过 `server.js`，也不受口令影响。

### URL 参数（调试 / 分享特定时刻）

| 参数 | 说明 |
|---|---|
| `?t=0.66` | 初始时刻（0~1：`0.08` 日出、`0.39` 正午、`0.66` 日落、`0.88` 深夜、`0.13` 清晨） |
| `?z=120&x=0&yaw=0` | 指定出生位置（`z` 沿路、`x` 相对路中心偏移、`yaw` 朝向弧度） |
| `?auto=1` | 跳过出发界面直接开始（自动化截图 / 测试用） |
| `?name=阿远` | 联机昵称（也可在出发界面填） |
| `?view=top` | 以俯视 2.5D 开场 |
| `?nogl=1` | 强制使用 2D 回退渲染（Chrome 无 WebGL 时自动回退） |

---

## 操作

| 动作 | 电脑 | 手机 |
|---|---|---|
| 前进 / 后退 | `W` / `S` 或 `↑` / `↓` | 左下摇杆上下推 |
| 左右平移 | `A` / `D` 或 `←` / `→` | 左下摇杆左右推 |
| 上下左右看 | 按住画面拖动（左右甩带惯性） | 在画面上左右 / 上下滑动 |
| 慢慢走 | 按住 `Shift` | — |
| 坐下 / 起身 | `E` / 空格 | 右下「坐一会儿 / 起身」 |
| 自动走 | `F` | 右下「自动走」（沿路走，面向道路哪头就往哪头；行进中转头看风景后掉头会跟随） |
| 切换第一人称 / 俯视 2.5D | `V` | 右下「视角」 |
| 俯视点地面移动 | 鼠标点地面 | 点地面 |
| 俯视缩放 / 平移 | 滚轮缩放，拖动平移 | 拖动平移 |
| 暂停 / 继续时间 | `T` | 左上 ⏸ 按钮 |
| 时间快进（×10） | `R` | 左上 ⏩ 按钮 |
| 存一张相片 | `P` | 左上 ▣ 按钮 |
| 音乐 / 音效开关 | `M` | 左上 ♪ 按钮 |
| 表情 | `G` 或右侧「表情」 | 右侧「表情」 |
| 怎么玩面板 | `H` / `?` 或右上 `?` | 右上 `?` |

设置（静音、时间暂停、视角）与统计（累计里程 / 步数 / 相片 / 小发现 / 已拾取清单）自动存 `localStorage`。

---

## 玩法与重制要点

保留原版全部核心体验（无尽的林间小路、自己落下的太阳、真实长椅、自动走、俯视 2.5D、相片、小发现、联机表情），并重做/新增：

- **画面与光影全面重写**
  - 新天空色表：深夜 → 黎明 → 清晨 → 午后 → 傍晚 → 日落 → 暮色 → 入夜 10 段平滑插值；太阳圆盘 + 光晕**只画在天际线以上**，沉到山后会被山脊一段段遮住；贴地平线的扁宽暖色霞光带随下沉渐显。太阳**东升西落**：日出于东方（面向日落方向走时在身后），正午在左侧（南），日落在前进方向（西）；早晚影子方向随太阳方位左右反转。地平线有雾带柔化 + 天际线平滑过渡，走动时远处轮廓不会「跳」。
  - **三层远山**按方位角投影（转头时随视角移动），山体一直填到地平线以下，谷地里露出的是远山剪影而不是一块天空底色；薄雾带更克制（清晨加浓）。
  - 云被夕阳染成暖粉橘、带云底阴影；**弯月**带光晕；星星会闪烁；白天的**飞鸟**成群掠过。
  - **两种树**（阔叶树 3 种色调 + 松树 2 种色调，5 层伞形树冠），树冠顶部在黄昏/清晨被染上暖光；石头带苔、灌木带浆果、还有会随风的**芦苇/蕨类/草簇/野花（4 色）**和**红蘑菇**。
  - **萤火虫**：黄昏到黎明前在草间缓缓浮动、明明灭灭（additive 光点）；**水面金色波光**在太阳偏低时顺着溪流/河湖闪动。
  - **真实 z-buffer**：地形坡地深度预写、路面纹理、水面、长椅每个面、树草人物全部参与同一深度测试，近物遮挡正确。
- **地图**：新的小路曲线（`pathX`），小溪贴着河谷单调下降，右侧河流在部分路段扩成湖泊；路灯加密为每 20m 一盏左右交替，长椅/路牌/小发现更密；路两侧留出 150+ 开阔走廊，晚霞不会被树全挡死。
- **小发现 12 种**（原 8 种）：野花、蘑菇、松果、羽毛、四叶草、橡果、小石子、蒲公英、蜗牛壳、玻璃弹珠、纸飞机、铃兰；走近自动拾取、有微光呼吸提示，集齐有特别文案；面板展示图鉴进度。
- **相片升级**：`P` 生成带米白**相纸边框**的 PNG，底部自动写「走到日落 · 时刻 · 里程」与日期时间 + 版本号。
- **俯视 2.5D 重写**：纯 Canvas 2D + 按区块缓存的 `Path2D`（地面、树冠、松树、灌木、石头、4 色花点），整屏乘法着色；结构物/小发现/玩家/同伴/表情/光晕/萤火在其后现画；点地面走过去、拖拽平移、**滚轮缩放**、目标点涟漪标记；切回第一人称会继续走向选中的落点。
- **长椅**：11 个盒体 → 66 个面的真实低模（坐板 / 两条靠背横板 / 立柱 / 四腿 / 扶手），逐个面做背面剔除 + 近平面 Sutherland–Hodgman 裁剪，绕视角连续成立；坐下 / 起身 0.52s 平滑过渡（坐下时转向椅面、起身保持当前朝向）。
- **联机升级**：自定义昵称；**新加入者立刻收到房间内现有玩家快照**（`peers`），加入广播延迟到第一条真实位置之后（不会在原点闪一下）；位置 8Hz + 指数插值驱动 4 帧行走动画；坐姿同步；表情 12 种（气泡贴在名字牌上方、弹出→短距慢飘→淡出）；心跳 `ping/pong`、半开连接 9s 判死、断线指数退避 + 抖动重连、`sid` 会话恢复（8s 宽限内重连复用同一个 id，其他人看不到闪退）；主动离开（`pagehide`/`beforeunload` 发 `leave`）立即通知。
- **自动走跟朝向**：沿路自动走的方向由朝向决定——启动时面向道路哪一头就往哪头走；行进中可转头看风景，松手约 2.2 秒视线回正，若视线明显停在道路另一头（夹角 >~110°）就顺势掉头沿路走回去。
- **触屏 UI**：摇杆 + 右下 4 个圆形按钮（表情 / 视角 / 自动走 / 互动）+ 顶栏紧凑布局；拖拽有惯性，俯仰跟手。
- **低帧率也按真实时间推进**：帧 dt 上限 80ms 直接用，不会因为机器慢就变成"慢动作"。

---

## 技术要点

| 模块 | 实现 |
|---|---|
| 背景层（`#game`，Canvas 2D） | 天空渐变 → 太阳/霞光（裁剪在地形轮廓线以上）→ 云 → 三层远山 → 飞鸟 → 地面渐变（裁剪到地形天际线）→ 薄雾 |
| 深度层（`#gl`，自研 WebGL1） | 顶点 `pos(2) depth(1) fogT(1) uv(2) col(4)`，着色器里 `gl_Position=vec4(ndc*w, z*w, w)`、`w=depth` 做透视正确深度插值；预乘 alpha，`blendFunc(ONE, ONE_MINUS_SRC_ALPHA)` |
| 每帧桶顺序 | ① 地形坡地深度预写（只写 z）→ ② 路面（程序化 512×1024 无缝土路纹理，写深度）→ ③ solid：水面 + 长椅面（写深度）→ ④ sprites：树/草/花/长椅影子/小发现/人物/蝴蝶/落叶/水纹，按深度远→近排序，只测深度不写深度 → ⑤ adds：路灯光晕、萤火、水面波光（加色混合）→ ⑥ overlay：名字牌/表情气泡（关深度测试置顶，逐张缓存纹理） |
| 精灵图集 | 全部程序化绘制到一张 1024×1024 图集（按高度 shelf packing，约 674 行）；`glTexFromCanvas` 在 CPU 端翻转 + 预乘 alpha |
| 地形 | `groundH(x,z)`：丘陵基项 + 河流/湖泊 V 形剖面（河床低 6、水边齐水面、岸外 .38 坡）+ 小溪河谷（右岸收在路缘前）+ 路面横向找平；`computeSil()` 隔列射线求天际线（64 列），`terrainOcc()` 软遮挡 |
| 俯视 2.5D | 世界坐标 → 屏幕（上 = +z，纵向压扁 .62）；每 240×240 区块缓存 `Path2D`，整屏 `multiply` 环境光，再逐帧画结构物/人物；`topChunks` LRU 清理 |
| 音频 | WebAudio 实时合成：四组七和弦色彩 pad + 低音 + 稀疏琶音点奏（舒缓版：约 0.84s 一拍、夜里更慢，长音缓慢起音）、风声、随离水距离变化的溪水声、白天偶尔鸟鸣、夜晚虫鸣、脚步声（路面/草地不同）、拾取/坐下音效；统一主音量 `.6` |
| 联机 | 同源 `/ws?room=&sid=&name=`；`server.js` 手写 RFC6455（掩码校验、分片、16/64 位长度、ping/pong、20s 心跳清僵尸）；客户端 2.5s 应用层 ping、9s 无服务端消息主动重连、指数退避 + 抖动 |
| 访问口令门 | `access-gate/` 独立模块（`server.js` 接入）：`access.json`（scrypt 校验 + HMAC 签名 Cookie `sw_access`，365 天、活跃自动续期）；未登录 GET 只回登录页、`/ws` 升级 401；连续错 3 次锁 5 分钟；详见 `access-gate/README.md` |
| 自适应 | 触屏 `dpr=min(devicePixelRatio,1.5)`、桌面最高 2；帧时间持续 >23ms 自动降内部分辨率（`renderScale` 1→0.6，`?rs=1` 可锁定）；FOV：竖屏保持宽广水平视角，横屏/桌面按纵向视角约 63° 反推（上限约 112°） |

### 联机协议（JSON 文本帧）

```text
客户端 → 服务端： {t:"pos",x,z,y,s}  {t:"emote",e}  {t:"ping",t0}  {t:"leave"}
服务端 → 客户端： welcome / peers / join / p / emote / bye / count / pong
```

- `welcome`：自己的 `id`、房间、在线人数；`peers`：现有玩家快照；`join`：有人加入（收到其第一条 `pos` 后才广播）；`p`：位置（服务端过滤 60ms 限频、坐标取整、yaw 保留两位小数）；`emote`：每人 250ms 限频、截 2 个码点；`bye`：离开；`count`：在线人数。
- 会话恢复：非主动断线进 8s 宽限期，同 `sid` 重连复用 `id` 且不广播 `join`/`bye`；主动 `leave` 立即广播 `bye`。

### 自测钩子（`window.*`，方便自动化 / 调试）

`__walk()` 状态快照 · `__walkAt(t)` 调时刻 · `__walkTp(z,yaw,off)` / `__walkPlace(x,z,yaw)` 传送 · `__gl()` 渲染统计与错误 · `__audio()` · `__net()` · `__near(type,dz)` 找前方物件 · `__chunkInfo(cx,cz)` · `__creekInfo(z)` · `__tapTarget()` · `__peerAdd / __peerMove / __peerEmote / __peerDel / __peerState`（不经过服务器的假玩家）· `__atlas()` 导出精灵图集 · `__skip(type)` 跳过某类物件绘制 · `__glPx(x,y)` 读 GL 层像素（需 `?keepgl=1`）。

---

## 工程结构

```text
.
├── index.html          ← 全部游戏代码（单文件，改代码只改它）
├── server.js           ← 静态服务 + 同源 WebSocket 房间广播（零依赖）
├── package.json
├── README.md / AGENTS.md / CHANGELOG.md / LICENSE（MIT）
├── docs/screenshots/   ← README 截图（无头截取）
├── access-gate/        ← 访问口令门（独立可移植目录：README / access-gate.js / set-access.cjs / example-http.js / test.cjs）
├── access.json         ← 本地访问口令配置（.gitignore、不进仓库；access-gate/set-access.cjs 生成）
└── tools/              ← 无头 Chrome 自测脚本（harness + t14~t42；输出到 .shots/）
```

- **开发记录**：[AGENTS.md](AGENTS.md) —— 现状、源码速查表、踩坑清单（§4，改代码前必读）、测试方法、换机器继续开发步骤。
- **版本记录**：[CHANGELOG.md](CHANGELOG.md)。

### 开发与自测（换机器继续开发）

只要 Node ≥ 18（零依赖，不用 `npm install`）；跑无头测试需要本机有 Chrome / Edge / Chromium（或用环境变量 `CHROME_PATH` 指定浏览器可执行文件）：

```bash
node server.js                                              # 本机联机版 http://127.0.0.1:3000
node tools/extract.cjs && node --check tools/extracted.js   # 语法检查（内联脚本）
node tools/t30.mjs                                          # 全流程回归
node tools/t36_auto_dir.mjs                                 # 自动走方向专项回归
```

自测截图输出到 `.shots/`（已 gitignore）；全部脚本说明见 [AGENTS.md §5](AGENTS.md)。

---

## License

[MIT](LICENSE) © 2026 Davis

