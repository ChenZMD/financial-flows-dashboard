const fs = require('fs');
const html = fs.readFileSync('global-financial-flows.html', 'utf8');

function grab(varName) {
  const startTok = 'window.' + varName + ' = JSON.parse("';
  const i = html.indexOf(startTok);
  if (i < 0) throw new Error('未找到 ' + varName);
  const start = i + startTok.length;
  const end = html.indexOf('");', start);
  if (end < 0) throw new Error('未找到结束引号 ' + varName);
  const lit = html.slice(start, end);
  const s = lit
    .replace(/\\u003c/g, '<').replace(/\\u003e/g, '>')
    .replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  return JSON.parse(s);
}

const w = grab('__WORLD_GEO__');
const c = grab('__CN_GEO__');
console.log('世界图 features:', w.features.length, ' type:', w.type);
console.log('中国图 features:', c.features.length, ' type:', c.type);
console.log('中国图示例:', c.features.slice(0, 3).map(f => f.properties.name + '(' + f.properties.adcode + ')').join(', '));
const tw = c.features.find(f => f.properties.adcode === 710000 || f.properties.name.indexOf('台湾') >= 0);
console.log('台湾条目:', tw ? (tw.properties.name + ' adcode=' + tw.properties.adcode) : '未找到');
console.log('OK: 内联 GeoJSON 转义往返完整');
