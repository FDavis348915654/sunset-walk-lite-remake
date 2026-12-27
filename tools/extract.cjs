// 抽出 index.html 里的主 <script> 到 tools/extracted.js（已 gitignore），再用 `node --check` 做语法检查
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const m=html.match(/<script>([\s\S]*?)<\/script>/);
if(!m){console.error('no script');process.exit(1);}
fs.writeFileSync(path.join(__dirname,'extracted.js'),m[1]);
console.log('extracted chars:',m[1].length,'html lines:',html.split('\n').length);
