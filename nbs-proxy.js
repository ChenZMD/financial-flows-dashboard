#!/usr/bin/env node
/**
 * nbs-proxy.js —— 国家统计局数据本地中转代理
 *
 * 为什么需要它：
 *   国家统计局 data.stats.gov.cn 的 easyquery 接口是公开的，但：
 *   1) 浏览器前端直接 fetch 会被 CORS 拦截（对方不返回 Access-Control-Allow-Origin）；
 *   2) 有反爬 WAF，部分出口 IP 直接 403。
 *   本脚本在「你的本机」跑一个轻量 HTTP 服务，由它去请求 NBS，
 *   前端 HTML 改为请求 http://localhost:8787/nbs?...，彻底绕开 CORS/反爬。
 *
 * 用法：
 *   node nbs-proxy.js            # 默认监听 8787
 *   PORT=9000 node nbs-proxy.js  # 自定义端口
 *
 * 前端调用示例：
 *   fetch('http://localhost:8787/nbs?zb=A010101,A020101&db=hgjd&range=LAST6')
 *   => { series: [ {code, name, unit, data:[{time, timeCode, value}]}, ... ] }
 *
 * 指标码 zb 速查（详见 DATA_SOURCE_GUIDE.md）：
 *   A010101 国内生产总值_当季值  A010102 GDP累计值
 *   A020101 CPI  A030101 PPI
 * 时间码：2024A=2024Q1 ...；范围快捷 LAST6 / LAST12
 */

const http = require('http');
const PORT = process.env.PORT || 8787;
const NBS_BASE = 'https://data.stats.gov.cn';

// 首次请求拿 cookie（部分场景 WAF 需要 __jsluid_s 等），之后复用
let cookieJar = '';

async function nbsFetch(path, retry = true) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': NBS_BASE + '/',
    'Accept': 'application/json, text/plain, */*',
  };
  if (cookieJar) headers['Cookie'] = cookieJar;
  const res = await fetch(NBS_BASE + path, { headers });
  const sc = res.headers.get('set-cookie');
  if (sc) cookieJar = sc.split(';')[0];
  if (res.status === 403 && retry) {
    // 可能是首次无 cookie，补一次首页再重试
    await fetch(NBS_BASE + '/', { headers });
    return nbsFetch(path, false);
  }
  if (!res.ok) throw new Error('NBS HTTP ' + res.status);
  return res.json();
}

function buildQuery({ db = 'hgjd', zb, sj, range }) {
  const zbs = String(zb).split(',').filter(Boolean);
  // wds 放指标维度，dfwds 放时间维度（含 LASTx 范围快捷值）
  const wds = zbs.length ? zbs.map(code => ({ wdcode: 'zb', valuecode: code })) : [];
  let dfwds;
  if (range) {
    dfwds = [{ wdcode: 'sj', valuecode: range }];
  } else if (sj) {
    dfwds = [{ wdcode: 'sj', valuecode: sj }];
  } else {
    dfwds = [{ wdcode: 'sj', valuecode: 'LAST6' }];
  }
  const params = new URLSearchParams();
  params.set('m', 'QueryData');
  params.set('dbcode', db);
  params.set('rowcode', 'zb');
  params.set('colcode', 'sj');
  params.set('wds', JSON.stringify(wds));
  params.set('dfwds', JSON.stringify(dfwds));
  params.set('k1', String(Date.now()));
  return '/easyquery.htm?' + params.toString();
}

function parse(json) {
  const rd = json && json.returndata;
  if (!rd || !rd.datanodes) throw new Error('NBS 返回结构异常');
  const zbNode = (rd.wdnodes || []).find(w => w.wdcode === 'zb');
  const sjNode = (rd.wdnodes || []).find(w => w.wdcode === 'sj');
  const zbMap = {};
  (zbNode ? zbNode.nodes : []).forEach(n => { zbMap[n.code] = n; });
  const sjMap = {};
  (sjNode ? sjNode.nodes : []).forEach(n => { sjMap[n.code] = n; });

  const byZb = {};
  for (const d of rd.datanodes) {
    if (!d.data || d.data.hasdata === false) continue;
    const zb = (d.wds.find(w => w.wdcode === 'zb') || {}).valuecode;
    const sj = (d.wds.find(w => w.wdcode === 'sj') || {}).valuecode;
    if (!zb || !sj) continue;
    const meta = zbMap[zb] || {};
    const tMeta = sjMap[sj] || {};
    const value = parseFloat(d.data.data);
    if (!byZb[zb]) {
      byZb[zb] = {
        code: zb,
        name: meta.name || zb,
        unit: meta.unit || '',
        data: [],
      };
    }
    byZb[zb].data.push({
      time: tMeta.name || sj,
      timeCode: sj,
      value: isNaN(value) ? null : value,
    });
  }
  // 每个序列按时间排序（按 timeCode 字符串序近似时间序）
  Object.values(byZb).forEach(s => s.data.sort((a, b) => String(a.timeCode).localeCompare(String(b.timeCode))));
  return { series: Object.values(byZb) };
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/health') { res.end('ok'); return; }
  if (u.pathname === '/nbs') {
    const zb = u.searchParams.get('zb');
    if (!zb) { res.statusCode = 400; res.end(JSON.stringify({ error: '缺少 zb 参数' })); return; }
    try {
      const json = await nbsFetch(buildQuery({
        db: u.searchParams.get('db') || 'hgjd',
        zb,
        sj: u.searchParams.get('sj'),
        range: u.searchParams.get('range'),
      }));
      const out = parse(json);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(out));
    } catch (e) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  res.statusCode = 404;
  res.end('not found');
});

server.listen(PORT, () => {
  console.log(`[nbs-proxy] 国家统计局中转代理已启动: http://localhost:${PORT}/nbs?zb=A010101,A020101&db=hgjd&range=LAST6`);
  console.log(`[nbs-proxy] 健康检查: http://localhost:${PORT}/health`);
});
