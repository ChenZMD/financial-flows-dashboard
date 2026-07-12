const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const SHARE = path.join(ROOT, "share");
const ASSET = path.join(ROOT, ".assets");

const ECHARTS_URL = "https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js";
const WORLD_URL = "https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/json/world.json";
const CN_URL = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json";

function toJsString(s) {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "")
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");
}

async function getText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " -> " + r.status);
  return await r.text();
}

async function main() {
  fs.mkdirSync(ASSET, { recursive: true });
  fs.mkdirSync(SHARE, { recursive: true });

  console.log("下载 ECharts / world / china 底图 ...");
  const [echarts, worldJson, cnJson] = await Promise.all([
    getText(ECHARTS_URL),
    getText(WORLD_URL),
    getText(CN_URL),
  ]);
  console.log("  echarts len=", echarts.length, " world=", worldJson.length, " cn=", cnJson.length);

  const echartsInline = "<script>" + echarts + "</script>";
  const worldGeoScript = "<script>window.__WORLD_GEO__=JSON.parse(\"" + toJsString(worldJson) + "\");</script>";
  const cnGeoScript = "<script>window.__CN_TOP_GEO__=JSON.parse(\"" + toJsString(cnJson) + "\");</script>";

  const CDN_TAG = '<script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>';

  // ---- 处理 interactive-world-map.html ----
  let iw = fs.readFileSync(path.join(ROOT, "interactive-world-map.html"), "utf8");
  if (!iw.includes(CDN_TAG)) throw new Error("interactive: 未找到 ECharts CDN 标签");
  iw = iw.replace(CDN_TAG, echartsInline + "\n" + worldGeoScript);
  // 仅把 fetch(...).then(r=>r.json()) 换成 Promise.resolve(内联JSON)，保留原 .then().catch() 结构与花括号
  const iwOld1 = "  const url='https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/json/world.json';\n  fetch(url).then(r=>{ if(!r.ok) throw new Error('map'); return r.json(); })\n    .then(json=>{";
  const iwNew1 = "  Promise.resolve(window.__WORLD_GEO__)\n    .then(json=>{";
  if (!iw.includes(iwOld1)) throw new Error("interactive: 未匹配 loadMap 旧片段");
  iw = iw.replace(iwOld1, iwNew1);
  fs.writeFileSync(path.join(SHARE, "interactive-world-map.html"), iw);
  console.log("interactive-world-map.html -> 离线版已生成");

  // ---- 处理 china-financial-map.html ----
  let cf = fs.readFileSync(path.join(ROOT, "china-financial-map.html"), "utf8");
  if (!cf.includes(CDN_TAG)) throw new Error("china: 未找到 ECharts CDN 标签");
  cf = cf.replace(CDN_TAG, echartsInline + "\n" + cnGeoScript);
  // 仅把 fetch(GEO+"100000_full.json").then(r=>r.json()) 换成 Promise.resolve(内联JSON)，保留原 .then().catch() 结构
  const cfOld1 = "  fetch(GEO+\"100000_full.json\")\n    .then(r=>r.json())\n    .then(geo=>{";
  const cfNew1 = "  Promise.resolve(window.__CN_TOP_GEO__)\n    .then(geo=>{";
  if (!cf.includes(cfOld1)) throw new Error("china: 未匹配 fetch 旧片段");
  cf = cf.replace(cfOld1, cfNew1);
  fs.writeFileSync(path.join(SHARE, "china-financial-map.html"), cf);
  console.log("china-financial-map.html -> 离线版已生成");

  // ---- 复制主看板 + 门户页 ----
  fs.copyFileSync(path.join(ROOT, "global-financial-flows.html"), path.join(SHARE, "global-financial-flows.html"));
  fs.copyFileSync(path.join(ROOT, "index.html"), path.join(SHARE, "index.html"));
  console.log("已复制主看板 + 门户页到 share/");

  // ---- 写一份说明 ----
  const readme = [
    "# 全球金融资金流动 · 离线分享包",
    "",
    "本 zip 内所有页面均为**零网络依赖**，解压后直接双击 `index.html` 即可浏览，",
    "无需联网、无需服务器。适合发给同事或丢云盘分享。",
    "",
    "## 文件清单",
    "- `index.html` —— 门户落地页（点击进入各看板）",
    "- `global-financial-flows.html` —— 主看板：宏观总览 + 世界资金流地图 + 汇率 + 桑基图 + 洞察 + 中国区域地图（全部内联）",
    "- `interactive-world-map.html` —— 独立交互世界地图（悬停/点击/搜索/排名）",
    "- `china-financial-map.html` —— 独立中国行政地图（省→市下钻；省/市边界为联网补充，主图已离线）",
    "",
    "## 说明",
    "- 主看板与中国/世界底图已全内联，完全离线可用。",
    "- `china-financial-map.html` 的省/市级下钻边界为运行时联网获取（失败有兜底提示），其余均离线。",
    "- 台湾、香港、澳门均按中国领土标注。",
  ].join("\n");
  fs.writeFileSync(path.join(SHARE, "README.md"), readme);
  console.log("README.md 已生成");
  console.log("DONE");
}

main().catch(e => { console.error("BUILD ERROR:", e.message); process.exit(1); });
