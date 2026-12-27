# 版本变更记录（CHANGELOG）

> 详细开发记录、架构、源码速查与踩坑见 [AGENTS.md](AGENTS.md)。
> 每次改代码后同步三处版本号：`index.html` 的 `const VER`、`#ver`、`#veilVer`，以及 `package.json` 的 `version`。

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
