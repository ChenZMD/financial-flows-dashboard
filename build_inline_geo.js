/* 将 world.json 与 中国省界 100000_full.json 内联进 global-financial-flows.html，
 * 使两块顶层地图零网络依赖即可渲染，从根上杜绝"地图缺失"。
 * 仅注入数据 + 改写两处加载逻辑，不改动任何其它交互代码。 */
const fs = require('fs');
const HTML = 'global-financial-flows.html';
let html = fs.readFileSync(HTML, 'utf8');

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return await r.text();
}

// 把任意 JSON 文本安全转义为 JS 双引号字符串字面量内容
function toJsString(str) {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n').replace(/\r/g, '')
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

(async () => {
  const WORLD_URL = 'https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/json/world.json';
  const CN_URL = 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json';
  console.log('fetch world...'); const world = await get(WORLD_URL);
  console.log('fetch cn...'); const cn = await get(CN_URL);
  console.log('world bytes=', world.length, ' cn bytes=', cn.length);

  const inject =
    '<script>/* 内联底图：离线 / file:// / 防火墙环境下地图仍可用，杜绝"地图缺失" */\n' +
    'window.__WORLD_GEO__ = JSON.parse("' + toJsString(world) + '");\n' +
    'window.__CN_GEO__ = JSON.parse("' + toJsString(cn) + '");\n' +
    '</script>\n';

  const marker = '<script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>';
  if (!html.includes(marker)) throw new Error('echarts cdn marker not found');
  if (html.includes('__WORLD_GEO__')) {
    console.log('已注入过内联底图，跳过注入。');
  } else {
    html = html.replace(marker, marker + '\n' + inject);
  }

  // —— 改写世界地图加载：优先内联，缺失时回退网络 ——
  const oldWorld =
    '    const geo=await fetch("https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/json/world.json").then(r=>r.json());\n' +
    '    echarts.registerMap("world",geo);';
  const newWorld =
    '    let geo=window.__WORLD_GEO__;\n' +
    '    if(!geo){ try{ geo=await fetch("https://cdn.jsdelivr.net/npm/echarts@4.9.0/map/json/world.json").then(r=>r.json()); }catch(e){} }\n' +
    '    if(!geo) throw new Error("world geo missing");\n' +
    '    echarts.registerMap("world",geo);';
  if (html.includes(oldWorld)) html = html.replace(oldWorld, newWorld);
  else console.log('WARN: 世界地图加载代码未匹配，请人工核查');

  // —— 改写中国地图加载：优先内联，缺失时回退网络 ——
  const oldCn =
    '  fetch(cnGEO+"100000_full.json").then(r=>r.json()).then(geo=>{\n' +
    '    echarts.registerMap("cnchina", geo);';
  const newCn =
    '  Promise.resolve(window.__CN_GEO__).then(geo=>{\n' +
    '    if(!geo){ return fetch(cnGEO+"100000_full.json").then(r=>r.json()); }\n' +
    '    return geo;\n' +
    '  }).then(geo=>{\n' +
    '    echarts.registerMap("cnchina", geo);';
  if (html.includes(oldCn)) html = html.replace(oldCn, newCn);
  else console.log('WARN: 中国地图加载代码未匹配，请人工核查');

  fs.writeFileSync(HTML, html, 'utf8');
  console.log('DONE. new html size =', html.length);
})().catch(e => { console.error('BUILD ERROR', e); process.exit(1); });
