const fs = require("fs");
function count(html, varName) {
  const re = new RegExp("window\\." + varName + "=JSON\\.parse\\(\"((?:[^\"\\\\]|\\\\.)*)\"\\);");
  const m = html.match(re);
  if (!m) return varName + " => 缺失";
  const s = m[1]
    .replace(/\\u003c/g, "<")
    .replace(/\\u003e/g, ">")
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
  const j = JSON.parse(s);
  const tw = j.features.find(f => f.properties.adcode === 710000);
  return varName + " => features=" + j.features.length + " 台湾=" + (tw ? tw.properties.name + "(" + tw.properties.adcode + ")" : "无");
}
const iw = fs.readFileSync("share/interactive-world-map.html", "utf8");
const cf = fs.readFileSync("share/china-financial-map.html", "utf8");
console.log(count(iw, "__WORLD_GEO__"));
console.log(count(cf, "__CN_TOP_GEO__"));
