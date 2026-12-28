# 版本变更记录（CHANGELOG）

> 详细开发记录、架构、源码速查与踩坑见 [AGENTS.md](AGENTS.md)。
> 每次改代码后同步三处版本号：`index.html` 的 `const VER`、`#ver`、`#veilVer`，以及 `package.json` 的 `version`。

## v2.0.15（2026-12-28）

- **关声音时「啪」一声刺耳爆音**：`toggleSound()` 原先直接把 `master.gain.value` 从 `.6` 设成 `0`（瞬间截断波形 → 阶跃产生宽频爆音）。新增 `fadeMaster(vol, fade)`：用 `cancelAndHoldAtTime(now)` 从当前实际音量起坡 → `linearRampToValueAtTime(target, now + 0.15)`，淡出/淡入 0.15s；淡出结束后再清一次到 0。连点/中途反向切换都从当前中间值平滑续坡，不会跳变或卡住；`AC.resume()` 仍在解除静音时调用。
- 新增回归脚本 `tools/t43_sound_fade.mjs`（采样开关过程中 `master` 中间值应有渐变、终值 0 / 0.6、快速连点回 0.6）。

## v2.0.14（2026-12-27）

- **本项目线上关闭访问口令门**（Davis：目前部署不需要密码，直接进游戏）：`access-gate.js` 新增配置项 `enabled`（默认 `true`；设 `false` 时完全不读配置文件、直接放行，启动 note 为 `off (disabled)`）；`server.js` 传 `enabled: process.env.ACCESS_GATE === "1"` → **默认关闭**，以后要启用用 `ACCESS_GATE=1 node server.js`（并放回 `access.json`）即可，不必改代码。
- 根目录 `access.json` 已移除（备份在本地 `.workbuddy/access-backup.json`，不入库、不上传）。只删本地文件关不掉线上：托管沙箱保留旧文件，故改用显式开关（`enabled:false` 不读配置）。
- `tools/t42_access_gate.mjs`：门逻辑用例显式带 `ACCESS_GATE:"1"`；第 ⑤ 项改为默认启动（不设）→ 直接返回 `index.html`、`POST /__auth` 405。`access-gate/test.cjs` 增加 `enabled:false` 断言（20 项）。

## v2.0.13（2026-12-27）

- **访问口令门抽成独立可移植目录 `access-gate/`**（供移植到其它项目）：`access-gate.js`（`createAccessGate()` 零依赖模块）、`set-access.cjs`（口令生成，从 `tools/` 移入）、`example-http.js`（原生 http 最小示例）、`test.cjs`（19 项自测）、`README.md`（机制/时序/取舍/限制/接入方式/移植清单）。
- `server.js` 改为 `require("./access-gate/access-gate.js")`，只保留：`/health`、`/favicon.ico`、`if (GATE.intercept(req,res,u)) return;`、静态前 `GATE.isHiddenPath(p)`、WS 升级前 `GATE.verify(req)`/`GATE.writeUpgrade401(socket)`、启动日志 `GATE.note`；口令门逻辑单一实现，不再有复制品。
- 删除 `docs/access-gate.md`（内容并入 `access-gate/README.md`）与 `tools/set-access.cjs`（改 `node access-gate/set-access.cjs`）。

## v2.0.12（2026-12-27）

- **登录页去掉按钮下方那行说明**：原先写了「口令不分大小写、空格/连字符可省略（还举了例子）、连续输错 3 次锁 5 分钟、可用 set-access.cjs 重设」——等于把规则和运维入口都摊在公开页面上，访客也用不上。现在只保留标题、一句「需要访问口令」和输入框+按钮；错误提示仍只给必要反馈（口令不对 / 请约 N 分钟后再试）。规则写在 README/AGENTS，不对外展示。

## v2.0.11（2026-12-27）

- **登录失败锁定改为「连续输错 3 次 → 等 5 分钟」**（原来 8 次）：`AUTH_MAX_FAIL=3`、`AUTH_LOCK_MS=300000`；第 3 次输错即进入锁定，期间即使口令正确也返回 `429` + `Retry-After`（登录页显示「请约 N 分钟后再试」）；成功登录或 10 分钟窗口过期后计数清零。
- **锁定按真实客户端计数**：新增 `clientIp()`，取 `X-Forwarded-For` **最左侧**（原始客户端）。实测 WorkBuddy 线上链为 `客户端, 真实客户端, 边缘IP, 内网IP`，后面的边缘/内网跳每请求都在变（43.x/101.x/10.137.x），用末位每次换桶锁定永远不生效；没有该头时退回 socket 地址。代价：客户端有意伪造 XFF 前缀可绕过限速（口令本身够强，此锁只防误输）。
- 登录页提示补充「连续输错 3 次会锁定 5 分钟」。
- 新增 `docs/access-gate.md`：口诀门完整机制、时序、设计取舍、踩坑与**移植到其它项目线上部署的清单**（游戏代码不用改）。
- `tools/t42_access_gate.mjs` 新增断言：同一客户端 3 次错 → 第 4 次正确口令也 429+Retry-After；另一 IP 同口令 303 不受影响。

