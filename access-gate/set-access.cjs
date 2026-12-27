#!/usr/bin/env node
/* 生成 / 修改访问口令：写入 access.json（salt + scrypt 哈希 + HMAC secret）。
   用法（在项目根目录执行）：
     node access-gate/set-access.cjs                 → 随机生成强口令并打印
     node access-gate/set-access.cjs 我的口令         → 用指定口令（自动忽略空格/连字符等符号、不区分大小写）
     node access-gate/set-access.cjs 口令 --out 路径  → 指定 access.json 输出位置（默认当前目录/access.json）
   注意：access.json 要写进 .gitignore，不要提交到公开仓库；改完需重新部署线上才生效。
   保留原 secret → 已登录设备的 Cookie 不会失效（只改口令不踢人）。 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { normPw } = require("./access-gate.js");

const argv = process.argv.slice(2);
let out = path.join(process.cwd(), "access.json");
const words = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--out" || argv[i] === "-o") { out = path.resolve(argv[++i] || ""); continue; }
  words.push(argv[i]);
}
let pw = words.join(" ");
let generated = false;
if (!pw) {
  const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // 去掉 0/O/1/I/L 等易混字符
  const b = crypto.randomBytes(16);
  let s = "";
  for (let i = 0; i < 16; i++) { if (i && i % 4 === 0) s += "-"; s += A[b[i] % A.length]; }
  pw = s; generated = true;
}
const np = normPw(pw);
if (np.length < 6) { console.error("口令太短：去掉符号后至少 6 个字母数字（不分大小写）"); process.exit(1); }

let old = {};
try { old = JSON.parse(fs.readFileSync(out, "utf8")); } catch (e) { old = {}; }
const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(np, salt, 32);
const secret = old && old.secret ? Buffer.from(old.secret, "hex") : crypto.randomBytes(32);
const cfg = { v: 1, salt: salt.toString("hex"), hash: hash.toString("hex"), secret: secret.toString("hex") };
fs.writeFileSync(out, JSON.stringify(cfg, null, 2) + "\n");
console.log("access.json 已写入：" + out + "（请确认它在 .gitignore 里，不要提交到公开仓库）");
console.log(generated ? "随机生成的口令（仓库里只有 scrypt 哈希；请记好）：" : "已设置自定义口令：");
console.log("  " + np);
console.log("登录时不区分大小写，空格/连字符等符号可省略；改完需重新部署线上才生效，已登录设备的 Cookie 不会被重置。");
