/* 将 echarts.min.js 内联进 HTML，消除对 CDN 的依赖，
 * 使整个页面（含地图）零网络即可运行。 */
const fs = require('fs');
const HTML = 'global-financial-flows.html';
let html = fs.readFileSync(HTML, 'utf8');

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return await r.text();
}

(async () => {
  const ECHARTS_URL = 'https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js';
  console.log('fetch echarts...');
  let echarts = await get(ECHARTS_URL);
  // 安全转义：任何 </script 字样都会提前结束脚本，统一转义
  echarts = echarts.replace(/<\/script/gi, '<\\/script');
  console.log('echarts bytes=', echarts.length);

  const cdnTag = '<script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>';
  if (!html.includes(cdnTag)) throw new Error('echarts cdn tag not found');
  if (html.includes('/* echarts 内联')) {
    console.log('echarts 已内联，跳过。');
  } else {
    const inline = '<script>/* echarts 5.4.3 内联 · 离线可用，消除 CDN 依赖 */\n' + echarts + '\n</script>';
    html = html.replace(cdnTag, inline);
  }

  fs.writeFileSync(HTML, html, 'utf8');
  console.log('DONE. new html size =', html.length);
})().catch(e => { console.error('BUILD ERROR', e); process.exit(1); });