## v2.0.10（2026-12-27）

- **访问口令省略连字符/符号后进不去**：`normPw` 之前只去空白，而生成的口令形如 `XXXX-XXXX-XXXX-XXXX`（哈希里含连字符），输 `trptwk6ptwjtqcvb` 会不匹配。现在 `server.js` 的 `normPw` 与 `tools/set-access.cjs` 的 `norm` 统一为 **NFKC + 只保留字母数字 + 转大写**（空格、回车、连字符、全角符号全部忽略）；并沿用原口令重建 `access.json` 哈希（保留 `secret`，已登录设备的 Cookie 不失效）。
- 登录页提示与文档同步为「不分大小写，空格、连字符等符号可省略」；`tools/t42_access_gate.mjs` 改为提交 `"\n  testpass123  \r\n"` 验证省略连字符 + 大小写 + 前后空白。

## v2.0.9（2026-12-27）

- **线上访问口令门（输一次，这台设备长期免输入）**：在 `server.js` 实现（零依赖，只用内置 crypto）。
  - 口令配置在仓库根 `access.json`（scrypt 哈希 + HMAC 签名密钥；已 `.gitignore`，不进公开仓库，随部署上传）；用 `tools/set-access.cjs` 生成/重设（随机 16 位分组口令，不区分大小写、忽略空格；保留原 secret，已登录设备不掉线）。
  - 未登录：任何 GET 只返回登录页（HTTP 200，不影响平台健康探测）、其它方法 401；登录页表单自动带 `?sharecode=`；`POST /__auth` 校验（scrypt 恒时比较，8 次错锁 5 分钟）。
  - 登录成功：下发 `sw_access=<过期时间>.<HMAC-SHA256签名>`，HttpOnly + SameSite=Lax + Max-Age=31536000（365 天）；剩余不足 300 天时访问自动续期 → 活跃设备长期免输入，换设备/清 Cookie 才需重输。
  - `/ws` 升级同样校验 Cookie（未登录 401）；`access.json` 与点开头路径恒 404。
  - 本地/自测：`ACCESS_OPEN=1` 跳过口令门（`tools/harness.mjs` 默认设置）；`ACCESS_PASSWORD` 仅测试用。
- 新增回归脚本 `tools/t42_access_gate.mjs`。

## v2.0.8（2026-12-27）

- **俯视图河流盖住树木**：`drawTop()` 地面层原先按区块循环、每个区块内依次画水/路/树…，相邻区块里后画的河段会盖住前一区块伸过来的树冠。改为**按样式遍历全部可见区块**：先所有 `creek/river/road`，再统一 `shadow → trunk → cD → cM → cH → pD → pM → bush → rock → flower`。
- **俯视图自动走时点地图不打断**：`topTap()` 补齐原版逻辑——点地面先 `if(sitting)standUp(); stopAuto(); tapTarget={…}`，自动走立刻停下并朝落点直线走；其余（键盘/摇杆/点选）不变。
- 新增回归脚本 `tools/t41_top_fix.mjs`（俯视里按 F 自动走 → 点地图 → `auto=false` 且走向落点；河边大湖段俯视截图）。

## v2.0.7（2026-12-27）

- **音乐改舒缓**：`musicUpdate` 节拍 .54s（夜里 .61s）→ **.84s（夜里 .98s）**，一小节 8 拍约 4.3s → **约 6.7s 才换和弦**；pad 由 triangle 主音改成**正弦长音**（.062 + 三角叠层 .032），起音由 ≤.55s 放慢到 **1.8~2.0s**（`softTone` 新增可选起音参数 `att`）；低音 .15/.105 → .11/.07 且起音更慢；琶音从「几乎每 2 拍一个 triangle(.1)」改成**每 4 拍最多一颗、72% 概率**的 sine 轻点缀（.05）。`musicRms` 实测 avg≈0.046、max≈0.09（原先更密且 max≈0.14）。

## v2.0.6（2026-12-27）

- **远处地平线随人物移动"乱跳"**：
  - `computeSil()` 天际线拆成**目标轮廓** `silTgt`（镜头累计移动 3.2 才重算）与**显示轮廓** `silRel`（每帧按约 0.08s 时间常数指数逼近目标，传送等 >90px 的大跳直接对齐）。地形裁剪、地面渐变、太阳遮挡都不再一段段台阶式跳；射线采样改为 t 从 6 起步、步进 1.32。
  - `drawFog()` 地平线雾气带纵向加宽（`-3.5% ~ +8.5%` 屏高，清晨再 +4.5%）、中段混一点地形绿，把远处地面/树冠与天际线交界的细碎变化柔化掉；新增 `__sil()` 自测钩子。
- **卡顿优化**：
  - 静态物件视线遮挡 `occCached()`：镜头平移 8 单位或眼高变化 12 才重算 `terrainOcc`（原先每帧每物件 3~9 次 `groundH`，是最大 CPU 热点；2D 回退与 GL 共用）。
  - `terrainOcc()` 采样数收紧（细 9→7 且 /130→/170，粗 6→5 且 /240→/300）。
  - **自适应渲染分辨率** `renderScale`（1 → 0.6，每档 -0.12）：`loop()` 里按 EMA 帧时间判断，持续 >23ms 自动降内部分辨率、恢复流畅后再升回 1；`__walk()` 增加 `rs`；`?rs=1` 可锁定分辨率（截图/调试用）。SwiftShader 无头实测 ~5s 内 1→0.6，帧率约 4~6 → 11~12。
