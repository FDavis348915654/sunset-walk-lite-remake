# 开发记录 / AI 协作说明（走到日落 · 重制版 · sunset-walk-lite-remake）

> 给下一个接手的人或 AI：先读 `README.md`，再读本文件。本文件是工程的**开发记录**：结构、约定、源码速查、踩过的坑、自测方法、已知限制与版本历史。
> 记录重制版（v2.0.15）的现状与经验；版本变更明细见 [CHANGELOG.md](CHANGELOG.md)。

## 0. 现状

- 工程名 **sunset-walk-lite-remake**，版本 **v2.0.6**（v2.0.1 修联机小人坐姿腿部坐标，§4.13；v2.0.2 自动走方向跟随朝向，§4.14；v2.0.3 路灯加色光晕由紫色改回暖黄，§4.15；v2.0.4 太阳东升西落、方位角随时刻变化，§4.16；v2.0.5 背景音乐音量与飞鸟节奏，§4.17/§4.18；v2.0.6 地平线平滑与雾气带、遮挡缓存与自适应分辨率，§4.19/§4.20；v2.0.7 音乐改舒缓，§4.21；v2.0.8 俯视图水系层级与点击打断自动走，§4.22/§4.23；v2.0.9 线上访问口令门，§4.24；v2.0.10 口令归一化忽略连字符/符号，§4.25；v2.0.11 输错 3 次锁 5 分钟 + 按真实客户端 IP 计数，§4.26；v2.0.12 登录页去掉说明文字，§4.27；v2.0.13 口令门抽成独立可移植目录 `access-gate/`，§4.28；v2.0.14 本项目默认关闭口令门（`ACCESS_GATE=1` 才启用），§4.29；v2.0.15 声音开关 0.15s 主音量淡入淡出（消除关声爆音），§4.30）。单文件前端 `index.html`（约 2900 行 / 162 KB，无外部依赖、除一行上线统计脚本外无网络资源请求）+ 零依赖 Node 服务 `server.js`（静态文件 + 手写 RFC6455 WebSocket 房间广播）+ 独立目录 `access-gate/`（访问口令门，零依赖，可整目录移植）。
- 前作（作者自己的旧作）：[sunset-walk-lite](https://github.com/FDavis348915654/sunset-walk-lite)（v1.6.3）—— 同主题（第一人称林间散步到日落）、同技术路线（Canvas 2D 背景 + 自研 WebGL 深度层）重制，代码全部重写并有画面/玩法/联机升级。
- 直接双击 `index.html` 为单机模式；`node server.js` 后访问 `http://127.0.0.1:3000` 可联机。
- 线上演示（作者部署的 WorkBuddy Node 托管实例）：https://sunset-walk-remake.app.workbuddy.host/?sharecode=WHZOP6YKOI

**换一台机器继续开发，只要三步**：① 装 Node ≥ 18（无 npm 依赖，不用 `npm install`）；② `node server.js` 打开 `http://127.0.0.1:3000` 看效果；③ 改 `index.html` 后按 §5 跑 `node tools/extract.cjs && node --check tools/extracted.js` 与 `node tools/t30.mjs` 回归（跑无头测试需本机有 Chrome/Edge/Chromium，或设置 `CHROME_PATH`）。所有状态在 `localStorage`，无数据库、无构建产物。

## 1. 仓库结构

```text
.
├── index.html          ← 全部游戏代码（渲染、地形、音频、联机、UI、自测钩子）★ 改代码只改它
├── server.js           ← 静态服务 + 同源 WebSocket 房间广播（零依赖）
├── package.json        ← 工程信息 + npm start
├── README.md           ← 玩法 / 操作 / 技术要点 / 协议
├── AGENTS.md           ← 本文件（开发记录）
├── CHANGELOG.md        ← 版本变更记录
├── LICENSE             ← MIT 开源协议（Copyright (c) 2026 Davis）
├── .gitignore          ← 忽略自测产物 .shots/、tools/extracted.js、本地工具链数据等
├── docs/screenshots/   ← README 用截图（由 tools 无头截取）
├── access-gate/         ← 访问口令门独立目录（README 机制/接入/移植 + access-gate.js + set-access.cjs + example-http.js + test.cjs；server.js 直接 require 它）
├── tools/              ← 无头 Chrome 自测脚本（harness + 回归用例；运行时输出到 .shots/）
└── .workbuddy/         ← 本地工具链内部数据（会话记忆、截图缓存等，已 gitignore，不入库）
```

## 2. 约定

- **访问口令门（`access-gate/`）**：实现全在 `access-gate/access-gate.js`（`server.js` 只 require 并调 `GATE.intercept / GATE.isHiddenPath / GATE.verify / GATE.writeUpgrade401 / GATE.note`；改门只改这个目录，不要往 `server.js` 里写回逻辑）。线上配置在根 `access.json`（已 `.gitignore`，不进公开仓库、随部署上传）；重设口令 `node access-gate/set-access.cjs [口令]`（归一化为只留字母数字并转大写：不区分大小写，空格/连字符/符号可省略；连续输错 3 次锁 5 分钟，按 X-Forwarded-For 最左侧客户端计数；保留 secret → 已登录设备不掉线；改完需重新部署线上）；机制与移植说明见 `access-gate/README.md`。**本项目默认关闭口令门**（`server.js` 传 `enabled: process.env.ACCESS_GATE === "1"`，默认 `false` → 启动日志 `[access gate: off (disabled)]`，不看 `access.json`）；要重新启用：`node access-gate/set-access.cjs [口令]` 生成 `access.json`，并用 `ACCESS_GATE=1 node server.js` 启动（部署 startCmd 写 `ACCESS_GATE=1 node server.js`），或把 `server.js` 里那行默认值改 `true`。本地/自测：harness 起的服务默认 `ACCESS_OPEN=1` 跳过口令门；`tools/t42_access_gate.mjs` 测门时显式带 `ACCESS_GATE:"1"`。原配置备份在本地 `.workbuddy/access-backup.json`（不入库、不上传）。
- **改代码同步版本号**：`index.html` 顶部 `const VER="v2.0.15"`、`#ver` 里的静态文本、`#veilVer` 里的静态文本（启动时由 `VER` 写入），以及 `package.json` 的 `"version"`；并在 `CHANGELOG.md` 记一条。改一次 +0.0.1。
- 单文件、零外部素材、零构建；不要引入第三方库或外链资源（联机只走同源 WebSocket）。唯一例外：`index.html` `<head>` 里那一行异步访问统计脚本（`@tencent-ai/workbuddy-analytics`，上线统计用，勿删勿改；在自己环境不需要可删，不影响功能）。
- 代码风格：ES2015+（const/let/箭头/模板字符串/Map/Set/Path2D），无框架无 TS；尽量扁平控制流；`node --check` 必须过。
- 回复用中文；改完跑一次自测（见 §5）。

## 3. 源码速查（`index.html`）

顶部大注释有目录（1~16 节）。关键函数：

| 领域 | 名字 |
|---|---|
| 基础 | `clamp/lerp/mix/rgb/ell/rr/resize`、`FOG_T/SPRITE_MODE/fc()` |
| 地形与水 | `pathX / creekX / creekSurf / riverX / riverHalf / riverSurf / hillsH / groundH / inWater`；`getChunk2 / roadObjsFor` |
| 天空与时间 | `SKY_K / skyAt / shade / fogCol / phaseName / lampLevel / sunElev / sunAz / angDiff`；`drawSky / drawSun / drawClouds / drawMountains / drawBirds / drawGround / drawFog` |
| 投影/轮廓 | `proj / projElev / projRaw / clipRoadQuad / computeSil / terrainOcc / occCached / terrainClipPath / skyClipPath` |
| 精灵烘焙（2D 绘制函数） | `drawTree / drawPine / drawTuft / drawFlower / drawBush / drawRock / drawSapling / drawReed / drawFern / drawMush / drawSign / drawLamp / drawPick / drawPeer / drawPeerSit / drawBfly / drawLeaf` |
| 长椅低模 | `BENCH_BOXES / BENCH_FACES / benchFacePoly / benchGL / drawBench2D` |
| 深度层 | `glInit / glTexFromCanvas / glRoadTex / makeSprite / glSpritesInit / glEmoteTex / glLabel / drawObjectsGL` |
| 俯视 2.5D | `TOP_STYLES / buildTopChunk / getTopChunk / topPerson / drawTop / topTap / topK / topCenter` |
| 交互 | `update / benchSeat / standUp / doInteract / toggleAuto / autoWalkDot / autoWalkDir / stopAuto / toggleView / togglePause / toggleFast / toggleSound / toggleEmotePanel / snap / snapNow / startGame` |
| 联机 | `netStart / netUpdate / netKick / netLeave / addPeer / sendEmote / drawNetBadge` |
| 访问口令门（`access-gate/access-gate.js`） | `createAccessGate()` → `normPw / checkPw / signExp / makeToken / cookieHeader / tokenInfo / loginPage / clientIp / authFail / authLocked / intercept / createMiddleware / isHiddenPath / verify / writeUpgrade401`；`access-gate/set-access.cjs` 生成 access.json；说明见 `access-gate/README.md`；`server.js` 里只用 `GATE.intercept / GATE.isHiddenPath / GATE.verify / GATE.writeUpgrade401 / GATE.note` |
| 主循环/钩子 | `draw / loop / window.__*` |

## 4. 踩过的坑（务必看）

1. **精灵烘焙漏传 amb = 画成纯黑**：`drawBush/drawRock/drawTuft/drawSign/...` 的 `amb` 参数若为 `undefined`，`shade()` 产生 NaN → `rgb(NaN,..)` 成为非法 `fillStyle` → 画布沿用上一次填充色（多次后变成不透明黑块），在 GL 里表现为"巨大黑绿糊块"。`makeSprite` 里的 `fn` 必须把 `amb=1` 显式传给每个 draw 函数（现 `fc()` 已加兜底：`amb` 非数字按 1 处理）。**调试时用 `__atlas()` 导出图集直接看烘焙结果最快。**
2. **`shade()` 返回数组不是 CSS 字符串**：`ctx.fillStyle = shade([...], amb)` 非法（同理会沿用旧色）。必须 `rgb(shade([...], amb))`。俯视 `drawTop` 的结构物里踩过一次，已全部改 `rgb(...)`。
3. **地平线橙黄色硬块**：天空渐变原本到 `horizon+10` 就保持 `sky.hor` 色延续到底，远山多边形又只在 `horizon+6` 以上填充 → 谷地露出的地带是一条纯橙平带。修法：① 天空渐变地平线以下很快淡成"远山薄雾色"（`drawSky` 里 `hz+.075` 与末尾两段）；② `drawMountains.ridge()` 把山体一直填到 `horizon + vh*.14`；③ `drawGround` 的梯度从 `fg` 更快过渡到草绿；④ `drawFog` 降低不透明度且不漂白。
4. **太阳圆盘遮挡**：圆盘与光晕用 `skyClipPath()`（地形轮廓线以上）裁剪，山脊线会随日照下沉逐段吃掉圆盘；`drawSun` 在 `drawClouds/drawMountains` 之前调，云会从太阳前掠过。
5. **WebGL 预乘 alpha**：`glTexFromCanvas` 手动翻转 + 预乘；shader 里 `col = t.rgb*v_col.rgb*v_col.a*u_shade`、`a = t.a*v_col.a`，混合 `ONE, ONE_MINUS_SRC_ALPHA`、`premultipliedAlpha:true`。图集上传必须用 CPU 端处理，不要依赖 `UNPACK_PREMULTIPLY_ALPHA_WEBGL`。`w=a_depth` 不要改回 `1`。
6. **近物淡出阈值别太大**：曾经用 `al=clamp((f-70)/130)`，结果 4m 外的路灯杆/路牌变成半透明"鬼影柱"；改成 `al=clamp((f-20)/26)`（只在约 1.3 单位内贴脸淡出）。**联机玩家本体单独用 `clamp((f-36)/55)` 淡出，但名字/表情用独立 alpha 保留。** 蝴蝶用 `90→210` 渐显避免贴脸时的超大色块。
7. **水纹别太亮太大**：水面细纹是扁平四边形，`alpha≈.15`、`wl=2.4` 才像波光而不是灰色瓷砖；金色波光走 additive 的 `SPR.glint`（`glK` 兼顾低太阳 + 非夜 + 朝向系数），不要用实体色块。
8. **俯视映射**：屏幕上方 = 世界 +z（朝日落方向），变换 `setTransform(dpr*k, 0, 0, -dpr*k*tilt, …)`；点选逆变换 `wz = c.z - (sy-vh/2)/(k*tilt)`；拖动平移 `topPan.x -= dx/k; topPan.z += dy/(k*tilt)`（注意 z 的符号与 y 向下映射相反）。
9. **低帧率**：`loop()` 的 `dt = min(80ms, now-last)/1000`，不要再 clamp 到 50ms（会变成慢动作）。
10. **联机服务端**：`join` 广播必须在收到第一条 `pos` 后（否则新玩家会先在 (0,0) 闪一下再滑过去）；`peers` 快照只含已 announced 的人；`sid` 重连时旧 socket 的 cleanup 必须检查 `myRec.c !== c` 并安静退出，否则会误广播 `bye` 把同 id 的新连接踢掉。
11. **`file://`**：`netStart()` 检测到 `file:` 直接退回单机；`localStorage` 在部分浏览器 `file:` 下可用但仍 try/catch。
12. **`__glPx` 调试**：需要 `?keepgl=1`（`preserveDrawingBuffer`），且必须在有 GL 内容的像素取样；2D 背景上的像素读出来就是 `[0,0,0,0]`。
13. **精灵内坐标一律以脚底 `y` 为基准**：`drawPeerSit` 里 `SEAT=14*k` 只是"椅面高度"这个**相对量**，腿/躯干/头所有 Y 坐标必须写成 `y-SEAT±…`。v2.0.0 曾把腿的三段 Y 直接写成 `SEAT-3.4*k / SEAT+2.6*k / 4.6*k`（当成画布绝对 y），结果坐姿的小腿+靴子被画到精灵顶部（头顶上方），联机小人坐下像"脚举到头顶"。同类绘制函数（`drawPeer/drawPeerSit/…`）新增部件时务必核对"相对量 vs 绝对坐标"，并实测 `__peerMove(id,x,z,yaw,1)` 的坐姿截图（`tools/t35_sitfix.mjs`）。
14. **自动走方向跟随朝向**：v2.0.0 的自动走固定取前方 140 单位的 `pathX(cam.z+140)`，永远朝 +z（日落方向），背对太阳启动时会被硬拽着转向。v2.0.2 改为 `autoSign`（+1 朝日落 / -1 回程）：启动时 `autoWalkDir()` 用视线在道路切线上的投影（`autoWalkDot()`，阈值 ±.12，横向时按前后分量兜底）判定；行进中保持在 `viewLookT<=0`（视角回正阶段）且投影与当前方向反向 >.35 时才翻转，避免边走边转头看风景时乱掉头。改这块后跑 `tools/t36_auto_dir.mjs`。
15. **路灯加色光晕是紫色**：GL 里路灯的加色光晕调用 `glowAt(hx,hy,R0,p.f,1,.8,.42,ga)` 顶点色即光源颜色（加色 pass `blendFunc(ONE,ONE)`、`u_shade=1`、`u_fog=0`）；v2.0.0 曾写成 `.95,.58,.9`（高红高蓝低绿 = 品红/紫），夜景路灯晕成紫色大圆。暖黄取 (1,.82,.44) 附近；2D 回退的 `drawLamp` 渐变 `rgba(255,224,150)` 才是参照。改完用 `tools/t37_lamp_color.mjs` 拍夜景确认。
16. **太阳方位角不是常量**：v2.0.3 及以前太阳只用固定的 `SUN_AZ=.12` 定位，导致日出和日落都在同一个位置。v2.0.4 起用 `sunAz(clock)`：.08→.70 方位从 `SUN_AZ-π`（东，面向日落方向走时在身后）线性扫到 `SUN_AZ`（西），夜间沿下半弧转回来；所有影子 `sunSide` 与水面波光 `dSun` 都用 `sunAz(clock)`，新增天体/光照方向时别再直接引用 `SUN_AZ`。方位差统一用 `angDiff()` 归一化（`cam.yaw` 不取模）。改完跑 `tools/t38_sun_arc.mjs`。
17. **背景音乐几乎听不见**：v2.0.4 及以前 `musicUpdate` 的 `softTone` 音量只有 pad .026 / 低音 .048 / 琶音 .032，又经 `musicBus(.9)→master(.6)`，实际电平约 -38dBFS（与溪水噪声同档），被脚步声/草丛/拾取音效完全盖住。v2.0.5 整体 ×3.1（pad .085 + 叠层 .042、低音 .15/.105、琶音 .1 + 点缀 .034）；`audioInit` 里 `musicBus` 旁挂 `musicAn`（AnalyserNode，输出不接），`__audio()` 报 `musicRms`。以后调音乐音量先跑 `tools/t39_audio_music.mjs` 看 `musicRms`（正常 avg≈0.04、max≈0.14），别只看 `master`。
21. **音乐要舒缓别急促**：v2.0.5 音量提上来了但节奏还是 .54s/拍、几乎每 2 拍一个 triangle 琶音（.1），听感偏蹦。v2.0.7 重排 `musicUpdate`：`beat=.84+night*.14`、8 拍一小节（约 6.7s 换和弦）；pad 改 sine 长音 .062 + triangle 叠层 .032（`softTone(f,dur,vol,at,type,bus,att)` 新增自定义起音，pad 1.8~2.0s）；低音 .11/.07（起音 1.0~1.2s）；琶音只在 `s%4===2` 且 72% 概率落一个 .05 sine（高八度点缀 .016 概率 22%）。改完跑 `tools/t39_audio_music.mjs`（v2.0.7 实测 avg≈0.046、max≈0.09）。
22. **俯视图河流盖住树**：`drawTop()` 地面层原先是「区块外层、样式内层」的循环，同一区块内水在树前，但一块块的画法会让后画区块的河段盖住先画区块伸过来的树冠。v2.0.8 改为**样式外层、遍历全部可见区块内层**（先所有区块的 creek/river/road，再统一 shadow→trunk→cD/cM/cH→pD/pM→bush/rock/flower）；记住：跨区块重叠的图层必须全局按样式画，别按区块画。
23. **俯视自动走时点地图要能打断**：原版 `topTap()` 是 `if(sitting)standUp(); stopAuto(); tapTarget={…}`，v2.0.8 补齐；否则 `update()` 里 `if(autoWalk){…}` 分支优先于 `tapTarget`，点了地图也被自动走无视。改完跑 `tools/t41_top_fix.mjs`。
24. **线上访问口令门（输一次长期免输入）**：v2.0.9 起有口令门（v2.0.13 起抽到独立模块 `access-gate/`，`server.js` require 它），配置在根 `access.json`（`salt` + `scrypt(规范化口令)` 哈希 + `secret`，已 `.gitignore`，不进公开仓库；随部署上传；`access-gate/set-access.cjs` 生成/重设，保留 secret 所以老设备 Cookie 不失效）。未登录 GET 一律只回登录页且 HTTP 200（别回 401，否则托管平台探活/健康检查会判挂）；`/__auth` POST 校验通过发 `sw_access=exp.HMAC(secret,"sw1|"+exp)`（HttpOnly、SameSite=Lax、365 天；剩余 <300 天访问自动续期）；`/ws` 升级也要校验 Cookie（401），否则联机可绕过；登录页表单 action 要拼上当前 `?sharecode=`，否则平台边缘可能拦 POST；密码/secret 绝不能硬编码进仓库（公开仓库可被伪造 Cookie）。测试：harness 的 `startServer(port,{ACCESS_OPEN:"",ACCESS_PASSWORD:"xxx"})`；改 `server.js` 时注意模板字符串里的 `\r\n` 别被展开成真实换行（node --check 会抓到）。改完跑 `tools/t42_access_gate.mjs`。
25. **口令归一化要忽略连字符/符号**：`set-access.cjs` 随机口令带连字符（`XXXX-XXXX-XXXX-XXXX`），v2.0.9 的 `normPw` 只去空白，用户省略连字符输入就永远对不上（登录页/文档还写着「忽略空格」，容易误导成符号也能省）。v2.0.10 起 `server.js normPw` 与 `set-access.cjs norm` 统一为 `NFKC → 仅保留 [0-9A-Za-z] → toUpperCase()`（全角也能认）；改归一化规则后必须用同一口令重跑 `node access-gate/set-access.cjs <口令>` 重建哈希（secret 保留），否则老哈希失效全站进不去。
26. **登录失败锁定要按真实客户端 IP**：v2.0.11 起连续输错 3 次锁 5 分钟（`AUTH_MAX_FAIL=3`、`AUTH_LOCK_MS=300000`，第 3 次即锁，期间正确口令也 429+Retry-After，显示剩余分钟）。`clientIp()` 取 `X-Forwarded-For` **最左侧**（`split(",")[0]`）：WorkBuddy 线上实测链是 `119.x（客户端）, 119.x, 43/101/140.x（边缘）, 10.137.x（内网）`，后两跳每请求都变 ⇒ 用 `pop()` 末位每次换桶、3 次锁定永远不触发（v2.0.11 初版踩过，线上实测 4 次仍 303 才发现）；也不能直接用 `x-real-ip`（是 10.137.x 内网且会变）。代价：伪造 XFF 前缀可绕过限速，仅防误输用。移植到别的平台先打日志看 XFF 实际格式再决定取哪一段。计数在内存（重启/部署清零，多实例不共享）。改完跑 `tools/t42_access_gate.mjs`。
27. **登录页别写规则说明**：v2.0.12 删掉了按钮下方的 `.tip`（曾写「不分大小写、连字符可省略+示例、错 3 次锁 5 分钟、set-access.cjs 重设」）——公开页面上暴露口令格式与运维命令既无用又多余；规则只留在文档里，页面只保留「需要访问口令」+ 输入框 + 按钮，错误仍只回「口令不对」/「约 N 分钟后再试」。
28. **口令门是独立可移植模块 `access-gate/`**（v2.0.13）：逻辑只在 `access-gate/access-gate.js`（`createAccessGate()`），`server.js` 顶部 `require` 并在 4 个点接入（`GATE.intercept` / `GATE.isHiddenPath` / `GATE.verify`+`writeUpgrade401` / 启动日志 `GATE.note`）；`set-access.cjs`、`example-http.js`、`test.cjs`、`README.md` 都在这个目录里，移植其它项目整目录拷走即可。改门只改这个目录，然后跑 `node access-gate/test.cjs` 和 `node tools/t42_access_gate.mjs` 两层回归。行为等价注意点：登录页 `action` 现在保留当前查询串（`u.search`）而不是只拼 sharecode；`/health` 在 `server.js` 里先处理（`GATE.intercept` 内部也放行 healthPath）；`/favicon.ico` 仍在门前 204。
29. **关掉线上口令门不能只删 `access.json`**：本机删了、重新部署后线上仍弹登录页——托管部署是增量覆盖，沙箱里旧的 `access.json` 不会被删（`git`/本地目录都没了也没用）。所以 `access-gate.js` 加了显式开关 `enabled`（`false` 时不读配置，note `off (disabled)`），本项目 `server.js` 写死 `enabled: process.env.ACCESS_GATE === "1"`（默认关）；以后启用用环境变量 `ACCESS_GATE=1`（部署 startCmd）或改回默认值。t42 测门逻辑必须带 `ACCESS_GATE:"1"`，另有一项测默认启动直接出 `index.html` 且 `POST /__auth` 405。
30. **声音开关直接改 `master.gain.value` 会「啪」一声**：WebAudio 的 gain 从 0.6 瞬间置 0 = 波形阶跃截断，宽频瞬态听着就是刺耳爆音（v2.0.15 前 `toggleSound()` 就这么干的）。改法：`fadeMaster(vol, fade)` —— `cancelAndHoldAtTime(now)`（不支持则 `cancelScheduledValues + setValueAtTime(g.value, now)`）从当前实际音量起坡，`linearRampToValueAtTime(vol, now+0.15)`；淡出完成后再 `setValueAtTime(0)`；不要用 `AC.suspend()` 代替淡出（挂起同样瞬间截断）。改完跑 `tools/t43_sound_fade.mjs`（开关期间 `master` 中间采样须落在 (0,0.6) 内）。
18. **飞鸟太急促**：`BIRDS` 的 `sp` 原为 `.028~.058 rad/s`（约 1.5~3 分钟绕一圈），扇翅 `anim*6.5`，观感像赶路。v2.0.5 改为 `sp=.012~.024`、扇翅 `anim*4`；以后调鸟群记得看 `drawBirds()` 里这两处。
19. **远处地平线随走动“乱跳”**：`computeSil()` 原先每累计移动 4.2 就把天际线整条重算并直接覆盖 `silRel`，地面渐变锚点 `yTop` 也跟着跳，看起来前景/地平线一段段抽动。v2.0.6 把**目标轮廓** `silTgt` 与**显示轮廓** `silRel` 分开：目标仍按阈值重算，显示值每帧 `1-exp(-df*12)` 向目标逼近（>90px 的大跳如传送直接对齐）；`drawFog()` 同时把地平线雾带加厚到地平线以下 8.5%~13% 并混一点地形绿，把远处交界柔化。改动后跑 `tools/t40_horizon_perf.mjs`（看 `__sil()` 单步变化）。
20. **性能热点与自适应分辨率**：每帧 `drawObjectsGL` 会对每个物件调 `terrainOcc`（3~9 次 `groundH`），曾是最大 CPU 开销；v2.0.6 起静态物件统一走 `occCached(o)`（镜头平移 >8 或眼高变 >12 才重算），`terrainOcc` 采样数也收紧（细 7 次 /130→/170、粗 5 次 /240→/300）。另加 `renderScale` 自适应：`adaptQuality()` 用 EMA 帧时间，>23ms 降一档（-0.12 至 0.6）、恢复后 +0.1 回 1，降档后调 `resize()` 重建两块画布；`?rs=1` 可锁定 1（截图测试必须带，否则无头低帧率会降档出糊图），`__walk().rs` 可读当前档位。

## 5. 测试与验证

工具在 `tools/`（随仓库提供，纯 Node 脚本、无 npm 依赖）：

```bash
# 语法：抽出 <script> → node --check
node tools/extract.cjs && node --check tools/extracted.js
node --check server.js

# 无头浏览器（CDP；Node ≥ 18 内置 fetch/WebSocket；自动找本机 Chrome/Edge，可用 CHROME_PATH 指定）
node tools/t30.mjs        # 全流程回归：出发按钮/自动走/各时刻截图/相片/俯视点选/切视角续走/长椅/表情/面板
node tools/t14.mjs        # 双浏览器真实 WebSocket 联机（加入/行走/表情/离开/断线宽限）
node tools/t16.mjs        # 协议级测试（快照/限频/leave/sid 恢复/宽限，纯 Node WS 客户端）
node tools/t17.mjs        # 键鼠交互：按住 W、拖动视角+惯性、俯仰、暂停/快进、相片、拾取、俯视点选+滚轮
node tools/t18.mjs        # 触屏：摇杆、滑动视角（390×844 dpr2 touch）
node tools/t20.mjs        # 房间 60 人上限 / 房间隔离 / 脏参数清洗
node tools/t22.mjs        # 溪边水面 / 波光截图
node tools/t35_sitfix.mjs # 联机坐姿截图（假玩家坐长椅）
node tools/t36_auto_dir.mjs  # 自动走方向：面向 +z 前进 / 面向 -z 回程 / 转镜头掉头 / 横向不掉头
node tools/t37_lamp_color.mjs # 夜景路灯暖黄光晕截图
node tools/t38_sun_arc.mjs    # 太阳轨迹：日出/正午/日落方位、朝东看日出/朝西看日落截图
node tools/t39_audio_music.mjs # 背景音乐电平：读 __audio().musicRms、静音开关
node tools/t40_horizon_perf.mjs # 地平线平滑（__sil 单步变化）+ 低帧率下 renderScale 自动降档
node tools/t41_top_fix.mjs     # 俯视：自动走中点地图应停并走向落点；河边俯视截图查水系/树冠层级
node access-gate/test.cjs       # 口令门模块自测（独立目录，19 项：示例服务/会话/锁定/WS 握手）
node tools/t42_access_gate.mjs  # 访问口令门：未登录仅登录页/WS 401、错口令 401、连续 3 次错锁 5 分钟（429）、正确口令 303+Cookie、带 Cookie 进游戏、篡改回登录页
node tools/t43_sound_fade.mjs    # 声音开关：master 0.6↔0 在约 0.15s 内渐变（中间值检查），连点不卡
```

- `tools/harness.mjs`：起 `server.js`（端口自选）+ 启动无头 Chrome/Edge（`--use-angle=swiftshader --enable-unsafe-swiftshader`）→ CDP 封装（`navigate / evalJS / shot / send`）；截图写到仓库根的 `.shots/`（已 gitignore），浏览器临时 profile 放系统临时目录。`crop.mjs`（裁剪放大某张图，`node tools/crop.mjs <png> x y w h scale outName`）、`png.cjs`（读 PNG 采样颜色）是截图辅助小工具。SwiftShader 下帧率低但功能完整。
- 每次改动至少：语法检查 → `node tools/t30.mjs` 看 `LOGS` 为空且各项断言正常 → 关键截图（`.shots/`）目检；涉及自动走/灯光/坐姿时再跑对应专项脚本。

## 6. 已知限制 / 可继续做的方向

- 水面没有反射倒影（只有随天色变化的基色 + 波光点）；湖泊段落极少被走到（在路右侧 520+）。
- 树木没有风摆动画（只有草簇/芦苇/树冠的轻微 sin 摆动，来自每帧重绘 sprite 烘焙时 anim=0，所以 GL 里树是静态的；草簇也是静态精灵）。若要做风摆，可在顶点属性里加 sway 或在烘焙时出 2 帧。
- 俯视每帧对可见区块做约十几次 `fill(Path2D)`：SwiftShader 下可接受，真机更轻；若需要可参考旧作改成瓦片位图缓存。
- 中文字体名字牌用系统字体（emoji 依赖系统 emoji 字体，沙箱无 emoji 会显示 tofu）。
- 天体视运动是简化模型：太阳按东升西落扫半圈；月亮方位固定 `MOON_AZ`、星空不随夜转动。
- 联机依赖 `server.js` 的 Node 进程（内存态房间，重启即清空；单房间 60 人上限）；纯静态托管（GitHub Pages 等）只能单机散步。作者线上实例地址见 §0（WorkBuddy 托管，非 GitHub Pages）。

## 7. 版本记录

版本变更明细以 [CHANGELOG.md](CHANGELOG.md) 为准（v2.0.0 初版 → v2.0.1 坐姿 → v2.0.2 自动走方向 → v2.0.3 路灯光晕 → v2.0.4 太阳东升西落 → v2.0.5 音乐音量/飞鸟节奏 → v2.0.6 地平线平滑/性能 → v2.0.7 舒缓音乐 → v2.0.8 俯视图修复 → v2.0.9 访问口令门 → v2.0.10 口令归一化 → v2.0.11 失败 3 次锁 5 分钟 → v2.0.12 登录页精简 → v2.0.13 口令门独立目录 → v2.0.14 本项目默认关口令门 → v2.0.15 声音开关平滑淡入淡出）。新增改动请：改代码 → 升版本号（§2）→ 在 CHANGELOG.md 顶部加一节 → 重跑 §5。