- 新增回归脚本 `tools/t40_horizon_perf.mjs`；截图类脚本统一加 `rs=1` 保持高清出图。

## v2.0.5（2026-12-27）

- **背景音乐几乎听不见**：`musicUpdate` 各声部音量过小（pad .026 / 低音 .048 / 琶音 .032，经 `musicBus(.9)→master(.6)` 后约 -38dBFS，被风声、溪水与脚步/拾取音效盖住）。整体约 ×3.1：pad .085（叠层 .042）、低音 .15 / .105、琶音 .1（高八度点缀 .034）。`audioInit` 增 `musicAn` 分析器，`__audio()` 输出 `musicRms` 便于回归（实测 avg≈0.04 / max≈0.14，旧版约 0.012）。新增 `tools/t39_audio_music.mjs`。
- **飞鸟太急促**：`BIRDS` 方位角速度 `.028~.058` → `.012~.024 rad/s`（约慢 2.5 倍，绕一圈约 4.5~9 分钟），扇翅频率 `6.5→4`。

## v2.0.4（2026-12-27）

- **太阳东升西落**：新增 `sunAz(t)` / `angDiff()`。方位角随时刻扫过半圆——日出在东方（`SUN_AZ-π`，面向日落方向走时在身后），正午在左侧（南），日落在西方（`SUN_AZ`，保持原日落位置）；夜间沿下半弧从西转回东，t 在 .70 / .08 / 0→1 处连续。`__walk()` 增加 `sunAz` 字段。
- 树影 / 松树影 / 长椅影子 / 人物影子的 `sunSide` 和水面金色波光的 `dSun` 全部改用 `sunAz(clock)`（早晚影子方向相反）。
- 太阳 / 云 / 月亮 / 星星的方位差改用 `angDiff()` 归一化（修复 `cam.yaw` 累加转满一圈后这些天体可能消失的问题）。
- 新增回归脚本 `tools/t38_sun_arc.mjs`。

## 仓库整理（2026-12-27）

- 整理工程目录准备开源：加入 `.gitignore`、`tools/` 自测脚本、`README` 工程结构与开发自测章节、`CHANGELOG.md`；补充前作 [sunset-walk-lite](https://github.com/FDavis348915654/sunset-walk-lite) 仓库链接。
- 添加 **MIT License**（`LICENSE`，Copyright (c) 2026 Davis），与 `package.json` 的 `"license": "MIT"` 对齐。

## v2.0.3（2026-12-27）

- **路灯夜景光晕改回暖黄**：GL 加色光晕 `glowAt` 顶点色由误写的 `(.95,.58,.9)`（品红/紫）改为 `(1,.8,.42)` 暖黄；2D 回退 `drawLamp` 本就是暖黄。

## v2.0.2（2026-12-27）

- **自动走方向跟随朝向**：新增 `autoSign`、`autoWalkDot()`、`autoWalkDir()`。启动时按视线在道路切线上的投影判定方向（面向日落 +1 / 回程 −1）；行进中保持「转头看风景不立刻掉头」，视角回正阶段若视线明显停在道路另一头（夹角 >~110°）则顺势掉头。
- 新增回归脚本 `tools/t36_auto_dir.mjs`。

## v2.0.1（2026-12-27）

- **修复联机小人坐姿**：`drawPeerSit()` 腿部 Y 坐标把相对量 `SEAT=14*k` 当成画布绝对坐标，导致坐下时小腿与靴子画到头顶上方；全部改为以脚底 `y` 为基准（`y-SEAT±…` / `y-5.2*k`）。

## v2.0.0（2026-12-27）

- 参考旧作 `sunset-walk-lite`（v1.6.3）从零重写的同主题升级版：单文件前端 `index.html` + 零依赖 `server.js`。
- 画面：10 段天空色表、太阳圆盘按地形天际线逐段遮挡、贴地平线霞光带、三层远山、弯月/星空/飞鸟、萤火虫、水面金色波光、阔叶树 3 色 + 松树 2 色、红蘑菇等。
- 玩法：12 种小发现、相纸边框相片（带时刻/里程/日期）、俯视 2.5D 重写（Path2D 区块缓存 + 滚轮缩放 + 点地面走过去）、长椅 66 面低模、路灯加密、新小路曲线。
- 联机：自定义昵称、`peers` 快照、`join` 延迟到首条位置、心跳/指数退避重连/`sid` 会话恢复、12 种表情气泡、单房间 60 人上限。
- 自测：`tools/` 无头 Chrome CDP 脚本（全流程、双浏览器联机、协议、键鼠、触屏、房间上限、水面、坐姿、自动走、灯光）。
- 上线：WorkBuddy 托管 Node HTTP 服务 https://sunset-walk-remake.app.workbuddy.host/?sharecode=WHZOP6YKOI
